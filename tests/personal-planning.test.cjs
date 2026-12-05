'use strict';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');
const { validateFinancialState } = require('../scripts/financial-validation.cjs');
for (const page of ['desktop.html', 'mobile.html']) {
  test(page + ': plan mensual se repite sin crear gastos ni cambiar meses anteriores', async () => {
    const a = app(page),
      c = a.core;
    await c.agregarMovimiento({
      tipo: 'GASTO',
      valor: 50,
      concepto: 'Factura real',
      categoria: 'Alimentación',
      fecha: '2026-12-01',
    });
    const history = JSON.stringify(c.state.movimientos);
    assert.equal(
      (
        await c.guardarPlanCategorias([
          { id: 'Alimentación', nombre: 'Alimentación', limite: 100 },
          { id: 'internet', nombre: 'Internet', limite: 80 },
        ])
      ).error,
      undefined,
    );
    assert.equal(c.getPresupuestoPeriodo(), 180);
    assert.equal(c.calcTotalGastos(), 50);
    await c.cambiarPeriodo(1);
    assert.equal(c.getPresupuestoPeriodo(), 180);
    assert.equal(c.calcTotalGastos(), 0);
    assert.equal(c.getLimitesCategorias().internet, 80);
    await c.guardarPlanCategorias([{ id: 'internet', nombre: 'Internet', limite: 90 }]);
    assert.equal(c.getPresupuestoPeriodo(), 90);
    await c.cambiarPeriodo(-1);
    assert.equal(c.getPresupuestoPeriodo(), 180);
    assert.equal(c.getLimitesCategorias().internet, 80);
    assert.equal(JSON.stringify(c.state.movimientos), history);
    assert.equal(app(page, { disk: a.disk, locks: a.locks }).core.getPresupuestoPeriodo(), 180);
    await c.cambiarPeriodo(2);
    assert.equal(c.getPresupuestoPeriodo(), 90);
    await c.cambiarPeriodo(-2);
    await c.guardarPlanCategorias([{ id: 'internet', nombre: 'Internet', limite: 500 }]);
    await c.cambiarPeriodo(2);
    assert.equal(c.getPresupuestoPeriodo(), 90);
    assert.equal(JSON.stringify(c.state.movimientos), history);
  });
  test(
    page + ': rechazo y recuperación del plan, historial de categorías y filtros exactos',
    async () => {
      const a = app(page),
        c = a.core,
        D = a.context.PersonalPlanningDomain;
      await c.agregarMovimiento({
        tipo: 'GASTO',
        valor: 10,
        concepto: 'Primero',
        categoria: 'x',
        fecha: '2026-12-01',
      });
      await c.guardarPlanCategorias([{ id: 'x', nombre: 'Servicio', limite: 100 }]);
      const before = JSON.stringify(c.state);
      a.setFailure(true);
      assert.ok((await c.guardarPlanCategorias([{ id: 'y', nombre: 'Otro', limite: 20 }])).error);
      assert.equal(JSON.stringify(c.state), before);
      a.setFailure(false);
      await c.guardarPlanCategorias([{ id: 'y', nombre: 'Otro', limite: 20 }]);
      assert.equal(
        c.getCategorias().gasto.some((r) => r.id === 'x'),
        false,
      );
      assert.equal(c.getCategorias(true).gasto.find((r) => r.id === 'x').nombre, 'Servicio');
      await c.agregarMovimiento({
        tipo: 'GASTO',
        valor: 20,
        concepto: 'Segundo',
        categoria: 'y',
        fecha: '2026-12-10',
      });
      assert.equal(D.query(c.state, { mode: 'SEMANA', week: '2026-W49' }).length, 1);
      assert.equal(D.query(c.state, { mode: 'MES', month: '2026-12' }).length, 2);
      assert.equal(
        D.query(c.state, { mode: 'FECHAS', from: '2026-12-10', to: '2026-12-10' }).length,
        1,
      );
      assert.throws(() => D.range({ mode: 'SEMANA', week: '2025-W53' }, c.state));
      assert.throws(() =>
        D.range({ mode: 'FECHAS', from: '2026-12-10', to: '2026-12-01' }, c.state),
      );
      const bad = JSON.parse(JSON.stringify(c.state));
      bad.planesCategorias['2026-12'].categorias[0].limite = -1;
      assert.throws(() => validateFinancialState(bad, c.state), /mensual/);
    },
  );
}
