/** Costos de fabricación sobre candidatos explícitos, sin DOM, HTTP ni almacenamiento. */
(function () {
  'use strict';
  const modes = ['UNIDAD', 'PRODUCTO', 'HORA', 'DIA', 'LOTE', 'ACTIVIDAD', 'PERSONALIZADO'];
  const money = () => window.InvoiceMoney;
  const units = (value, scale = 4) => money().units(value ?? '0', scale);
  function numeric(value, scale = 2) {
    const result = Number(money().decimal(value, scale));
    if (units(result, scale) !== value) {
      throw new Error('El costo no conserva la precisión requerida.');
    }
    return result;
  }
  function text(value, required = false) {
    const result = String(value || '').trim();
    if ((required && !result) || result.length > 200) {
      throw new Error('Revisa los textos de fabricación.');
    }
    return result;
  }
  function normalizeLabor(rows = []) {
    if (!Array.isArray(rows) || rows.length > 100) throw new Error('Mano de obra inválida.');
    return rows.map((r) => {
      const modalidad = r.modalidad || 'PRODUCTO';
      if (!modes.includes(modalidad)) throw new Error('Modalidad de mano de obra inválida.');
      const cantidad = units(r.cantidad ?? '1');
      if (!cantidad) throw new Error('La cantidad de trabajo debe ser positiva.');
      units(r.tarifa);
      if (r.fecha && !window.FinanzasDates.esFechaISOValida(r.fecha)) {
        throw new Error('Fecha de trabajo inválida.');
      }
      return {
        trabajador: text(r.trabajador),
        empleadoId: r.empleadoId || null,
        actividad: text(r.actividad, true),
        modalidad,
        cantidad: numeric(cantidad, 4),
        tarifa: numeric(units(r.tarifa), 4),
        alcance: r.alcance === 'LOTE' || modalidad === 'LOTE' ? 'LOTE' : 'UNIDAD',
        fecha: r.fecha || '',
        observaciones: text(r.observaciones),
        estadoPago: r.estadoPago || 'PENDIENTE',
        pagoInicial: numeric(units(r.pagoInicial, 2)),
      };
    });
  }
  function normalizeExtras(rows = []) {
    if (!Array.isArray(rows) || rows.length > 100) throw new Error('Costos adicionales inválidos.');
    return rows.map((r) => ({
      concepto: text(r.concepto, true),
      cantidad: numeric(units(r.cantidad ?? '1'), 4),
      tarifa: numeric(units(r.tarifa), 4),
      alcance: r.alcance === 'LOTE' ? 'LOTE' : 'UNIDAD',
      estadoPago: r.estadoPago || 'PENDIENTE',
      pagoInicial: numeric(units(r.pagoInicial, 2)),
    }));
  }
  /**
   * Escalas: cantidades/tarifas 4; importes de lote 2; HALF_UP por componente.
   * Alcance UNIDAD escala por la cantidad fabricada; LOTE se registra una sola vez.
   * @returns {object} Desglose nuevo y autosuficiente, sin modificar receta ni inventario.
   */
  function estimate(state, recipe, quantity, overrides = {}) {
    const M = money(),
      q = units(quantity),
      base = units(recipe.cantidadBase);
    if (!q || !base || q > 10000000000000n) throw new Error('Cantidad de fabricación inválida.');
    const inputs = overrides.materiales || recipe.ingredientes || [];
    if (!Array.isArray(inputs) || inputs.length > 100) {
      throw new Error('Incluye entre 1 y 100 componentes.');
    }
    const materials = inputs.map((line) => {
      const product = (state.productos || []).find(
        (p) => p.id === line.materiaPrimaId && p.negocioId === recipe.negocioId,
      );
      if (!product) throw new Error('El componente no pertenece al negocio de la receta.');
      window.BusinessCatalogDomain.assertInventory(product);
      if (product.id === recipe.productoId) {
        throw new Error('Un producto no puede ser su propio insumo.');
      }
      if (line.unidadMedida && line.unidadMedida !== product.unidadMedida) {
        throw new Error('No se convierten unidades incompatibles.');
      }
      const waste = units(line.desperdicioPorcentaje, 2);
      if (waste > 10000n) throw new Error('Desperdicio fuera de rango.');
      const required = overrides.materiales
        ? units(line.cantidadReal ?? line.cantidadRequerida)
        : M.round(units(line.cantidadRequerida) * q * (10000n + waste), base * 10000n);
      if (!required) throw new Error('El consumo de cada componente debe ser positivo.');
      const cost = M.round(required * units(product.costoUnitario), 1000000n);
      return {
        materiaPrimaId: product.id,
        nombre: product.nombre,
        unidadMedida: product.unidadMedida,
        cantidad: numeric(required, 4),
        disponible: product.stock,
        costoUnitario: product.costoUnitario,
        costo: numeric(cost),
        desperdicioPorcentaje: numeric(waste),
      };
    });
    if (!materials.length) throw new Error('Incluye al menos un componente.');
    const labor = normalizeLabor(overrides.manoObra ?? recipe.manoObra);
    const extras = normalizeExtras(overrides.costosAdicionales ?? recipe.costosAdicionales);
    const calculate = (r) => {
      const qty = r.alcance === 'LOTE' ? units(r.cantidad) : M.round(units(r.cantidad) * q, 10000n);
      const cost = M.round(qty * units(r.tarifa), 1000000n);
      const paid =
        r.estadoPago === 'PAGADA'
          ? cost
          : r.estadoPago === 'PARCIAL'
            ? units(r.pagoInicial, 2)
            : 0n;
      if (
        !['PAGADA', 'PENDIENTE', 'PARCIAL'].includes(r.estadoPago) ||
        paid > cost ||
        (r.estadoPago === 'PARCIAL' && (!paid || paid >= cost))
      ) {
        throw new Error('Revisa el pago de fabricación.');
      }
      if (
        r.empleadoId &&
        !(state.empleados || []).some(
          (e) => e.id === r.empleadoId && e.negocioId === recipe.negocioId,
        )
      ) {
        throw new Error('El trabajador no pertenece al negocio.');
      }
      return {
        ...r,
        cantidadReal: numeric(qty, 4),
        costo: numeric(cost),
        montoPagado: numeric(paid),
        saldoPendiente: numeric(cost - paid),
      };
    };
    const workers = labor.map(calculate),
      additional = extras.map(calculate);
    const sum = (rows) => rows.reduce((total, row) => total + units(row.costo, 2), 0n);
    const materialCost = sum(materials),
      laborCost = sum(workers),
      additionalCost = sum(additional),
      total = materialCost + laborCost + additionalCost;
    const unit = M.round(total * 1000000n, q);
    const pricing = overrides.precio || recipe.precio || { modalidad: 'COSTO', porcentaje: 0 };
    const percent = units(pricing.porcentaje, 2);
    if (
      !['COSTO', 'MARGEN', 'MANUAL'].includes(pricing.modalidad) ||
      percent > 1000000n ||
      (pricing.modalidad === 'MARGEN' && percent >= 10000n)
    ) {
      throw new Error('Ganancia o margen inválido.');
    }
    const price =
      pricing.modalidad === 'MANUAL'
        ? units(pricing.manual, 2)
        : pricing.modalidad === 'MARGEN'
          ? M.round(unit * 10000n, 100n * (10000n - percent))
          : M.round(unit * (10000n + percent), 1000000n);
    const roundedUnit = M.round(unit, 100n),
      gain = price - roundedUnit;
    return {
      version: 1,
      cantidad: numeric(q, 4),
      materiales: materials,
      manoObra: workers,
      costosAdicionales: additional,
      costoMateriales: numeric(materialCost),
      costoManoObra: numeric(laborCost),
      costoAdicional: numeric(additionalCost),
      costoTotal: numeric(total),
      costoUnitario: numeric(unit, 4),
      precioSugerido: numeric(price),
      gananciaUnitaria: Number(M.decimal(gain)),
      gananciaSobreCosto: roundedUnit ? Number((gain * 10000n) / roundedUnit) / 100 : null,
      margenVenta: price ? Number((gain * 10000n) / price) / 100 : null,
      bajoCosto: price < roundedUnit,
    };
  }
  /** Valida las nuevas estructuras y referencias también en el servidor. */
  function validate(state, previous = null) {
    for (const recipe of state.formulas || []) {
      if (recipe.productionCostVersion !== 1) continue;
      normalizeLabor(recipe.manoObra);
      normalizeExtras(recipe.costosAdicionales);
      estimate(state, recipe, recipe.cantidadBase);
    }
    for (const order of state.ordenesProduccion || []) {
      if (
        ![
          'BORRADOR',
          'PENDIENTE',
          'EN_PRODUCCION',
          'FINALIZADA',
          'CANCELADA',
          'ARCHIVADO',
        ].includes(order.estado)
      ) {
        throw new Error('Estado de orden inválido.');
      }
      const recipe = (state.formulas || []).find(
        (f) => f.id === order.formulaId && f.negocioId === order.negocioId,
      );
      if (!recipe) throw new Error('Receta inexistente en la orden.');
      estimate(state, recipe, order.cantidad, {
        materiales: order.materiales || undefined,
        manoObra: order.manoObra,
        costosAdicionales: order.costosAdicionales,
      });
      if (!window.FinanzasDates.esFechaISOValida(order.fecha)) {
        throw new Error('Fecha de orden inválida.');
      }
      if (
        order.estado === 'FINALIZADA' &&
        !(state.producciones || []).some(
          (p) =>
            p.id === order.produccionId &&
            p.ordenProduccionId === order.id &&
            p.negocioId === order.negocioId,
        )
      ) {
        throw new Error('Orden finalizada sin lote vinculado.');
      }
    }
    const M = money();
    for (const batch of state.producciones || []) {
      const historical = previous?.producciones?.find(
        (p) => p.id === batch.id && p.productionCostVersion === 1,
      );
      if (historical && batch.productionCostVersion !== 1) {
        throw new Error('No se puede quitar la versión de un lote histórico.');
      }
      if (batch.productionCostVersion !== 1) continue;
      const c = batch.costSnapshot;
      if (
        !c ||
        units(c.costoTotal, 2) !== units(batch.costoTotal, 2) ||
        units(c.costoUnitario) !== units(batch.costoUnitario) ||
        units(c.cantidad) !== units(batch.cantidadProducida)
      ) {
        throw new Error('El resumen histórico de fabricación no concilia.');
      }
      if (
        historical &&
        [
          'costSnapshot',
          'formulaSnapshot',
          'costoTotal',
          'costoUnitario',
          'cantidadProducida',
          'productoId',
          'formulaId',
          'inventorySnapshot',
          'inventoryAfterSnapshot',
          'fecha',
          'negocioId',
          'ordenProduccionId',
        ].some((key) => JSON.stringify(historical[key]) !== JSON.stringify(batch[key]))
      ) {
        throw new Error('Los costos y componentes históricos del lote son inmutables.');
      }
      if (
        !c ||
        units(c.costoMateriales, 2) + units(c.costoManoObra, 2) + units(c.costoAdicional, 2) !==
          units(batch.costoTotal, 2)
      ) {
        throw new Error('El costo histórico de fabricación no concilia.');
      }
      let materials = 0n,
        labor = 0n,
        extras = 0n;
      for (const line of c.materiales) {
        const expected = M.round(units(line.cantidad) * units(line.costoUnitario), 1000000n);
        if (expected !== units(line.costo, 2)) throw new Error('Material histórico no conciliado.');
        if (
          !(state.productos || []).some(
            (p) => p.id === line.materiaPrimaId && p.negocioId === batch.negocioId,
          )
        ) {
          throw new Error('Componente histórico de otro negocio.');
        }
        materials += expected;
      }
      for (const [rows, kind] of [
        [c.manoObra, 'labor'],
        [c.costosAdicionales, 'extra'],
      ]) {
        for (const line of rows) {
          const expected = M.round(units(line.cantidadReal) * units(line.tarifa), 1000000n);
          if (
            line.empleadoId &&
            !(state.empleados || []).some(
              (e) => e.id === line.empleadoId && e.negocioId === batch.negocioId,
            )
          ) {
            throw new Error('Trabajador histórico de otro negocio.');
          }
          if (expected !== units(line.costo, 2)) {
            throw new Error('Trabajo o costo adicional histórico inválido.');
          }
          if (kind === 'labor') labor += expected;
          else extras += expected;
        }
      }
      if (
        materials !== units(c.costoMateriales, 2) ||
        labor !== units(c.costoManoObra, 2) ||
        extras !== units(c.costoAdicional, 2)
      ) {
        throw new Error('El desglose de fabricación no concilia.');
      }
      if (
        units(batch.costoUnitario) !==
        M.round(units(batch.costoTotal, 2) * 1000000n, units(batch.cantidadProducida))
      ) {
        throw new Error('Costo unitario histórico inválido.');
      }
      const obligationIds = new Set();
      for (const line of [...c.manoObra, ...c.costosAdicionales]) {
        if (!units(line.costo, 2)) continue;
        if (obligationIds.has(line.obligacionId)) {
          throw new Error('Una obligación no puede representar dos costos del lote.');
        }
        obligationIds.add(line.obligacionId);
        const expense = (state.gastosNegocio || []).find(
          (g) =>
            g.id === line.obligacionId &&
            g.produccionId === batch.id &&
            g.negocioId === batch.negocioId &&
            g.esCostoProduccion === true,
        );
        if (!expense || units(expense.monto, 2) !== units(line.costo, 2)) {
          throw new Error('Obligación de fabricación no conciliada.');
        }
        if ((batch.estado === 'ANULADA') !== (expense.estado === 'ANULADA')) {
          throw new Error('La obligación y el lote deben revertirse juntos.');
        }
      }
    }
    for (const expense of state.gastosNegocio || []) {
      if (!expense.esCostoProduccion) continue;
      const batch = (state.producciones || []).find(
        (p) => p.id === expense.produccionId && p.negocioId === expense.negocioId,
      );
      if (
        batch?.productionCostVersion !== 1 ||
        !batch?.costSnapshot ||
        ![...batch.costSnapshot.manoObra, ...batch.costSnapshot.costosAdicionales].some(
          (line) =>
            line.obligacionId === expense.id && units(line.costo, 2) === units(expense.monto, 2),
        )
      ) {
        throw new Error('No se puede excluir un gasto operativo sin un costo de lote vinculado.');
      }
    }
  }
  window.BusinessProductionDomain = { estimate, normalizeLabor, normalizeExtras, validate, modes };
})();
