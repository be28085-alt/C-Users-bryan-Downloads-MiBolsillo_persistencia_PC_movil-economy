// Regresión con estados ficticios compartidos; nunca abre una base real.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, createLocks } = require('./helpers/browser-core.cjs');
const key = 'FINANZAS_ETAPA_DATA_V2';

for (const page of ['desktop.html', 'mobile.html']) {
  test(
    page + ': una copia abierta no sobrescribe la edición recibida de otra pestaña',
    async () => {
      const a = app(page);
      const created = await a.core.agregarMovimiento({
        tipo: 'INGRESO',
        concepto: 'Original',
        valor: 100.01,
        fecha: '2026-12-05',
      });
      const original = JSON.parse(
        JSON.stringify(a.core.state.movimientos.find((m) => m.id === created.id)),
      );
      const b = app(page, { disk: a.disk, locks: a.locks });
      assert.equal(
        (await b.core.actualizarMovimiento(created.id, { ...original, valor: 999 })).error,
        null,
      );
      await a.storage.refreshFromBackend();
      assert.equal(a.core.state.movimientos.find((m) => m.id === created.id).valor, 999);
      const disk = a.disk.get(key);
      const result = await a.core.actualizarMovimiento(
        created.id,
        { ...original, concepto: 'Borrador antiguo' },
        { expectedMovement: original },
      );
      assert.match(result.error, /movimiento cambió/i);
      assert.equal(a.disk.get(key), disk);
      assert.equal(a.core.state.movimientos.find((m) => m.id === created.id).valor, 999);
    },
  );

  test(page + ': presupuesto y plan comprueban el mes del editor dentro del bloqueo', async () => {
    const locks = createLocks();
    const a = app(page, { locks });
    await a.core.agregarMovimiento({
      tipo: 'INGRESO',
      concepto: 'Mes inicial',
      valor: 10,
      fecha: '2026-12-05',
    });
    const b = app(page, { disk: a.disk, locks });
    const expectedPeriod = a.core.clavePeriodo();
    let release, entered;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const acquired = new Promise((resolve) => {
      entered = resolve;
    });
    const blocker = locks.request('mibolsillo-invoicing-v1', {}, () => {
      entered();
      return held;
    });
    await acquired;
    const changeMonth = b.core.cambiarPeriodo(-1);
    const budget = a.core.actualizarPresupuesto(111000, { expectedPeriod });
    const plan = a.core.guardarPlanCategorias(
      [{ id: 'x', nombre: 'Categoría ficticia', limite: 200 }],
      true,
      { expectedPeriod },
    );
    release();
    await blocker;
    await changeMonth;
    const disk = a.disk.get(key);
    assert.match((await budget).error, /cambió el mes/i);
    assert.match((await plan).error, /cambió el mes/i);
    assert.equal(a.disk.get(key), disk);
    assert.equal(a.core.clavePeriodo(), '2026-11');
    assert.equal(
      (await a.core.actualizarPresupuesto(222000, { expectedPeriod: '2026-11' })).error,
      undefined,
    );
    assert.equal(app(page, { disk: a.disk, locks }).core.getPresupuestoPeriodo(), 222000);
  });
}
