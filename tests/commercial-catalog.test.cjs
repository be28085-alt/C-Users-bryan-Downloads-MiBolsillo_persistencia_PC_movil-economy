// Fase 1: servicios, ventas mixtas y contratos históricos en candidatos aislados.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');
const { validateFinancialState } = require('../scripts/financial-validation.cjs');
const clone = (value) => JSON.parse(JSON.stringify(value));
async function fixture(page) {
  const a = app(page);
  await a.core.setModuloActivo('EMPRESARIAL');
  a.run = async (action, data, key) =>
    (await a.core.getBusinessService().execute(action, data, key)).record;
  a.customer = await a.run('saveCustomer', {
    nombre: 'Cliente ficticio',
    cedula: '123456',
    email: 'cliente@example.test',
    direccion: 'Dirección ficticia',
  });
  a.supplier = await a.run('saveSupplier', { nombre: 'Proveedor ficticio' });
  a.today = a.context.InvoiceUtils.today();
  a.service = await a.run('saveProduct', {
    nombre: 'Trabajo por hora',
    tipo: 'SERVICIO',
    unidadMedida: 'HORA',
    modalidadPrecio: 'VARIABLE',
    precioVenta: 100000,
    costoOperativo: 35000,
    costoManoObra: 15000,
  });
  a.sale = (lines) => ({
    clienteId: a.customer.id,
    fecha: a.today,
    tipoPago: 'CREDITO',
    detalles: lines,
  });
  a.report = () => a.context.BusinessReadModel.build(a.core, a.core.state.negocioActivoId, 'TODOS');
  return a;
}
async function rejectUnchanged(a, action, data) {
  const before = JSON.stringify(a.core.state),
    disk = a.disk.get('FINANZAS_ETAPA_DATA_V2');
  await assert.rejects(() => a.run(action, data));
  assert.equal(JSON.stringify(a.core.state), before);
  assert.equal(a.disk.get('FINANZAS_ETAPA_DATA_V2'), disk);
}
for (const page of ['desktop.html', 'mobile.html']) {
  test(`${page}: confirma un borrador antiguo de materia prima sin reclasificar su línea`, async () => {
    const a = await fixture(page);
    const raw = await a.run('saveProduct', {
      nombre: 'Materia prima',
      tipo: 'MATERIA_PRIMA',
      stock: 2,
      costoUnitario: 10,
      precioVenta: 20,
    });
    const invoices = new a.context.InvoiceService(a.core);
    const draft = await invoices.saveDraft(
      {
        kind: 'INVOICE',
        date: a.today,
        dueDate: a.today,
        paymentTerms: 'CREDITO',
        paymentMethod: 'Efectivo',
        customer: {
          name: a.customer.nombre,
          documentType: 'CC',
          document: a.customer.cedula,
          email: a.customer.email,
          address: a.customer.direccion,
        },
        lines: [{ productId: raw.id, quantity: 1, unitPrice: 20, taxRate: 0 }],
      },
      'borrador-anterior',
    );
    const envelope = JSON.parse(a.disk.get('FINANZAS_ETAPA_DATA_V2'));
    const oldLine = envelope.data.facturacion.documents.find((r) => r.id === draft.id).totals
      .lines[0];
    delete oldLine.itemType;
    delete oldLine.inventoryTracked;
    delete oldLine.serviceOperatingUnitCost;
    delete oldLine.serviceLaborUnitCost;
    a.disk.set('FINANZAS_ETAPA_DATA_V2', JSON.stringify(envelope));
    const reopened = app(page, { disk: a.disk, locks: a.locks });
    await new reopened.context.InvoiceService(reopened.core).submit(draft.id, 'confirmar-anterior');
    assert.equal(reopened.core.state.ventas[0].detalles[0].itemType, 'MATERIA_PRIMA');
    assert.equal(reopened.core.getProductoById(raw.id).stock, 1);
  });
  test(`${page}: dos cajas no duplican el cobro de un servicio ni sus obligaciones`, async () => {
    const a = await fixture(page);
    const sale = await a.run('sale', a.sale([{ productoId: a.service.id, cantidad: 1 }]));
    const other = app(page, { disk: a.disk, locks: a.locks });
    const data = { ventaId: sale.id, monto: 10000, fecha: a.today };
    await Promise.all([
      a.run('paySale', data, 'cobro-compartido'),
      other.core.getBusinessService().execute('paySale', data, 'cobro-compartido'),
    ]);
    const reopened = app(page, { disk: a.disk, locks: a.locks });
    assert.equal(reopened.core.state.pagosVenta.length, 1);
    assert.equal(reopened.core.state.ventas[0].saldoPendiente, 90000);
    assert.equal(reopened.core.state.gastosNegocio.filter((g) => g.esCostoServicio).length, 1);
  });
  test(`${page}: tarifas fijas, impuestos y diferencia entre margen y ganancia`, async () => {
    const a = await fixture(page);
    const fixed = await a.run('saveProduct', {
      nombre: 'Servicio fijo',
      tipo: 'SERVICIO',
      precioVenta: 100,
      costoOperativo: 60,
      costoManoObra: 20,
    });
    const ratios = a.context.BusinessCatalogDomain.profitability(fixed);
    assert.equal(ratios.margenVenta, 20);
    assert.equal(ratios.gananciaSobreCosto, 25);
    await rejectUnchanged(
      a,
      'sale',
      a.sale([{ productoId: fixed.id, cantidad: 1, precioUnitario: 90 }]),
    );
    const sale = await a.run(
      'sale',
      a.sale([
        { productoId: fixed.id, cantidad: 2.5, descuentoPorcentaje: 10, tarifaImpuesto: 19 },
      ]),
    );
    assert.equal(sale.subtotal, 225);
    assert.equal(sale.impuestos, 42.75);
    assert.equal(sale.total, 267.75);
    assert.equal(sale.costoTotalVenta, 200);
    assert.equal(a.report().report.totals.netProfit, '25.00');
    assert.equal(a.core.state.movimientosInventario.length, 0);
  });
  test(`${page}: ampliación conserva documentos antiguos sin migrarlos ni convertir materias primas`, async () => {
    const a = await fixture(page);
    const raw = await a.run('saveProduct', {
      nombre: 'Materia prima histórica',
      tipo: 'MATERIA_PRIMA',
      stock: 3,
      costoUnitario: 20,
      precioVenta: 30,
    });
    const state = clone(a.core.state);
    const old = state.productos.find((p) => p.id === raw.id);
    delete old.catalogVersion;
    delete old.controlInventario;
    const original = JSON.stringify(state);
    a.context.BusinessSchema.migrate(state);
    assert.equal(JSON.stringify(state), original);
    assert.equal(validateFinancialState(state, null, { strict: true }), true);
    assert.equal(state.productos.find((p) => p.id === raw.id).tipo, 'MATERIA_PRIMA');
    assert.equal(state.productos.find((p) => p.id === raw.id).stock, 3);
  });
  test(`${page}: servicio variable sin inventario, cartera, costos y desembolso sin duplicación`, async () => {
    const a = await fixture(page);
    assert.equal(a.service.costoUnitario, 50000);
    assert.equal(a.core.state.movimientosInventario.length, 0);
    const data = a.sale([
      { productoId: a.service.id, cantidad: 2.5, precioUnitario: 110000, descuentoPorcentaje: 10 },
    ]);
    const sale = await a.run('sale', data, 'servicio-estable');
    assert.equal(sale.total, 247500);
    assert.equal(sale.costoTotalVenta, 125000);
    assert.equal(sale.detalles[0].inventoryTracked, false);
    assert.equal(a.core.state.movimientosInventario.length, 0);
    assert.equal(a.report().lowStock.length, 0);
    assert.equal(a.report().payableTotal, '125000.00');
    assert.equal(a.report().report.totals.costServices, '125000.00');
    assert.equal(a.report().report.totals.netProfit, '122500.00');
    const cost = a.core.state.gastosNegocio[0];
    await a.run('payPurchase', {
      id: cost.id,
      collection: 'gastosNegocio',
      monto: 50000,
      fecha: a.today,
    });
    await a.run('paySale', { ventaId: sale.id, monto: 100000, fecha: a.today });
    assert.equal(a.report().cash.flujoNeto, 50000);
    assert.equal(a.report().report.totals.netProfit, '122500.00');
    assert.equal(a.report().receivableTotal, '147500.00');
    const confirmed = clone(a.core.state);
    const forgedCancellation = clone(confirmed);
    forgedCancellation.ventas[0].estado = 'ANULADA';
    forgedCancellation.ventas[0].saldoPendiente = 0;
    assert.throws(() => validateFinancialState(forgedCancellation, confirmed), /anulada|costos/);
    await a.run('sale', data, 'servicio-estable');
    assert.equal(a.core.state.ventas.length, 1);
    assert.equal(a.core.state.gastosNegocio.length, 1);
    await rejectUnchanged(a, 'cancel', {
      collection: 'ventas',
      id: sale.id,
      motivo: 'Ensayo',
      fecha: a.today,
    });
    const reopened = app(page, { disk: a.disk, locks: a.locks });
    assert.equal(reopened.core.state.ventas[0].costoTotalVenta, 125000);
    assert.equal(reopened.core.state.productos[0].stock, 0);
  });
  test(`${page}: piscinas, instalación, transporte y accesorios suman 5.300.000`, async () => {
    const a = await fixture(page);
    const pool = await a.run('saveProduct', {
      nombre: 'Piscina fabricada',
      tipo: 'FABRICADO',
      stock: 1,
      costoUnitario: 2500000,
      precioVenta: 4000000,
    });
    const installation = await a.run('saveProduct', {
      nombre: 'Instalación',
      tipo: 'SERVICIO',
      costoOperativo: 100000,
      costoManoObra: 200000,
      precioVenta: 800000,
    });
    const transport = await a.run('saveProduct', {
      nombre: 'Transporte',
      tipo: 'SERVICIO',
      costoOperativo: 80000,
      precioVenta: 200000,
    });
    const accessories = await a.run('saveProduct', {
      nombre: 'Accesorios',
      stock: 2,
      costoUnitario: 100000,
      precioVenta: 300000,
    });
    const sale = await a.run('sale', {
      ...a.sale(
        [pool, installation, transport, accessories].map((p) => ({
          productoId: p.id,
          cantidad: 1,
        })),
      ),
      montoPagado: 1000000,
    });
    assert.equal(sale.total, 5300000);
    assert.equal(sale.costoTotalVenta, 2980000);
    assert.equal(a.report().report.totals.netProfit, '2320000.00');
    assert.equal(a.report().report.totals.costServices, '380000.00');
    assert.equal(a.report().report.totals.costManufactured, '2500000.00');
    assert.equal(a.report().receivableTotal, '4300000.00');
    assert.equal(a.core.getProductoById(pool.id).stock, 0);
    assert.equal(a.core.getProductoById(accessories.id).stock, 1);
    assert.equal(
      a.core.state.movimientosInventario.filter((r) => r.referenciaId === sale.id).length,
      2,
    );
    await a.run('saveProduct', { ...installation, costoOperativo: 999999, precioVenta: 999999 });
    assert.equal(a.core.state.ventas[0].costoTotalVenta, 2980000);
    await a.run('cancel', {
      collection: 'ventas',
      id: sale.id,
      motivo: 'Sin entregar',
      fecha: a.today,
    });
    assert.equal(a.core.getProductoById(pool.id).stock, 1);
    assert.equal(a.core.getProductoById(accessories.id).stock, 2);
    assert.equal(a.report().payableTotal, '0.00');
  });
  test(`${page}: rechaza stock, compras, recetas y cambios de tipo incompatibles`, async () => {
    const a = await fixture(page);
    await rejectUnchanged(a, 'saveProduct', {
      nombre: 'Servicio falso',
      tipo: 'SERVICIO',
      stock: 1,
    });
    await rejectUnchanged(a, 'inventoryMovement', {
      productoId: a.service.id,
      tipo: 'ENTRADA',
      cantidad: 1,
      motivo: 'Ensayo',
      fecha: a.today,
    });
    await rejectUnchanged(a, 'purchase', {
      proveedorId: a.supplier.id,
      fecha: a.today,
      detalles: [{ productoId: a.service.id, cantidad: 1, precioUnitario: 1 }],
    });
    const target = await a.run('saveProduct', {
      nombre: 'Fabricado',
      tipo: 'FABRICADO',
      precioVenta: 100,
    });
    await rejectUnchanged(a, 'saveFormula', {
      nombre: 'Inválida',
      productoId: target.id,
      cantidadBase: 1,
      ingredientes: [{ materiaPrimaId: a.service.id, cantidadRequerida: 1 }],
    });
    await a.run('sale', a.sale([{ productoId: a.service.id, cantidad: 1 }]));
    await rejectUnchanged(a, 'saveProduct', { ...a.service, tipo: 'PRODUCTO' });
    await rejectUnchanged(a, 'saveExpense', { ...a.core.state.gastosNegocio[0], monto: 1 });
  });
  test(`${page}: facturación mixta y anulación conservan servicios fuera del kardex`, async () => {
    const a = await fixture(page),
      invoices = new a.context.InvoiceService(a.core);
    const physical = await a.run('saveProduct', {
      nombre: 'Producto',
      stock: 2,
      precioVenta: 200,
      costoUnitario: 80,
    });
    const draft = await invoices.saveDraft(
      {
        kind: 'INVOICE',
        date: a.today,
        dueDate: a.today,
        paymentTerms: 'CREDITO',
        paymentMethod: 'Efectivo',
        customer: {
          name: a.customer.nombre,
          documentType: 'CC',
          document: a.customer.cedula,
          email: a.customer.email,
          address: a.customer.direccion,
        },
        lines: [
          { productId: physical.id, quantity: 1, unitPrice: 200, taxRate: 0 },
          { productId: a.service.id, quantity: 2, unitPrice: 100000, taxRate: 0 },
        ],
      },
      'borrador-mixto',
    );
    const issued = await invoices.submit(draft.id, 'emitir-mixta');
    assert.equal(issued.status, 'VALIDADA_INTERNA');
    assert.equal(a.core.state.ventas[0].total, 200200);
    assert.equal(a.core.state.ventas[0].costoTotalVenta, 100080);
    assert.equal(
      a.core.state.movimientosInventario.filter((r) => r.invoiceDocumentId === draft.id).length,
      1,
    );
    await invoices.pay(draft.id, 100000, 'Efectivo', 'cobro-parcial');
    const note = await invoices.saveDraft(
      {
        kind: 'CREDIT_NOTE',
        cancellation: true,
        originalId: draft.id,
        date: a.today,
        reason: 'Ensayo',
      },
      'borrador-anulacion',
    );
    await invoices.submit(note.id, 'anular-mixta');
    assert.equal(a.core.getProductoById(physical.id).stock, 2);
    assert.equal(
      a.core.state.movimientosInventario.filter((r) => r.productoId === a.service.id).length,
      0,
    );
    assert.equal(a.core.state.facturacion.refunds.length, 1);
    assert.equal(a.report().payableTotal, '0.00');
  });
  test(`${page}: servidor valida catálogo y obligaciones, conserva historial y revierte fallo`, async () => {
    const a = await fixture(page);
    const before = clone(a.core.state);
    for (const mutate of [
      (s) => {
        s.productos[0].stock = 1;
      },
      (s) => {
        s.productos[0].controlInventario = true;
      },
      (s) => {
        s.productos[0].costoUnitario = 1;
      },
      (s) => {
        s.productos[0].catalogVersion = 99;
      },
    ]) {
      const changed = clone(before);
      mutate(changed);
      assert.throws(() => validateFinancialState(changed, before));
    }
    const raw = JSON.stringify(a.core.state);
    a.setFailure(true);
    await assert.rejects(() =>
      a.run('sale', a.sale([{ productoId: a.service.id, cantidad: 1 }]), 'fallo'),
    );
    assert.equal(JSON.stringify(a.core.state), raw);
    a.setFailure(false);
    await a.run('sale', a.sale([{ productoId: a.service.id, cantidad: 1 }]), 'fallo');
    const confirmed = clone(a.core.state);
    assert.equal(validateFinancialState(confirmed, null, { strict: true }), true);
    const forged = clone(confirmed);
    forged.gastosNegocio = [];
    assert.throws(() => validateFinancialState(forged, confirmed), /obligación/);
    assert.equal(a.core.state.movimientos.length, before.movimientos.length);
  });
}
