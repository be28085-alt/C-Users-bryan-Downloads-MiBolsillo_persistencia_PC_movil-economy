'use strict';
// Migraciones administrativas explícitas: el servidor no importa este módulo.
const { createHash } = require('node:crypto');

const OBJECTS = [
  {
    name: 'storage_receipts_retention',
    sql: 'CREATE INDEX storage_receipts_retention ON storage_receipts(scope,created_at)',
  },
  ...['insert', 'update'].map((action) => ({
    name: 'user_states_envelope_' + action,
    sql: `CREATE TRIGGER user_states_envelope_${action}
      BEFORE ${action === 'insert' ? 'INSERT' : 'UPDATE OF raw'} ON user_states
      WHEN CASE WHEN json_valid(NEW.raw) THEN json_type(NEW.raw,'$.data') IS NOT 'object' ELSE 1 END
      BEGIN SELECT RAISE(ABORT,'invalid financial envelope'); END`,
  })),
];
const SQL = OBJECTS.map((object) => object.sql + ';').join('\n');
const normalizeSQL = (sql) => sql.trim().replace(/\s+/g, ' ');
const MIGRATION = Object.freeze({
  id: '006-001-document-integrity',
  description: 'Integridad del sobre por cuenta e índice de retención de recibos',
  checksum: createHash('sha256').update(SQL).digest('hex'),
});
const exists = (db, name) =>
  Boolean(db.prepare('SELECT 1 FROM sqlite_schema WHERE name=?').get(name));

/**
 * @param {import('node:sqlite').DatabaseSync} db Conexión administrativa, no HTTP.
 * @returns {object[]} Plan sin modificar esquema ni user_version histórico.
 * @throws {Error} Si el registro aplicado no coincide con esta migración inmutable.
 */
function planMigrations(db) {
  if (db.prepare('PRAGMA user_version').get().user_version > 2) {
    throw new Error('La base pertenece a una versión no compatible con esta herramienta.');
  }
  if (
    exists(db, 'persistence_migrations') &&
    db.prepare('SELECT 1 FROM persistence_migrations WHERE id<>? LIMIT 1').get(MIGRATION.id)
  ) {
    throw new Error('Hay migraciones desconocidas; revise la versión de la herramienta.');
  }
  const record = exists(db, 'persistence_migrations')
    ? db.prepare('SELECT checksum FROM persistence_migrations WHERE id=?').get(MIGRATION.id)
    : null;
  if (record && record.checksum !== MIGRATION.checksum) {
    throw new Error('La migración aplicada no coincide con su definición.');
  }
  if (record) {
    for (const object of OBJECTS) {
      const actual = db.prepare('SELECT sql FROM sqlite_schema WHERE name=?').get(object.name);
      if (!actual || normalizeSQL(actual.sql) !== normalizeSQL(object.sql)) {
        throw new Error('El esquema aplicado fue alterado; requiere revisión.');
      }
    }
  }
  return [{ ...MIGRATION, applied: Boolean(record) }];
}

/**
 * Aplica cambios aditivos sobre una copia aislada autorizada por el llamador.
 * No reescribe JSON, identidades, sesiones, numeraciones ni migraciones anteriores.
 * @param {import('node:sqlite').DatabaseSync} db Conexión a una copia de trabajo.
 * @returns {object[]} Plan actualizado; aplicar dos veces no duplica la migración.
 * @throws {Error} Si hay corrupción, documentos inválidos, esquema incompatible o fallo SQL.
 * Todo DDL y su registro confirman juntos. La copia de seguridad se hace antes.
 */
function applyMigrations(db) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  try {
    const initialPlan = planMigrations(db);
    if (initialPlan[0].applied) {
      db.exec('COMMIT');
      return initialPlan;
    }
    if (!exists(db, 'user_states') || !exists(db, 'storage_receipts')) {
      throw new Error('Prepare primero el esquema de cuentas compatible.');
    }
    if (
      db
        .prepare('PRAGMA quick_check')
        .all()
        .some((row) => row.quick_check !== 'ok') ||
      db.prepare('PRAGMA foreign_key_check').all().length
    ) {
      throw new Error('La copia no supera la integridad SQLite.');
    }
    for (const row of db.prepare('SELECT raw FROM user_states').iterate()) {
      let envelope;
      try {
        envelope = JSON.parse(row.raw);
      } catch {
        throw new Error('Hay documentos inválidos; no se reparan automáticamente.');
      }
      if (!envelope?.data || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) {
        throw new Error('Hay documentos inválidos; no se reparan automáticamente.');
      }
    }
    if (OBJECTS.some((object) => exists(db, object.name))) {
      throw new Error('Hay objetos de migración sin registro; requiere revisión.');
    }
    db.exec(`CREATE TABLE IF NOT EXISTS persistence_migrations (
      id TEXT PRIMARY KEY NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`);
    db.exec(SQL);
    db.prepare('INSERT INTO persistence_migrations(id,checksum,applied_at) VALUES(?,?,?)').run(
      MIGRATION.id,
      MIGRATION.checksum,
      new Date().toISOString(),
    );
    const completed = planMigrations(db);
    db.exec('COMMIT');
    return completed;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
module.exports = { MIGRATION, planMigrations, applyMigrations };
