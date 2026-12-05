// Migración explícita 007-001; nunca se importa desde recursos públicos ni desde el servidor.
'use strict';
const { createHash } = require('node:crypto');
const SQL = `CREATE TABLE auth_email_codes (
 email TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('register','reset')),
 challenge_id TEXT NOT NULL, code_hash TEXT NOT NULL, credential_hash TEXT,
 expires_at INTEGER NOT NULL, resend_after INTEGER NOT NULL, attempts INTEGER NOT NULL,
 ready INTEGER NOT NULL CHECK(ready IN (0,1)), PRIMARY KEY(email,purpose));
 CREATE TABLE auth_email_schema (version TEXT PRIMARY KEY, checksum TEXT NOT NULL);`;
const VERSION = '007-001-email-codes';
const CHECKSUM = createHash('sha256').update(SQL).digest('hex');
function planEmailCodes(db) {
  const exists = db.prepare("SELECT 1 FROM sqlite_schema WHERE name='auth_email_schema'").get();
  const record = exists
    ? db.prepare('SELECT * FROM auth_email_schema WHERE version=?').get(VERSION)
    : null;
  if (exists && (!record || record.checksum !== CHECKSUM)) {
    throw new Error('Esquema de códigos incompatible.');
  }
  return [{ id: VERSION, checksum: CHECKSUM, applied: Boolean(record) }];
}
function applyEmailCodes(db, { validate = () => {} } = {}) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!planEmailCodes(db)[0].applied) {
      db.exec(SQL);
      db.prepare('INSERT INTO auth_email_schema(version,checksum) VALUES(?,?)').run(
        VERSION,
        CHECKSUM,
      );
    }
    validate(db);
    db.exec('COMMIT');
    return planEmailCodes(db);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
module.exports = { planEmailCodes, applyEmailCodes };
