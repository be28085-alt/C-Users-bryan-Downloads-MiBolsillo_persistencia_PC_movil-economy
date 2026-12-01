'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { Worker } = require('node:worker_threads');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const { createPrivateSnapshot } = require('../scripts/private-files.cjs');
const { applyMigrations, planMigrations } = require('../scripts/persistence/schema-migrations.cjs');
const { analyzeState, inspectDatabase } = require('../scripts/persistence/diagnostics.cjs');
const { run, isolatedDatabase } = require('../scripts/migrate-schema.cjs');

async function fixture(t) {
  const directory = fs.mkdtempSync(path.resolve(__dirname, '../tmp/phase6-integrity-'));
  const filename = path.join(directory, 'synthetic.sqlite');
  const server = createServer({ dbPath: filename });
  server.sqlite.backups.close();
  t.after(() => server.sqlite.store.close());
  const accounts = server.sqlite.accounts;
  const session = await accounts.register({
    nombre: 'Persona ficticia',
    email: 'integrity@example.test',
    password: 'Prueba-aislada-2026',
  });
  return {
    directory,
    filename,
    accounts,
    db: server.sqlite.store.db,
    session,
    repository: accounts.scoped(session.user.id),
  };
}
function candidate(raw, mutate = () => {}) {
  const envelope = JSON.parse(raw);
  mutate(envelope.data);
  envelope.revision = randomUUID();
  return JSON.stringify(envelope);
}

