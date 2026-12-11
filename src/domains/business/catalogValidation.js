/** Valida relaciones del catálogo y costos históricos con índices efímeros, sin otro almacén. */
(function () {
  'use strict';
  const M = window.InvoiceMoney;
  const C = window.BusinessCatalogDomain;
  const index = (rows) => new Map((rows || []).map((r) => [r.id, r]));
  function validateItem(item, state, previous, moved) {
    if (item.catalogVersion === undefined) {
      if (
        item.tipo === 'SERVICIO' ||
        item.tipo === 'FABRICADO' ||
        item.controlInventario !== undefined
      ) {
        throw new Error('El catálogo ampliado requiere versión compatible.');
      }
      return;
    }
    if (item.catalogVersion !== 1) throw new Error('Versión de catálogo no compatible.');
    const values = C.normalize(item);
    if (
      values.tipo === 'SERVICIO' &&
      M.units(item.costoUnitario, 4) !== M.units(values.costoUnitario, 4)
    ) {
      throw new Error('Los costos del servicio no concilian.');
    }
    if (item.controlInventario !== values.controlInventario) {
      throw new Error('Control de inventario incompatible.');
    }
    const old = previous.items.get(item.id);
    if (old) C.assertChange(previous.state, old, item);
    if (!C.tracked(item) && moved.has(item.id)) {
      throw new Error(
        'Un servicio o elemento sin inventario no puede tener movimientos de existencias.',
      );
    }
  }
  function validateSaleLine(line, sale, items, oldSales) {
    const item = items.get(line.productoId);
    if (
      item?.catalogVersion === 1 &&
      sale.commercialVersion !== 1 &&
      !oldSales.has(sale.id) &&
      !C.tracked(item)
    ) {
      throw new Error('La venta de servicios requiere clasificación histórica.');
    }
    if (sale.commercialVersion !== 1) return;
    if (!C.types.includes(line.itemType) || typeof line.inventoryTracked !== 'boolean') {
      throw new Error('Clasificación histórica de venta inválida.');
    }
    if (
      item &&
      (line.itemType !== (item.tipo || 'PRODUCTO') || line.inventoryTracked !== C.tracked(item))
    ) {
      throw new Error('La clasificación de la venta no coincide con su catálogo.');
    }
  }
  function validateServiceLine(line, saleId, position, costs) {
    if (line.itemType !== 'SERVICIO') return;
    const cost = M.round(M.units(line.cantidad, 4) * M.units(line.costoUnitario, 4), 1000000n);
    if (cost !== M.units(line.costoTotal)) throw new Error('Costo histórico de servicio inválido.');
    const obligations = costs.get(`${saleId}:${position}`) || [];
    if (!cost && obligations.length) {
      throw new Error('Un servicio sin costo no genera obligaciones.');
    }
    if (
      cost &&
      (obligations.length !== 1 ||
        obligations[0].estado === 'ANULADA' ||
        M.units(obligations[0].monto) !== cost)
    ) {
      throw new Error('La obligación de servicio no concilia con su venta.');
    }
  }
  function validateSale(sale, context) {
    const lines = sale.detalles || [];
    for (const line of lines) validateSaleLine(line, sale, context.items, context.oldSales);
    if (sale.commercialVersion !== 1 || sale.estado === 'ANULADA') return;
    const totalCost = lines.reduce((sum, line) => sum + M.units(line.costoTotal), 0n);
    if (totalCost !== M.units(sale.costoTotalVenta)) {
      throw new Error('El costo vendido no concilia con sus artículos.');
    }
    for (let position = 0; position < lines.length; position++) {
      validateServiceLine(lines[position], sale.id, position, context.costs);
    }
  }
  function validateInvoiceLine(line, items) {
    const item = items.get(line.productId);
    if (!item) return;
    if (
      line.itemType !== undefined &&
      (line.itemType !== (item.tipo || 'PRODUCTO') || line.inventoryTracked !== C.tracked(item))
    ) {
      throw new Error('Clasificación de factura incompatible con el catálogo.');
    }
    if (!C.tracked(item) && line.inventoryTracked !== false) {
      throw new Error('Un servicio no puede descontar inventario.');
    }
  }
  function validateInvoice(invoice, context) {
    if (invoice.kind !== 'INVOICE') return;
    for (const line of invoice.totals?.lines || []) validateInvoiceLine(line, context.items);
    const sale = context.invoiceSales.get(invoice.id);
    if (sale?.commercialVersion !== 1 || sale.estado === 'ANULADA') return;
    if (sale.detalles.length !== invoice.totals.lines.length) {
      throw new Error('La venta no conserva los artículos de su factura.');
    }
    for (let position = 0; position < sale.detalles.length; position++) {
      const line = sale.detalles[position],
        original = invoice.totals.lines[position];
      if (
        line.productoId !== original.productId ||
        M.units(line.cantidad, 4) !== M.units(original.quantity, 4) ||
        M.units(line.costoUnitario, 4) !== M.units(original.unitCost, 4)
      ) {
        throw new Error('La venta no conserva el costo histórico de su factura.');
      }
    }
  }
  function validateCost(cost, sales) {
    if (
      cost.esCostoServicio !== true ||
      !Number.isSafeInteger(cost.lineaServicio) ||
      cost.lineaServicio < 0
    ) {
      throw new Error('Identificación de costo de servicio inválida.');
    }
    const sale = sales.get(cost.ventaId),
      line = sale?.detalles?.[cost.lineaServicio];
    if (
      sale?.estado === 'ANULADA' &&
      (cost.estado !== 'ANULADA' ||
        M.units(cost.montoPagado || 0) ||
        M.units(cost.saldoPendiente || 0))
    ) {
      throw new Error(
        'Una venta anulada no puede conservar costos de servicio pagados o pendientes.',
      );
    }
    if (
      !sale ||
      sale.negocioId !== cost.negocioId ||
      (sale.estado !== 'ANULADA' &&
        (line?.itemType !== 'SERVICIO' || line.productoId !== cost.productoId))
    ) {
      throw new Error('Costo de servicio sin vínculo válido.');
    }
  }
  function validateInventoryReferences(state, items) {
    for (const purchase of state.compras || []) {
      for (const line of purchase.detalles || []) {
        const item = items.get(line.productoId);
        if (item) C.assertInventory(item);
      }
    }
    for (const recipe of state.formulas || []) {
      for (const id of [
        recipe.productoId,
        ...(recipe.ingredientes || []).map((l) => l.materiaPrimaId),
      ]) {
        const item = items.get(id);
        if (item) C.assertInventory(item);
      }
    }
  }
  /**
   * Revisa catálogo, ventas y obligaciones sin alterar el candidato o su historia.
   * @param {object} state Candidato JSON del agregado financiero.
   * @param {object|null} previous Agregado confirmado anterior; no se modifica.
   * @throws {Error} Si un servicio crea stock o una relación de costo no concilia.
   */
  function validate(state, previous = null) {
    const items = index(state.productos),
      sales = index(state.ventas),
      costs = new Map();
    const serviceCosts = (state.gastosNegocio || []).filter((g) => g.esCostoServicio);
    for (const cost of serviceCosts) {
      const key = `${cost.ventaId}:${cost.lineaServicio}`;
      if (!costs.has(key)) costs.set(key, []);
      costs.get(key).push(cost);
    }
    const prior = { state: previous, items: index(previous?.productos) };
    const moved = new Set((state.movimientosInventario || []).map((r) => r.productoId));
    for (const item of items.values()) validateItem(item, state, prior, moved);
    validateInventoryReferences(state, items);
    const context = {
      items,
      costs,
      oldSales: index(previous?.ventas),
      invoiceSales: new Map((state.ventas || []).map((r) => [r.invoiceDocumentId, r])),
    };
    for (const sale of sales.values()) validateSale(sale, context);
    for (const invoice of state.facturacion?.documents || []) validateInvoice(invoice, context);
    for (const cost of serviceCosts) validateCost(cost, sales);
  }
  window.BusinessCatalogValidation = { validate };
})();
