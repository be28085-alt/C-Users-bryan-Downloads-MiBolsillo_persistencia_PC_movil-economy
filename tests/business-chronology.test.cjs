// Regresiones con candidatos ficticios; nunca abre la base financiera de la instalación.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');
const { validateFinancialState } = require('../scripts/financial-validation.cjs');
const clone = (value) => JSON.parse(JSON.stringify(value));
const date = '2026-12-07';
async function fixture(page) {
  const a = app(page);
  await a.core.setModuloActivo('EMPRESARIAL');
  a.run = async (action, data) => (await a.core.getBusinessService().execute(action, data)).record;
  a.product = await a.run('saveProduct', {
    nombre: 'Producto ficticio',
    stock: 5,
    costoUnitario: 10,
    precioVenta: 30,
  });
  a.customer = await a.run('saveCustomer', { nombre: 'Cliente ficticio', cedula: '123456' });
  a.supplier = await a.run('saveSupplier', { nombre: 'Proveedor ficticio' });
  return a;
}
for (const page of ['desktop.html', 'mobile.html']) {
  test(`${page}: una fabricación tampoco puede revertirse antes de su fecha`, async () => {
    const a = await fixture(page);
    const finished = await a.run('saveProduct', { nombre: 'Prenda ficticia', precioVenta: 50 });
    const recipe = await a.run('saveFormula', {
      nombre: 'Receta ficticia',
      productoId: finished.id,
      cantidadBase: 1,
      ingredientes: [{ materiaPrimaId: a.product.id, cantidadRequerida: 1 }],
    });
    const batch = await a.run('production', { formulaId: recipe.id, cantidad: 2, fecha: date });
    const before = JSON.stringify(a.core.state);
    await assert.rejects(
      () => a.run('cancelProduction', { id: batch.id, motivo: 'Ensayo', fecha: '2026-01-01' }),
      /anterior/,
    );
    assert.equal(JSON.stringify(a.core.state), before);
    await a.run('cancelProduction', { id: batch.id, motivo: 'Ensayo', fecha: date });
    assert.equal(a.core.getProductoById(a.product.id).stock, 5);
    assert.equal(a.core.getProductoById(finished.id).stock, 0);
  });
  test(`${page}: anulaciones anteriores son atómicas; se permite el mismo día`, async () => {
    const a = await fixture(page);
    for (const collection of ['ventas', 'compras', 'gastosNegocio', 'ingresosNegocio']) {
      const action = {
        ventas: 'sale',
        compras: 'purchase',
        gastosNegocio: 'saveExpense',
        ingresosNegocio: 'saveIncome',
      }[collection];
      const record = await a.run(action, {
        clienteId: a.customer.id,
        proveedorId: a.supplier.id,
        descripcion: 'Ensayo',
        monto: 10,
        fecha: date,
        tipoPago: 'CONTADO',
        detalles: [{ productoId: a.product.id, cantidad: 1, precioUnitario: 30 }],
      });
      const before = JSON.stringify(a.core.state);
      const disk = a.disk.get('FINANZAS_ETAPA_DATA_V2');
      await assert.rejects(
        () => a.run('cancel', { collection, id: record.id, motivo: 'Ensayo', fecha: '2026-01-01' }),
        /anterior/,
      );
      assert.equal(JSON.stringify(a.core.state), before);
      assert.equal(a.disk.get('FINANZAS_ETAPA_DATA_V2'), disk);
      await a.run('cancel', { collection, id: record.id, motivo: 'Mismo día', fecha: date });
      assert.equal(a.core.state[collection].find((r) => r.id === record.id).estado, 'ANULADA');
    }
  });
  test(`${page}: el servidor rechaza fechas manipuladas y conserva históricos intactos`, async () => {
    const a = await fixture(page);
    const sale = await a.run('sale', {
      clienteId: a.customer.id,
      fecha: date,
      tipoPago: 'CREDITO',
      detalles: [{ productoId: a.product.id, cantidad: 1, precioUnitario: 30 }],
    });
    await a.run('paySale', { ventaId: sale.id, monto: 1, fecha: date });
    const valid = clone(a.core.state);
    assert.equal(validateFinancialState(valid, valid), true);
    const payment = clone(valid);
    payment.pagosVenta[0].fecha = '2026-01-01';
    assert.throws(() => validateFinancialState(payment, valid), /anterior/);
    const legacy = clone(payment);
    const unrelated = clone(legacy);
    unrelated.saldoOculto = !unrelated.saldoOculto;
    assert.equal(validateFinancialState(unrelated, legacy), true);
    assert.throws(() => validateFinancialState(legacy, null, { strict: true }), /anterior/);
    const changedParent = clone(valid);
    changedParent.ventas[0].fecha = '2027-01-15';
    assert.throws(() => validateFinancialState(changedParent, valid), /anterior/);
    await a.run('cancel', { collection: 'ventas', id: sale.id, motivo: 'Ensayo', fecha: date });
    const canceled = clone(a.core.state);
    const forged = clone(canceled);
    forged.ventas[0].anulacion.fecha = '2026-01-01';
    assert.throws(() => validateFinancialState(forged, valid), /anterior/);
    assert.equal(validateFinancialState(forged, forged), true);
  });
}
