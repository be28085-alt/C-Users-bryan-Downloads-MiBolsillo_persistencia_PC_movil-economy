// Intervención explícita 007-001: no se importa al arrancar y no sustituye el CLI aislado.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const { createPrivateSnapshot } = require('./private-files.cjs');
const { planEmailCodes, applyEmailCodes } = require('./persistence/email-code-schema.cjs');
const ROOT = path.resolve(__dirname, '..');
const NEW_TABLES = new Set(['auth_email_codes', 'auth_email_schema']);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const quoted = (value) => '"' + value.replaceAll('"', '""') + '"';

/** Compara todos los valores existentes sin imprimir cuentas, sesiones ni documentos financieros. */
function fingerprint(db) {
  const schema = db
    .prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name')
    .all()
    .filter((entry) => !NEW_TABLES.has(entry.tbl_name));
  const tables = schema
    .filter((entry) => entry.type === 'table')
    .map((entry) => {
      const query = db.prepare('SELECT * FROM ' + quoted(entry.name));
      query.setReadBigInts(true);
      const rows = query
        .all()
        .map((row) =>
          hash(
            JSON.stringify(row, (_, value) =>
              typeof value === 'bigint' ? { sqliteInteger: value.toString() } : value,
            ),
          ),
        )
        .sort();
      return [entry.name, rows];
    });
  return hash(JSON.stringify([schema, tables, db.prepare('PRAGMA user_version').get()]));
}
function check(db) {
  if (
    db
      .prepare('PRAGMA integrity_check')
      .all()
      .some((row) => row.integrity_check !== 'ok') ||
    db.prepare('PRAGMA foreign_key_check').all().length
  ) {
    throw new Error('EMAIL_DATABASE_INTEGRITY');
  }
}
function readerCheck(filename, expected) {
  const reader = new DatabaseSync(filename, { readOnly: true });
  try {
    check(reader);
    if (fingerprint(reader) !== expected) throw new Error('EMAIL_EXISTING_DATA_CHANGED');
  } finally {
    reader.close();
  }
}

/**
 * Planifica en lectura. Aplicar exige --apply, escritores detenidos y directorio privado de respaldo.
 * Ensaya DDL y recuperación sobre instantáneas antes de confirmar la transacción en el destino.
 * La validación dentro de la transacción provoca ROLLBACK si cambia algún dato preexistente.
 */
function activate({ filename, apply = false }) {
  const target = fs.realpathSync(filename);
  const base = fs.realpathSync(ROOT);
  if (
    !['database', 'tmp'].some((folder) => target.startsWith(path.join(base, folder) + path.sep)) ||
    fs.statSync(target).nlink !== 1
  ) {
    throw new Error('EMAIL_DATABASE_PATH');
  }
  const db = new DatabaseSync(target, { readOnly: !apply });
  try {
    check(db);
    const migrations = planEmailCodes(db);
    if (!apply || migrations.every((entry) => entry.applied)) {
      return { migrations, snapshotCreated: false };
    }
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    const before = fingerprint(db);
    const directory = path.join(path.dirname(target), 'backups', 'email-activation');
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const prefix = path.join(directory, Date.now() + '-' + randomUUID());
    const snapshot = prefix + '-before.sqlite';
    const rehearsal = prefix + '-rehearsal.sqlite';
    const recovery = prefix + '-recovery.sqlite';
    createPrivateSnapshot(db, snapshot);
    readerCheck(snapshot, before);
    const source = new DatabaseSync(snapshot, { readOnly: true });
    try {
      createPrivateSnapshot(source, rehearsal);
      createPrivateSnapshot(source, recovery);
    } finally {
      source.close();
    }
    readerCheck(recovery, before);
    const validate = (connection) => {
      check(connection);
      if (fingerprint(connection) !== before) throw new Error('EMAIL_EXISTING_DATA_CHANGED');
    };
    const trial = new DatabaseSync(rehearsal);
    try {
      trial.exec('PRAGMA foreign_keys=ON');
      applyEmailCodes(trial, { validate });
    } finally {
      trial.close();
    }
    readerCheck(rehearsal, before);
    applyEmailCodes(db, { validate });
    return {
      migrations: planEmailCodes(db),
      snapshotCreated: true,
      snapshotFile: path.basename(snapshot),
      snapshotChecksum: hash(fs.readFileSync(snapshot)),
      recoveryValidated: true,
      rehearsalValidated: true,
      existingDataPreserved: true,
    };
  } finally {
    db.close();
  }
}
if (require.main === module) {
  try {
    const { values } = parseArgs({
      options: { db: { type: 'string' }, apply: { type: 'boolean' } },
    });
    console.log(JSON.stringify(activate({ filename: values.db, apply: values.apply })));
  } catch {
    console.error(
      'EMAIL_ACTIVATION_FAILED: se detuvo la intervención. Conserva la instantánea privada y revisa integridad, permisos y escritores abiertos.',
    );
    process.exitCode = 1;
  }
}
module.exports = { activate, fingerprint };
