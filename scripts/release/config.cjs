// Comprobación administrativa de producción: no imprime secretos ni abre el servidor.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { securityPolicy } = require('../security-policy.cjs');
const { planEmailCodes } = require('../persistence/email-code-schema.cjs');
const ROOT = path.resolve(__dirname, '../..');

function privateDatabase(filename, root = ROOT) {
  if (typeof filename !== 'string' || !path.isAbsolute(filename)) {
    throw new Error('DATABASE_ABSOLUTE_PATH_REQUIRED');
  }
  const target = fs.existsSync(filename)
    ? fs.realpathSync(filename)
    : path.join(fs.realpathSync(path.dirname(filename)), path.basename(filename));
  const application = fs.realpathSync(root);
  const relative = path.relative(application, target);
  if (
    !relative ||
    (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
  ) {
    throw new Error('DATABASE_MUST_BE_OUTSIDE_RELEASE');
  }
  if (fs.existsSync(filename)) {
    const entry = fs.lstatSync(filename);
    if (!entry.isFile() || entry.nlink !== 1) throw new Error('DATABASE_REGULAR_FILE_REQUIRED');
  }
  return target;
}
function integrity(db) {
  if (
    db
      .prepare('PRAGMA integrity_check')
      .all()
      .some((row) => row.integrity_check !== 'ok') ||
    db.prepare('PRAGMA foreign_key_check').all().length
  ) {
    throw new Error('DATABASE_INTEGRITY_FAILED');
  }
}
/** Rechaza también restos WAL/journal: un nombre sin archivo principal no implica un destino nuevo. */
function unusedDatabase(filename) {
  if (['', '-wal', '-shm', '-journal'].some((suffix) => fs.existsSync(filename + suffix))) {
    throw new Error('DATABASE_DESTINATION_EXISTS');
  }
}
/** Valida el límite de confianza HTTP sin abrir conexiones ni resolver DNS. */
function transportCodes(env) {
  const codes = [];
  if (env.MIBOLSILLO_ENV !== 'production') codes.push('PRODUCTION_MODE_REQUIRED');
  if (env.MIBOLSILLO_HOST !== '127.0.0.1') codes.push('LOOPBACK_REQUIRED');
  if (!/^\d+$/.test(env.PORT || '') || Number(env.PORT) < 1024 || Number(env.PORT) > 65535) {
    codes.push('PORT_INVALID');
  }
  if (!env.MIBOLSILLO_TRUSTED_PROXIES) codes.push('TRUSTED_PROXY_REQUIRED');
  try {
    securityPolicy(
      {
        mode: 'production',
        androidAccess: env.MIBOLSILLO_ANDROID_ACCESS === '1',
        publicOrigin: env.MIBOLSILLO_PUBLIC_ORIGIN,
        trustedProxies: (env.MIBOLSILLO_TRUSTED_PROXIES || '')
          .split(',')
          .map((value) => value.trim()),
      },
      env.MIBOLSILLO_HOST,
      true,
    );
    if (/REEMPLAZAR|CHANGE_ME/i.test(env.MIBOLSILLO_PUBLIC_ORIGIN || '')) {
      codes.push('PUBLIC_ORIGIN_PLACEHOLDER');
    }
  } catch {
    codes.push('HTTPS_PROXY_CONFIGURATION_INVALID');
  }
  return codes;
}
/** Comprueba configuración privada; solo --smtp verifica al proveedor sin enviar correo. */
function emailCodes(env) {
  const codes = [];
  if (env.MIBOLSILLO_EMAIL_VERIFICATION !== '1') codes.push('EMAIL_VERIFICATION_REQUIRED');
  for (const name of [
    'MIBOLSILLO_SMTP_HOST',
    'MIBOLSILLO_SMTP_USER',
    'MIBOLSILLO_SMTP_PASSWORD',
    'MIBOLSILLO_EMAIL_CODE_SECRET',
  ]) {
    if (!env[name] || /REEMPLAZAR|CHANGE_ME|[<>\r\n]/i.test(env[name])) {
      codes.push('EMAIL_CONFIGURATION_INCOMPLETE');
    }
  }
  if (![465, 587].includes(Number(env.MIBOLSILLO_SMTP_PORT))) codes.push('SMTP_PORT_INVALID');
  if ((env.MIBOLSILLO_EMAIL_CODE_SECRET || '').length < 32) {
    codes.push('EMAIL_CODE_SECRET_TOO_SHORT');
  }
  return codes;
}
/** Solo inspecciona una base existente. La inicialización y las migraciones son acciones separadas. */
function databaseCodes(filename, root) {
  const codes = [];
  try {
    const target = privateDatabase(filename, root);
    const db = new DatabaseSync(target, { readOnly: true });
    try {
      integrity(db);
      if (db.prepare('PRAGMA user_version').get().user_version !== 2) {
        codes.push('DATABASE_SCHEMA_NOT_INITIALIZED');
      }
      if (!planEmailCodes(db)[0].applied) codes.push('EMAIL_SCHEMA_NOT_INITIALIZED');
      for (const table of [
        'app_state',
        'auth_users',
        'auth_sessions',
        'user_states',
        'auth_email_codes',
      ]) {
        db.prepare('SELECT * FROM ' + table + ' LIMIT 0').all();
      }
    } finally {
      db.close();
    }
  } catch (error) {
    codes.push(
      ['DATABASE_ABSOLUTE_PATH_REQUIRED', 'DATABASE_MUST_BE_OUTSIDE_RELEASE'].includes(
        error.message,
      )
        ? error.message
        : 'DATABASE_NOT_READY',
    );
  }
  return codes;
}
/** Valida estructura y esquema en lectura; no acredita DNS, TLS público ni entrega SMTP. */
function checkProduction({ env = process.env, root = ROOT } = {}) {
  const codes = [
    ...transportCodes(env),
    ...emailCodes(env),
    ...databaseCodes(env.MIBOLSILLO_DB_PATH, root),
  ];
  const [major, minor, patch] = process.versions.node.split('.').map(Number);
  if (major !== 26 || minor < 13 || (minor === 13 && patch < 1)) {
    codes.push('NODE_26_13_1_OR_NEWER_26_REQUIRED');
  }
  return { ok: codes.length === 0, codes: [...new Set(codes)] };
}
module.exports = { checkProduction, privateDatabase, unusedDatabase, integrity, ROOT };
