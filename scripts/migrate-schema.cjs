'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const { createPrivateSnapshot } = require('./private-files.cjs');
const { planMigrations, applyMigrations } = require('./persistence/schema-migrations.cjs');

/**
 * Reserva la ejecución de esta fase a bases aisladas bajo tmp del proyecto.
 * @param {string} filename Archivo existente, nunca una ruta real predeterminada.
 * @returns {string} Ruta canónica comprobada, sin enlaces hacia datos reales.
 * @throws {Error} Si la ruta sale del entorno aislado o comparte inode por hardlink.
 */
function isolatedDatabase(filename) {
  const root = fs.realpathSync(path.resolve(__dirname, '../tmp'));
  const target = fs.realpathSync(filename);
  const relative = path.relative(root, target);
  if (
    !relative ||
    relative === '..' ||
    relative.startsWith('..' + path.sep) ||
    path.isAbsolute(relative) ||
    !fs.statSync(target).isFile() ||
    fs.statSync(target).nlink > 1
  ) {
    throw new Error('La aplicación de migraciones de esta fase solo admite copias aisladas.');
  }
  return target;
}

/** Plan por defecto; una ejecución explícita conserva snapshot verificado antes de DDL. */
function run({ filename, apply = false, emailCodes = false }) {
  const { planEmailCodes, applyEmailCodes } = require('./persistence/email-code-schema.cjs');
  const plan = emailCodes ? planEmailCodes : planMigrations;
  const applyPlan = emailCodes ? applyEmailCodes : applyMigrations;
  if (!filename || !fs.statSync(filename).isFile()) throw new Error('Indica una copia existente.');
  const target = apply ? isolatedDatabase(filename) : path.resolve(filename);
  const db = new DatabaseSync(target, { readOnly: !apply });
  try {
    if (!apply) return { mode: 'plan', migrations: plan(db) };
    if (plan(db).every((migration) => migration.applied)) {
      return { mode: 'apply-isolated', migrations: plan(db), snapshotCreated: false };
    }
    const snapshot = path.join(path.dirname(target), 'schema-before-' + randomUUID() + '.sqlite');
    createPrivateSnapshot(db, snapshot);
    const reader = new DatabaseSync(snapshot, { readOnly: true });
    try {
      if (
        reader
          .prepare('PRAGMA integrity_check')
          .all()
          .some((row) => row.integrity_check !== 'ok')
      ) {
        throw new Error('La copia previa no supera la integridad.');
      }
    } finally {
      reader.close();
    }
    const checksum = createHash('sha256').update(fs.readFileSync(snapshot)).digest('hex');
    return {
      mode: 'apply-isolated',
      migrations: applyPlan(db),
      snapshotCreated: true,
      snapshotFile: path.basename(snapshot),
      snapshotChecksum: checksum,
    };
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    const { values } = parseArgs({
      options: {
        db: { type: 'string' },
        apply: { type: 'boolean' },
        'email-codes': { type: 'boolean' },
      },
    });
    console.log(
      JSON.stringify(
        run({ filename: values.db, apply: values.apply, emailCodes: values['email-codes'] }),
        null,
        2,
      ),
    );
  } catch {
    console.error(
      'No se aplicó la migración. Usa --db <copia-existente> para planificar; --apply solo admite bases aisladas bajo tmp/. Conserva la copia previa para recuperación.',
    );
    process.exitCode = 1;
  }
}
module.exports = { isolatedDatabase, run };
