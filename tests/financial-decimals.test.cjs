'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { app } = require('./helpers/browser-core.cjs');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const { amount } = require('../scripts/financial-validation.cjs');

test('el límite del servidor compara decimales sin perder fracciones al convertir a Number', () => {
  assert.throws(() => amount('100000000000000.001', 'synthetic'), /Importe inválido/);
  assert.throws(() => amount('0'.repeat(129), 'synthetic'), /Importe inválido/);
  assert.doesNotThrow(() => amount('100000000000000', 'synthetic'));
  assert.doesNotThrow(() => amount('0.0001', 'synthetic', true));
});

test('HALF_UP decimal evita empates binarios y conserva escalas explícitas', () => {
  const decimal = app().context.FinanzasDecimal;
  for (const [input, expected] of [
    ['10.075', 10.08],
    ['1.005', 1.01],
    ['-1.005', -1.01],
    ['0.004', 0],
    ['999.995', 1000],
    [1e-7, 0],
  ]) {
    assert.equal(decimal.round(input), expected);
  }
  assert.equal(decimal.round('1.23455', 4), 1.2346);
  assert.equal(decimal.round('1.5', 0), 2);
  assert.equal(decimal.compare('100000000000000.001', '100000000000000'), 1);
  assert.equal(decimal.units('100000000000000.001', 3), 100000000000000001n);
  for (const invalid of [NaN, Infinity, '', '10.490,00', '1e999999']) {
    assert.throws(() => decimal.round(invalid));
  }
  assert.throws(() => decimal.round('90071992547409.91'));
  assert.throws(() => decimal.round('9007199254740992', 0));
});

test('la suma conserva centavos entre magnitudes y redondea el histórico al final', () => {
  const decimal = app().context.FinanzasDecimal;
  assert.equal(decimal.sum([1e12, ...Array(1000).fill(0.01), -1e12]), 10);
  assert.equal(decimal.sum([-1e12, ...Array(1000).fill(0.01), 1e12]), 10);
  assert.equal(decimal.sum(['0.004', '0.004']), 0.01);
  assert.equal(decimal.sum(['0.1', '0.2', '-0.3']), 0);
});

for (const entry of ['desktop.html', 'mobile.html']) {
  test(`${entry}: costos de cuatro decimales conservan su escala o se rechazan antes de escribir`, async (t) => {
    const directory = fs.mkdtempSync(path.resolve(__dirname, '../tmp/phase6-cost-'));
    const filename = path.join(directory, 'synthetic.sqlite');
    const server = createServer({ dbPath: filename });
    server.sqlite.backups.close();
    t.after(() => server.sqlite.store.close());
    const session = await server.sqlite.accounts.register({
      nombre: 'Negocio ficticio',
      email: 'cost@example.test',
      password: 'Prueba-aislada-2026',
    });
    const repository = server.sqlite.accounts.scoped(session.user.id);
    const before = repository.get(),
      envelope = JSON.parse(before);
    const { context } = app(entry);
    envelope.data.moduloActivo = 'EMPRESARIAL';
    context.BusinessSchema.migrate(envelope.data);
    const data = {
      nombre: 'Producto ficticio',
      stock: '1',
      precioVenta: '1',
      costoUnitario: '999999999999.0003',
    };
    assert.throws(
      () => context.BusinessCommands.commands.saveProduct(envelope.data, data),
      /precisión/,
    );
    assert.equal(repository.get(), before);
    context.BusinessCommands.commands.saveProduct(envelope.data, {
      ...data,
      costoUnitario: '4416.6667',
    });
    envelope.revision = randomUUID();
    assert.deepEqual(repository.compareAndSet(before, JSON.stringify(envelope)), { ok: true });
    const reader = new DatabaseSync(filename, { readOnly: true });
    try {
      const state = JSON.parse(
        reader.prepare('SELECT raw FROM user_states WHERE user_id=?').get(session.user.id).raw,
      ).data;
      assert.equal(context.InvoiceMoney.units(state.productos[0].costoUnitario, 4), 44166667n);
    } finally {
      reader.close();
    }
  });

  test(`${entry}: saldo, resumen y presupuesto calculan centavos sin mutar registros`, () => {
    const { context } = app(entry);
    const movements = [
      ...Array.from({ length: 1000 }, (_, index) => ({
        id: String(index),
        tipo: 'INGRESO',
        valor: 0.01,
      })),
      { tipo: 'GASTO', valor: 1e12 },
    ];
    const before = JSON.stringify(movements);
    assert.equal(context.PersonalMovementsDomain.calcularSaldoTotal(1e12, movements), 10);
    assert.equal(context.PersonalMovementsDomain.calcularResumenPeriodo(movements).ingresos, 10);
    const expenses = Array.from({ length: 1000 }, () => ({
      tipo: 'GASTO',
      valor: 0.01,
      categoria: 'Otros',
    }));
    assert.equal(
      context.PersonalBudgetDomain.calcularEstadoPresupuestoGlobal(10, expenses).restante,
      0,
    );
    assert.equal(
      context.PersonalBudgetDomain.calcularDesgloseCategorias({ Otros: 10 }, expenses)[0].gastado,
      10,
    );
    assert.equal(
      context.PersonalBudgetDomain.calcularDesgloseCategorias({ toString: 1 }, [
        { tipo: 'GASTO', valor: 0.1, categoria: 'toString' },
      ])[0].gastado,
      0.1,
    );
    assert.equal(JSON.stringify(movements), before);
  });

  test(`${entry}: el importe corregido confirma 10.08 en SQLite y sobrevive a otra conexión`, async (t) => {
    const directory = fs.mkdtempSync(path.resolve(__dirname, '../tmp/phase6-money-'));
    const filename = path.join(directory, 'synthetic.sqlite');
    const server = createServer({ dbPath: filename });
    t.after(() => {
      server.sqlite.backups.close();
      server.sqlite.store.close();
    });
    const session = await server.sqlite.accounts.register({
      nombre: 'Cuenta ficticia',
      email: 'decimal@example.test',
      password: 'Solo-pruebas-2026',
    });
    const repository = server.sqlite.accounts.scoped(session.user.id);
    const previous = repository.get();
    const envelope = JSON.parse(previous);
    const { context } = app(entry);
    context.PersonalCommands.agregarMovimiento(envelope.data, {
      tipo: 'INGRESO',
      valor: '10.075',
      concepto: 'Ingreso sintético',
      categoria: 'Otros',
      cuenta: 'Principal',
      fecha: '2028-02-29',
    });
    envelope.revision = randomUUID();
    assert.deepEqual(repository.compareAndSet(previous, JSON.stringify(envelope)), { ok: true });
    const reader = new DatabaseSync(filename, { readOnly: true });
    try {
      const persisted = JSON.parse(
        reader.prepare('SELECT raw FROM user_states WHERE user_id=?').get(session.user.id).raw,
      ).data;
      assert.equal(persisted.movimientos[0].valor, 10.08);
      assert.equal(persisted.movimientos[0].fecha, '2028-02-29');
      assert.equal(
        context.PersonalMovementsDomain.calcularSaldoTotal(0, persisted.movimientos),
        10.08,
      );
      assert.equal(reader.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.equal(reader.prepare('PRAGMA foreign_key_check').all().length, 0);
    } finally {
      reader.close();
    }
  });
}
