/** Catálogo comercial compatible: costos exactos y efecto de inventario sin persistencia propia. */
(function () {
  'use strict';
  const types = ['PRODUCTO', 'MATERIA_PRIMA', 'SERVICIO', 'FABRICADO'];
  const M = window.InvoiceMoney;
  const tracked = (item) => item.tipo !== 'SERVICIO' && item.controlInventario !== false;
  const lineTracked = (line) => line.inventoryTracked !== false;
  function numeric(value) {
    const result = Number(M.decimal(value, 4));
    if (M.units(String(result), 4) !== value) {
      throw new Error('El costo no puede representarse sin perder precisión.');
    }
    return result;
  }
  /** Prepara atributos nuevos sin reinterpretar el historial ni convertir materias primas. */
  function normalize(data, old = null) {
    const tipo = data.tipo ?? old?.tipo ?? 'PRODUCTO';
    if (!types.includes(tipo)) throw new Error('Tipo de elemento comercial inválido.');
    const service = tipo === 'SERVICIO';
    const controlInventario = service
      ? false
      : (data.controlInventario ?? old?.controlInventario ?? true);
    if (typeof controlInventario !== 'boolean') throw new Error('Control de inventario inválido.');
    const costoOperativo = numeric(M.units(data.costoOperativo ?? old?.costoOperativo ?? 0, 4));
    const costoManoObra = numeric(M.units(data.costoManoObra ?? old?.costoManoObra ?? 0, 4));
    const modalidadPrecio = data.modalidadPrecio ?? old?.modalidadPrecio ?? 'FIJO';
    if (!['FIJO', 'VARIABLE'].includes(modalidadPrecio)) {
      throw new Error('Modalidad de precio inválida.');
    }
    const duration = String(data.duracionEstimada ?? old?.duracionEstimada ?? '').trim();
    const categoria = String(data.categoria ?? old?.categoria ?? '').trim();
    if (duration.length > 200 || categoria.length > 200) {
      throw new Error('Texto comercial demasiado largo.');
    }
    if (
      !controlInventario &&
      (M.units(data.stock ?? old?.stock ?? 0, 4) || M.units(data.stockMinimo ?? 0, 4))
    ) {
      throw new Error('Un elemento sin inventario no admite existencias ni mínimos.');
    }
    return {
      catalogVersion: 1,
      tipo,
      controlInventario,
      categoria,
      modalidadPrecio,
      costoOperativo,
      costoManoObra,
      duracionEstimada: duration,
      ...(service
        ? { costoUnitario: numeric(M.units(costoOperativo, 4) + M.units(costoManoObra, 4)) }
        : {}),
    };
  }
  /** Congela la clasificación que gobierna el stock de una venta o su reversión futura. */
  function snapshot(item) {
    return {
      itemType: item.tipo || 'PRODUCTO',
      inventoryTracked: tracked(item),
      serviceOperatingUnitCost: item.tipo === 'SERVICIO' ? String(item.costoOperativo || 0) : '0',
      serviceLaborUnitCost: item.tipo === 'SERVICIO' ? String(item.costoManoObra || 0) : '0',
    };
  }
  /** Registra la obligación del costo vendido, sin generar egresos ni descontarlo dos veces. */
  function postServiceCosts(state, sale) {
    for (let index = 0; index < sale.detalles.length; index++) {
      const line = sale.detalles[index];
      if (line.itemType !== 'SERVICIO' || !M.units(line.costoTotal)) continue;
      const id = `service-cost-${sale.id}-${index}`;
      if (state.gastosNegocio.some((r) => r.id === id)) continue;
      state.gastosNegocio.push({
        id,
        negocioId: sale.negocioId,
        businessVersion: 1,
        revision: 1,
        ventaId: sale.id,
        productoId: line.productoId,
        esCostoServicio: true,
        lineaServicio: index,
        descripcion: `Costo de servicio: ${line.productoNombre}`,
        categoria: 'Costo de servicio',
        monto: line.costoTotal,
        montoPagado: 0,
        saldoPendiente: line.costoTotal,
        fecha: sale.fecha,
        fechaVencimiento: sale.fecha,
        estado: 'CONFIRMADA',
        metodoPago: 'Efectivo',
      });
    }
  }
  /** Una anulación no puede inventar el reembolso de costos ya desembolsados a terceros. */
  function cancelServiceCosts(state, saleId) {
    const costs = state.gastosNegocio.filter((g) => g.esCostoServicio && g.ventaId === saleId);
    if (costs.some((g) => M.units(g.montoPagado || 0))) {
      throw new Error(
        'Hay costos de servicio pagados. Concilie esos costos antes de anular la venta.',
      );
    }
    for (const cost of costs) {
      cost.estado = 'ANULADA';
      cost.saldoPendiente = 0;
    }
  }
  function assertInventory(item) {
    if (!tracked(item)) throw new Error('Este elemento no maneja inventario.');
  }
  /** El precio variable se acuerda en la venta; el fijo procede del catálogo. */
  function saleUnitPrice(item, proposed) {
    const price = proposed === undefined ? item.precioVenta : proposed;
    if (
      item.tipo === 'SERVICIO' &&
      item.modalidadPrecio !== 'VARIABLE' &&
      M.units(price, 4) !== M.units(item.precioVenta, 4)
    ) {
      throw new Error(
        'El servicio tiene precio fijo. Edite su tarifa o seleccione precio variable.',
      );
    }
    return price;
  }
  function assertChange(state, old, values) {
    if (!old || ((old.tipo || 'PRODUCTO') === values.tipo && tracked(old) === tracked(values))) {
      return;
    }
    const referenced = ['ventas', 'compras', 'movimientosInventario'].some((key) =>
      (state[key] || []).some(
        (r) => r.productoId === old.id || r.detalles?.some((l) => l.productoId === old.id),
      ),
    );
    const recipe = (state.formulas || []).some(
      (r) => r.productoId === old.id || r.ingredientes?.some((l) => l.materiaPrimaId === old.id),
    );
    const invoice = state.facturacion?.documents.some((d) =>
      d.totals.lines.some((l) => l.productId === old.id),
    );
    if (referenced || recipe || invoice || M.units(old.stock || 0, 4)) {
      throw new Error(
        'Conserve el tipo y control de inventario del elemento con historial. Cree otro elemento.',
      );
    }
  }
  /** Margen sobre venta y ganancia sobre costo son porcentajes distintos; no se persisten. */
  function profitability(item) {
    const price = M.units(item.precioVenta || 0, 4),
      cost = M.units(item.costoUnitario || 0, 4),
      gain = price - cost;
    return {
      margenVenta: price ? Number((gain * 10000n) / price) / 100 : null,
      gananciaSobreCosto: cost ? Number((gain * 10000n) / cost) / 100 : null,
    };
  }
  /** Delega la defensa de relaciones al validador puro compartido con el servidor. */
  function validate(state, previous = null) {
    window.BusinessCatalogValidation.validate(state, previous);
  }
  window.BusinessCatalogDomain = {
    types,
    tracked,
    lineTracked,
    normalize,
    snapshot,
    assertInventory,
    saleUnitPrice,
    assertChange,
    profitability,
    postServiceCosts,
    cancelServiceCosts,
    validate,
  };
})();
