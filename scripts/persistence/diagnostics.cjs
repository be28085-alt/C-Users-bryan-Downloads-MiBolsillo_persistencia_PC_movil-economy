'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { validateFinancialState } = require('../financial-validation.cjs');
let decimal;
function money() {
  if (!decimal) {
    const context = vm.createContext({});
    context.window = context;
    vm.runInContext(
      fs.readFileSync(path.resolve(__dirname, '../../src/domains/shared/decimalMoney.js'), 'utf8'),
      context,
    );
    decimal = context.FinanzasDecimal;
  }
  return decimal;
}

/**
 * Revisa un documento sin normalizarlo, repararlo ni devolver importes o identidades.
 * Una diferencia con historial incompleto se clasifica para revisión, no como fraude.
 * @param {object} state Documento financiero de una única cuenta.
 * @returns {object} Códigos y conteos agregados; nunca registros ni valores privados.
 */
function analyzeState(state) {
  const issues = new Map();
  const add = (code, severity = 'review') => {
    const previous = issues.get(code);
    issues.set(code, { code, severity, count: (previous?.count || 0) + 1 });
  };
  try {
    validateFinancialState(state, null, { strict: true });
  } catch {
    add('document-validation-failed', 'error');
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { findings: [...issues.values()] };
  }
  const list = (key) =>
    Array.isArray(state[key]) ? state[key].filter((row) => row && typeof row === 'object') : [];
  const D = money();
  try {
    const movements = list('movimientos');
    const payments = list('abonosDeudas');
    for (const key of ['movimientos', 'abonosDeudas']) {
      const seen = new Set();
      for (const record of list(key)) {
        if (!record.operationKey) continue;
        if (seen.has(record.operationKey)) add('duplicate-personal-operation', 'error');
        seen.add(record.operationKey);
      }
    }
    for (const payment of payments) {
      if (!payment.movimientoId) add('debt-payment-unlinked');
    }
    for (const debt of list('deudas')) {
      const paid = D.sum(
        payments.filter((p) => p.deudaId === debt.id).map((p) => p.monto ?? p.valor ?? 0),
      );
      if (
        D.compare(
          D.sum([debt.saldoPendiente ?? 0, paid]),
          debt.montoInicial ?? debt.valorInicial ?? 0,
        )
      ) {
        add('debt-history-gap');
      }
    }
    for (const goal of list('metas')) {
      const saved = D.sum(
        list('aportesMetas')
          .filter((p) => p.metaId === goal.id)
          .map((p) => p.monto ?? p.valor ?? 0),
      );
      if (D.compare(saved, goal.montoActual ?? goal.ahorrado ?? 0)) add('goal-contributions-gap');
    }
    const change = (items) =>
      items.map((m) =>
        m.tipo === 'INGRESO' ? (m.valor ?? 0) : m.tipo === 'GASTO' ? -(Number(m.valor) || 0) : 0,
      );
    const global = D.sum([state.saldoInicial ?? 0, ...change(movements)]);
    const accountBalances = list('cuentas').map((account) => {
      const names = new Set([account.id, account.nombre]);
      if (account.id === 'cuenta-principal' || /principal/i.test(account.nombre || '')) {
        names.add('Principal');
      }
      const base =
        account.id === 'cuenta-principal'
          ? (state.saldoInicial ?? 0)
          : (account.saldoInicial ?? account.saldo ?? 0);
      return D.sum([
        base,
        ...change(movements.filter((m) => m.cuentaId === account.id || names.has(m.cuenta))),
      ]);
    });
    if (accountBalances.length && D.compare(global, D.sum(accountBalances))) {
      add('account-total-vs-global-gap');
    }
    for (const product of list('productos')) {
      const history = list('movimientosInventario').filter((m) => m.productoId === product.id);
      let previous;
      for (const record of history) {
        if (
          previous !== undefined &&
          record.stockAnterior !== undefined &&
          D.compare(previous, record.stockAnterior)
        ) {
          add('inventory-chain-gap');
        }
        previous = record.stockPosterior;
      }
      if (previous !== undefined && D.compare(previous, product.stock ?? 0)) {
        add('inventory-final-stock-gap');
      }
    }
  } catch {
    add('monetary-range-or-representation', 'error');
  }
  return { findings: [...issues.values()] };
}

/**
 * Abre una base existente en lectura y mantiene una instantánea coherente del diagnóstico.
 * @param {string} filename Ruta administrativa explícita; no existe ruta real por defecto.
 * @returns {object} Integridad SQLite y hallazgos agregados sin cuerpos ni credenciales.
 * @throws {Error} Si la base no puede leerse; la CLI sanea el diagnóstico técnico.
 * No ejecuta migraciones ni se utiliza desde un endpoint. Un WAL activo puede
 * requerir archivos auxiliares del motor: ensayar sobre una copia consistente.
 */
function inspectDatabase(filename) {
  if (!fs.statSync(filename).isFile()) throw new Error('Se requiere una base existente.');
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=5000; BEGIN');
    const checks = {};
    for (const pragma of ['quick_check', 'integrity_check']) {
      checks[pragma] = db
        .prepare('PRAGMA ' + pragma)
        .all()
        .every((row) => row[pragma] === 'ok');
    }
    checks.foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all().length;
    const findings = new Map();
    let documents = 0;
    for (const table of ['app_state', 'user_states']) {
      if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) {
        continue;
      }
      for (const row of db.prepare('SELECT raw FROM ' + table).iterate()) {
        documents++;
        let result;
        try {
          result = analyzeState(JSON.parse(row.raw).data);
        } catch {
          result = { findings: [{ code: 'invalid-json-envelope', severity: 'error', count: 1 }] };
        }
        for (const finding of result.findings) {
          const previous = findings.get(finding.code);
          findings.set(finding.code, { ...finding, count: finding.count + (previous?.count || 0) });
        }
      }
    }
    db.exec('COMMIT');
    return {
      mode: 'read-only',
      checks,
      documents,
      findings: [...findings.values()],
      repaired: false,
    };
  } finally {
    db.close();
  }
}
module.exports = { analyzeState, inspectDatabase };
