// Solo bases y credenciales ficticias; nunca lee DPAPI ni envía correo real.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { activate, fingerprint } = require('../scripts/activate-email-schema.cjs');
const { applyEmailCodes } = require('../scripts/persistence/email-code-schema.cjs');
const { loadLocalEmail } = require('../scripts/local-email-config.cjs');
function fixture() {
  const root = fs.mkdtempSync(path.resolve('tmp/email-activation-'));
  fs.mkdirSync(path.join(root, 'database'));
  const filename = path.join(root, 'database', 'synthetic.sqlite');
  const db = new DatabaseSync(filename);
  db.exec(
    'CREATE TABLE fictitious_state(id INTEGER PRIMARY KEY, raw TEXT); INSERT INTO fictitious_state VALUES(1,\'{"saldo":12.34}\');',
  );
  db.close();
  return { root, filename };
}
test('activación ensaya recuperación, preserva todos los datos y es idempotente', () => {
  const { filename } = fixture();
  assert.equal(activate({ filename }).snapshotCreated, false);
  const result = activate({ filename, apply: true });
  assert.equal(result.existingDataPreserved, true);
  assert.equal(result.recoveryValidated, true);
  assert.equal(result.rehearsalValidated, true);
  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    assert.equal(db.prepare('SELECT raw FROM fictitious_state').get().raw, '{"saldo":12.34}');
    assert.equal(db.prepare('SELECT count(*) AS n FROM auth_email_codes').get().n, 0);
  } finally {
    db.close();
  }
  assert.equal(activate({ filename, apply: true }).snapshotCreated, false);
});
test('fallar la comprobación previa al COMMIT revierte DDL y registro de versión juntos', () => {
  const { filename } = fixture();
  const db = new DatabaseSync(filename);
  try {
    const before = fingerprint(db);
    assert.throws(
      () =>
        applyEmailCodes(db, {
          validate() {
            throw new Error('fallo ficticio');
          },
        }),
      /ficticio/,
    );
    assert.equal(fingerprint(db), before);
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='auth_email_schema'").get().n,
      0,
    );
  } finally {
    db.close();
  }
});
test('el arranque solo carga claves para la base activada; el entorno y otros hosts prevalecen', () => {
  const { root, filename } = fixture();
  let reads = 0;
  const options = {
    root,
    dbPath: filename,
    env: {},
    read() {
      reads++;
      return { password: 'clave-ficticia', codeSecret: 'x'.repeat(40) };
    },
    delivery: () => async () => {},
  };
  assert.deepEqual(loadLocalEmail(options), {});
  fs.mkdirSync(path.join(root, 'private'));
  fs.writeFileSync(
    path.join(root, 'private/email-runtime.json'),
    JSON.stringify({
      version: 1,
      enabled: true,
      schema: '007-001-email-codes',
      database: 'database/synthetic.sqlite',
    }),
  );
  fs.writeFileSync(path.join(root, '.email-secrets.xml'), 'solo-ficticio');
  assert.equal(loadLocalEmail(options).enabled, true);
  assert.equal(reads, 1);
  assert.deepEqual(loadLocalEmail({ ...options, host: '0.0.0.0' }), {});
  assert.deepEqual(loadLocalEmail({ ...options, dbPath: path.join(root, 'otra.sqlite') }), {});
  assert.deepEqual(loadLocalEmail({ ...options, env: { MIBOLSILLO_EMAIL_VERIFICATION: '0' } }), {});
  assert.equal(reads, 1);
});
