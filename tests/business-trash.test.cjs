// Papelera empresarial: conservación, aislamiento y confirmación antes de publicar.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { app } = require('./helpers/browser-core.cjs');
async function setup(page) {
  const a = app(page);
  await a.core.setModuloActivo('EMPRESARIAL');
  a.run = async (command, data, key) =>
    (await a.core.getBusinessService().execute(command, data, key)).record;
  a.product = await a.run('saveProduct', {
    nombre: 'Catálogo ficticio',
    sku: 'TRASH',
    precioVenta: 20,
    costoUnitario: 10,
    stock: 0,
  });
  return a;
}
for (const page of ['desktop.html', 'mobile.html']) {
  test(`${page}: archivar conserva el catálogo y restaurar conserva cantidades e importes`, async () => {
    const a = await setup(page),
      personal = JSON.stringify(a.core.state.movimientos),
      id = a.product.id;
    await a.run('archive', { id, collection: 'productos' });
    const archived = a.core.state.productos.find((p) => p.id === id);
    assert.equal(archived.estado, 'ARCHIVADO');
    assert.ok(archived.archivadoEn);
    assert.equal(archived.estadoAnterior, 'DISPONIBLE');
    assert.equal(archived.costoUnitario, 10);
    assert.equal(archived.precioVenta, 20);
    await a.run('restoreArchived', { id, collection: 'productos' });
    const restored = a.core.getProductoById(id);
    assert.equal(restored.estado, 'DISPONIBLE');
    assert.equal(restored.stock, 0);
    assert.equal(restored.archivadoEn, undefined);
    const employee = await a.run('saveEmployee', {
      nombre: 'Colaborador ficticio',
      estado: 'INACTIVO',
    });
    await a.run('archive', { id: employee.id, collection: 'empleados' });
    await a.run('restoreArchived', { id: employee.id, collection: 'empleados' });
    assert.equal(a.core.state.empleados[0].estado, 'INACTIVO');
    const legacy = await a.run('saveProduct', {
      nombre: 'Archivo anterior',
      stock: 0,
      precioVenta: 1,
      estado: 'ARCHIVADO',
    });
    await a.run('restoreArchived', { id: legacy.id, collection: 'productos' });
    assert.equal(a.core.getProductoById(legacy.id).estado, 'DISPONIBLE');
    const reloaded = app(page, { disk: a.disk, locks: a.locks });
    assert.equal(reloaded.core.getProductoById(id).precioVenta, 20);
    assert.equal(JSON.stringify(a.core.state.movimientos), personal);
  });
  test(`${page}: purga confirmada sin referencias conserva la auditoría y admite reintento`, async () => {
    const a = await setup(page),
      id = a.product.id;
    await assert.rejects(
      () => a.run('purgeArchived', { id, collection: 'productos', confirmar: true }),
      /papelera/,
    );
    await a.run('archive', { id, collection: 'productos' });
    await assert.rejects(() => a.run('purgeArchived', { id, collection: 'productos' }), /Confirma/);
    const before = JSON.stringify(a.core.state),
      key = randomUUID();
    a.setFailure(true);
    await assert.rejects(
      () => a.run('purgeArchived', { id, collection: 'productos', confirmar: true }, key),
      /guardar|Quota/i,
    );
    assert.equal(JSON.stringify(a.core.state), before);
    a.setFailure(false);
    await a.run('purgeArchived', { id, collection: 'productos', confirmar: true }, key);
    await a.run('purgeArchived', { id, collection: 'productos', confirmar: true }, key);
    assert.equal(
      a.core.state.productos.some((p) => p.id === id),
      false,
    );
    assert.equal(
      a.core.state.businessLedger.audit.filter(
        (r) => r.action === 'purgeArchived' && r.recordId === id,
      ).length,
      1,
    );
    assert.equal(
      app(page, { disk: a.disk, locks: a.locks }).core.state.productos.some((p) => p.id === id),
      false,
    );
  });
  test(`${page}: existencias, recetas, órdenes e historial impiden borrar físicamente`, async () => {
    const a = await setup(page);
    const raw = await a.run('saveProduct', {
      nombre: 'Material ficticio',
      stock: 5,
      costoUnitario: 2,
      precioVenta: 3,
    });
    const recipe = await a.run('saveFormula', {
      nombre: 'Receta ficticia',
      productoId: a.product.id,
      cantidadBase: 1,
      ingredientes: [{ materiaPrimaId: raw.id, cantidadRequerida: 1 }],
    });
    const order = await a.run('saveProductionOrder', { formulaId: recipe.id, cantidad: 1 });
    for (const [collection, id] of [
      ['productos', raw.id],
      ['productos', a.product.id],
      ['formulas', recipe.id],
    ]) {
      await a.run('archive', { collection, id });
      const before = JSON.stringify(a.core.state);
      await assert.rejects(
        () => a.run('purgeArchived', { collection, id, confirmar: true }),
        /existencias|historial/,
      );
      assert.equal(JSON.stringify(a.core.state), before);
    }
    await a.run('archive', { id: order.id, collection: 'ordenesProduccion' });
    await a.run('restoreArchived', { id: order.id, collection: 'ordenesProduccion' });
    assert.equal(a.core.state.ordenesProduccion[0].estado, 'BORRADOR');
    await a.run('cancelProductionOrder', { id: order.id, motivo: 'Ensayo' });
    await a.run('archive', { id: order.id, collection: 'ordenesProduccion' });
    await a.run('restoreArchived', { id: order.id, collection: 'ordenesProduccion' });
    assert.equal(a.core.state.ordenesProduccion[0].estado, 'CANCELADA');
    assert.equal(a.core.state.productos.find((p) => p.id === raw.id).stock, 5);
    await assert.rejects(
      () => a.run('archive', { id: 'personal', collection: 'movimientos' }),
      /colección/,
    );
  });
  test(`${page}: se respetan negocio activo, permisos y revisiones de la papelera`, async () => {
    const a = await setup(page),
      id = a.product.id,
      first = a.core.state.negocioActivoId;
    await a.run('archive', { id, collection: 'productos' });
    await assert.rejects(
      () => a.run('restoreArchived', { id, collection: 'productos', revision: 0 }),
      /cambió|actualiz|revisión/i,
    );
    await a.run('saveBusiness', { nombre: 'Otro negocio ficticio' });
    await assert.rejects(
      () => a.run('restoreArchived', { id, collection: 'productos' }),
      /negocio activo/,
    );
    await assert.rejects(
      () => a.run('purgeArchived', { id, collection: 'productos', confirmar: true }),
      /negocio activo/,
    );
    await a.run('selectBusiness', { id: first });
    a.core.state.usuario.facturacionRol = 'LECTOR';
    await assert.rejects(
      () => a.run('restoreArchived', { id, collection: 'productos' }),
      /lectura/,
    );
  });
}