test('migración aditiva confirma una sola versión, conserva estados y evita sobres y FK inválidos', async (t) => {
  const f = await fixture(t),
    before = f.repository.get();
  assert.equal(planMigrations(f.db)[0].applied, false);
  assert.equal(applyMigrations(f.db)[0].applied, true);
  assert.equal(applyMigrations(f.db)[0].applied, true);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM persistence_migrations').get().n, 1);
  assert.equal(f.db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(f.repository.get(), before);
  for (const raw of ['{}', '{"data":null}', '{"data":[]}', '{']) {
    assert.throws(() =>
      f.db.prepare('UPDATE user_states SET raw=? WHERE user_id=?').run(raw, f.session.user.id),
    );
  }
  assert.throws(
    () => f.db.prepare('INSERT INTO user_states(user_id,raw) VALUES(?,?)').run(999, before),
    /FOREIGN KEY/,
  );
  assert.throws(() => f.db.prepare('UPDATE user_states SET raw=NULL').run(), /NOT NULL|envelope/);
  assert.equal(f.repository.get(), before);
  assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

test('migración rechaza documentos históricos inválidos y no deja DDL ni registro parcial', async (t) => {
  const f = await fixture(t);
  f.db.prepare('UPDATE user_states SET raw=?').run('{}');
  assert.throws(() => applyMigrations(f.db), /documentos inválidos/);
  assert.equal(
    f.db
      .prepare(
        "SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('persistence_migrations','storage_receipts_retention')",
      )
      .get().n,
    0,
  );
  assert.equal(f.repository.get(), '{}');
});

test('migración detecta checksum y deriva de esquema en lugar de fingir aplicación correcta', async (t) => {
  const f = await fixture(t);
  applyMigrations(f.db);
  f.db.prepare('UPDATE persistence_migrations SET checksum=?').run('synthetic-tampering');
  assert.throws(() => planMigrations(f.db), /definición/);
  f.db.exec('DELETE FROM persistence_migrations');
  assert.throws(() => applyMigrations(f.db), /sin registro/);
});

test('fallo durante DDL revierte el índice y los metadatos creados en la misma transacción', async (t) => {
  const f = await fixture(t);
  // Se fuerza un fallo real después del DDL, al registrar su confirmación.
  f.db
    .exec(`CREATE TABLE persistence_migrations (id TEXT PRIMARY KEY, checksum TEXT, applied_at TEXT);
    CREATE TRIGGER fail_confirmation BEFORE INSERT ON persistence_migrations
    BEGIN SELECT RAISE(ABORT,'synthetic confirmation failure'); END;`);
  assert.throws(() => applyMigrations(f.db));
  assert.equal(
    f.db
      .prepare(
        "SELECT count(*) AS n FROM sqlite_schema WHERE name IN ('storage_receipts_retention','user_states_envelope_insert','user_states_envelope_update')",
      )
      .get().n,
    0,
  );
});

test('índice elimina la ordenación temporal de retención sin cambiar los recibos conservados', async (t) => {
  const f = await fixture(t);
  const insert = f.db.prepare('INSERT INTO storage_receipts VALUES(?,?,?,?)');
  f.db.exec('BEGIN');
  for (let index = 0; index < 5100; index++) {
    insert.run('user:1', 'operation-' + index, 'synthetic-hash', index % 7);
  }
  insert.run('user:2', 'operation-0', 'other-owner-hash', 0);
  f.db.exec('COMMIT');
  const query =
    'SELECT rowid FROM storage_receipts WHERE scope=? ORDER BY created_at DESC,rowid DESC LIMIT 5000';
  const expected = f.db.prepare(query).all('user:1');
  assert.ok(
    f.db
      .prepare('EXPLAIN QUERY PLAN ' + query)
      .all('user:1')
      .some((row) => /TEMP B-TREE/.test(row.detail)),
  );
  applyMigrations(f.db);
  assert.ok(
    f.db
      .prepare('EXPLAIN QUERY PLAN ' + query)
      .all('user:1')
      .every((row) => !/TEMP B-TREE/.test(row.detail)),
  );
  assert.deepEqual(f.db.prepare(query).all('user:1'), expected);
  const { receipts } = require('../scripts/storage-receipts.cjs');
  f.db.exec('BEGIN IMMEDIATE');
  receipts(f.db, 'user:1').remember({
    operationId: 'latest-operation',
    requestHash: 'latest-hash',
  });
  f.db.exec('COMMIT');
  assert.equal(
    f.db.prepare('SELECT count(*) AS n FROM storage_receipts WHERE scope=?').get('user:1').n,
    5000,
  );
  assert.equal(receipts(f.db, 'user:1').get('operation-0'), undefined);
  assert.equal(receipts(f.db, 'user:2').get('operation-0').request_hash, 'other-owner-hash');
});

test('estado, perfil y recibo hacen rollback juntos cuando falla la confirmación del recibo', async (t) => {
  const f = await fixture(t);
  const first = f.repository.get();
  const next = candidate(first);
  const receipt = { operationId: 'synthetic-operation', requestHash: 'synthetic-hash' };
  assert.deepEqual(f.repository.compareAndSet(first, next, receipt), { ok: true });
  const conflicting = candidate(next, (state) => {
    state.usuario.nombre = 'Cambio ficticio rechazado';
  });
  assert.throws(() => f.repository.compareAndSet(next, conflicting, receipt), /UNIQUE/);
  assert.equal(f.repository.get(), next);
  assert.equal(
    f.db.prepare('SELECT nombre FROM auth_users WHERE id=?').get(f.session.user.id).nombre,
    'Persona ficticia',
  );
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM storage_receipts').get().n, 1);
});

test('dos conexiones rechazan una actualización obsoleta y conservan la primera revisión', async (t) => {
  const f = await fixture(t);
  const { openStore } = require('../scripts/backend/sqlite-state-repository.cjs');
  const { openAccounts } = require('../scripts/auth-store.cjs');
  const other = openStore(f.filename);
  t.after(() => other.close());
  const repository = openAccounts(other.db, f.filename).scoped(f.session.user.id);
  const before = repository.get(),
    first = candidate(before),
    stale = candidate(before);
  assert.deepEqual(f.repository.compareAndSet(before, first), { ok: true });
  assert.equal(repository.compareAndSet(before, stale).ok, false);
  assert.equal(repository.get(), first);
});

test('SQLITE_BUSY real conserva estado y permite confirmar después de liberar al escritor', async (t) => {
  const f = await fixture(t),
    before = f.repository.get();
  const worker = new Worker(
    `
    const { parentPort, workerData } = require('node:worker_threads');
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(workerData);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    parentPort.on('message', () => { db.exec('ROLLBACK'); db.close(); parentPort.close(); });
  `,
    { eval: true, workerData: f.filename },
  );
  t.after(() => worker.terminate());
  await once(worker, 'message');
  f.db.exec('PRAGMA busy_timeout=25');
  assert.throws(() => f.repository.compareAndSet(before, candidate(before)), /locked|busy/i);
  assert.equal(f.repository.get(), before);
  const released = once(worker, 'exit');
  worker.postMessage('release');
  await released;
  assert.deepEqual(f.repository.compareAndSet(before, candidate(before)), { ok: true });
});

test('snapshot con WAL conserva usuarios, sesiones, documentos y relaciones al abrirse aislado', async (t) => {
  const f = await fixture(t);
  f.db.exec('PRAGMA wal_autocheckpoint=0');
  const before = f.repository.get();
  const next = candidate(before, (state) => {
    state.movimientos.push({
      id: 'income',
      tipo: 'INGRESO',
      valor: 10.08,
      concepto: 'Ficticio',
      fecha: '2028-02-29',
    });
    state.presupuestosPorPeriodo = { '2028-02': { limite: 100, limitesCategorias: {} } };
    state.cuentas.push({ id: 'account', nombre: 'Cuenta ficticia', saldoInicial: 0 });
    state.metas.push({ id: 'goal', nombre: 'Meta ficticia', montoObjetivo: 100, montoActual: 5 });
    state.aportesMetas.push({ id: 'contribution', metaId: 'goal', monto: 5, fecha: '2028-02-29' });
    state.deudas.push({
      id: 'debt',
      nombre: 'Deuda ficticia',
      montoInicial: 50,
      saldoPendiente: 40,
    });
    state.movimientos.push({
      id: 'expense',
      tipo: 'GASTO',
      valor: 10,
      concepto: 'Pago ficticio',
      fecha: '2028-02-29',
      cuentaId: 'account',
      deudaId: 'debt',
      abonoDeudaId: 'payment',
    });
    state.abonosDeudas.push({
      id: 'payment',
      deudaId: 'debt',
      monto: 10,
      fecha: '2028-02-29',
      cuentaId: 'account',
      movimientoId: 'expense',
    });
    state.productos.push({
      id: 'product',
      nombre: 'Producto ficticio',
      negocioId: 'neg-1',
      stock: 1,
      costoUnitario: '4.1234',
    });
    state.movimientosInventario.push({
      id: 'entry',
      productoId: 'product',
      negocioId: 'neg-1',
      fecha: '2028-02-29',
      cantidad: 1,
      stockAnterior: 0,
      stockPosterior: 1,
    });
  });
  f.repository.compareAndSet(before, next);
  const snapshot = path.join(f.directory, 'restored.sqlite');
  createPrivateSnapshot(f.db, snapshot);
  const restored = new DatabaseSync(snapshot, { readOnly: true });
  try {
    assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.equal(restored.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.deepEqual(
      restored.prepare('SELECT * FROM auth_users').all(),
      f.db.prepare('SELECT * FROM auth_users').all(),
    );
    assert.deepEqual(
      restored.prepare('SELECT * FROM auth_sessions').all(),
      f.db.prepare('SELECT * FROM auth_sessions').all(),
    );
    assert.equal(restored.prepare('SELECT raw FROM user_states').get().raw, next);
  } finally {
    restored.close();
  }
  assert.throws(() => createPrivateSnapshot(f.db, snapshot), /existe/);
});

test('herramienta de migración planifica sin escribir y guarda copia verificable antes de aplicar', async (t) => {
  const f = await fixture(t),
    before = f.repository.get();
  assert.equal(run({ filename: f.filename }).mode, 'plan');
  assert.equal(planMigrations(f.db)[0].applied, false);
  const result = run({ filename: f.filename, apply: true });
  assert.equal(result.snapshotCreated, true);
  assert.match(result.snapshotChecksum, /^[a-f0-9]{64}$/);
  const backup = new DatabaseSync(path.join(f.directory, result.snapshotFile), { readOnly: true });
  try {
    assert.equal(backup.prepare('SELECT raw FROM user_states').get().raw, before);
  } finally {
    backup.close();
  }
  assert.equal(run({ filename: f.filename, apply: true }).snapshotCreated, false);
  assert.throws(() => isolatedDatabase(path.resolve(__dirname, '../package.json')), /aisladas/);
  assert.equal(f.repository.get(), before);
});

test('diagnóstico solo lectura detecta inconsistencias sin publicar datos o repararlos', async (t) => {
  const f = await fixture(t);
  const envelope = JSON.parse(f.repository.get());
  envelope.data.deudas.push({
    id: 'synthetic-debt',
    nombre: 'PRIVATE_SYNTHETIC_LABEL',
    montoInicial: 100,
    saldoPendiente: 20,
  });
  envelope.data.abonosDeudas.push({
    id: 'synthetic-payment',
    deudaId: 'synthetic-debt',
    monto: 30,
    fecha: '2026-11-28',
  });
  const raw = JSON.stringify(envelope);
  f.db.prepare('UPDATE user_states SET raw=?').run(raw);
  const result = inspectDatabase(f.filename);
  assert.equal(result.mode, 'read-only');
  assert.equal(result.repaired, false);
  assert.equal(result.checks.integrity_check, true);
  assert.ok(result.findings.some((finding) => finding.code === 'debt-payment-unlinked'));
  assert.ok(
    result.findings.some(
      (finding) => finding.code === 'debt-history-gap' && finding.severity === 'review',
    ),
  );
  assert.ok(!JSON.stringify(result).includes('PRIVATE_SYNTHETIC_LABEL'));
  assert.ok(!JSON.stringify(result).includes('integrity@example.test'));
  assert.equal(f.repository.get(), raw);
  assert.ok(
    analyzeState({ movimientos: [{ id: 'same' }, { id: 'same' }] }).findings.some(
      (finding) => finding.severity === 'error',
    ),
  );
});
