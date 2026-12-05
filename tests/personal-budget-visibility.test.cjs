'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');

for (const page of ['desktop.html', 'mobile.html']) {
  test(
    page + ': el desglose conserva todos los gastos aunque el plan retire categorías',
    async () => {
      const fixture = app(page);
      const core = fixture.core;
      await core.guardarPlanCategorias([
        { id: 'Transporte', nombre: 'Transporte', limite: 0 },
        { id: 'custom-id', nombre: 'Gastos hormiga', limite: 100000 },
      ]);
      for (const [categoria, valor] of [
        ['Transporte', 50000],
        ['custom-id', 50000],
        ['Deudas', 10000],
      ]) {
        const result = await core.agregarMovimiento({
          tipo: 'GASTO',
          concepto: 'Gasto ficticio',
          categoria,
          valor,
          fecha: '2026-12-02',
        });
        assert.equal(result.error, undefined);
      }
      const movements = JSON.stringify(core.state.movimientos);
      const verify = (current) => {
        const rows = current.getCategoriasPresupuesto();
        assert.equal(current.calcTotalGastos(), 110000);
        assert.equal(
          rows.reduce((sum, row) => sum + row.gastado, 0),
          110000,
        );
        assert.equal(
          current.getPresupuestoDesglose().reduce((sum, row) => sum + row.gastado, 0),
          110000,
        );
        assert.equal(rows.find((row) => row.id === 'custom-id').nombre, 'Gastos hormiga');
        assert.equal(rows.find((row) => row.id === 'custom-id').gastado, 50000);
        assert.equal(rows.find((row) => row.id === 'Deudas').gastado, 10000);
        assert.equal(current.calcGastosPorCategoria()['custom-id'], 50000);
        assert.equal(JSON.stringify(current.state.movimientos), movements);
      };
      verify(core);
      await core.guardarPlanCategorias([
        { id: 'Transporte', nombre: 'Transporte', limite: 100000 },
      ]);
      verify(core);
      assert.ok(core.evaluarAlertas().some((alert) => alert.titulo.includes('Gastos hormiga')));
      verify(app(page, { disk: fixture.disk, locks: fixture.locks }).core);
      await core.cambiarPeriodo(1);
      assert.equal(core.calcTotalGastos(), 0);
      assert.equal(
        core.getCategoriasPresupuesto().reduce((sum, row) => sum + row.gastado, 0),
        0,
      );
    },
  );

  test(page + ': la suma por categoría redondea el histórico al final, igual al total', () => {
    const { core, context } = app(page);
    core.state.movimientos = [0.005, 0.005].map((valor, index) => ({
      id: 'fraction-' + index,
      tipo: 'GASTO',
      categoria: 'Otros',
      valor,
      fecha: '2026-12-02',
    }));
    assert.equal(core.calcTotalGastos(), 0.01);
    assert.equal(core.calcGastosPorCategoria().Otros, 0.01);
    assert.equal(core.getCategoriasPresupuesto().find((row) => row.id === 'Otros').gastado, 0.01);
    const rows = context.PersonalBudgetDomain.calcularDesgloseCategorias({}, [
      { tipo: 'GASTO', categoria: 'toString', valor: 10 },
      { tipo: 'GASTO', valor: 20 },
      { tipo: 'INGRESO', categoria: 'Salario', valor: 100 },
    ]);
    assert.deepEqual(
      Array.from(rows, (row) => [row.categoria, row.gastado]),
      [
        ['toString', 10],
        ['Otros', 20],
      ],
    );
  });
}
