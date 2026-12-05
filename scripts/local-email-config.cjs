// Activación explícita local: las claves permanecen cifradas en disco y solo viven en RAM.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createEmailDelivery } = require('./email-delivery.cjs');
const ROOT = path.resolve(__dirname, '..');

function readSecret(filename) {
  try {
    const raw = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(__dirname, 'read-local-email-secret.ps1'),
        '-SecretFile',
        filename,
      ],
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 16384,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    // El error hijo puede contener stdout privado; nunca se propaga su objeto ni su causa.
    throw new Error(
      'LOCAL_EMAIL_SECRET_UNAVAILABLE: no se pudo abrir la configuración cifrada de este usuario Windows.',
    );
  }
}

/**
 * Carga solo una activación local para la base exacta autorizada. No crea esquemas ni envía correo.
 * Una configuración explícita por entorno prevalece; otros hosts y bases no heredan estas claves.
 */
function loadLocalEmail({
  root = ROOT,
  dbPath,
  host = '127.0.0.1',
  env = process.env,
  read = readSecret,
  delivery = createEmailDelivery,
} = {}) {
  if (
    env.MIBOLSILLO_EMAIL_VERIFICATION !== undefined ||
    !['127.0.0.1', 'localhost', '::1'].includes(host)
  ) {
    return {};
  }
  const marker = path.join(root, 'private', 'email-runtime.json');
  if (!fs.existsSync(marker)) return {};
  const configuration = JSON.parse(fs.readFileSync(marker, 'utf8'));
  if (
    configuration.version !== 1 ||
    configuration.schema !== '007-001-email-codes' ||
    configuration.enabled !== true
  ) {
    throw new Error('LOCAL_EMAIL_CONFIG_INVALID');
  }
  const target = path.resolve(root, configuration.database);
  const relative = path.relative(path.resolve(root, 'database'), target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('LOCAL_EMAIL_DATABASE_INVALID');
  }
  if (path.resolve(dbPath) !== target) return {};
  const canonicalRoot = fs.realpathSync(root) + path.sep;
  const secretFile = path.join(root, '.email-secrets.xml');
  for (const file of [marker, target, secretFile]) {
    if (!fs.realpathSync(file).startsWith(canonicalRoot) || fs.statSync(file).nlink !== 1) {
      throw new Error('LOCAL_EMAIL_PATH_INVALID');
    }
  }
  const secret = read(secretFile);
  if (!secret.password || typeof secret.codeSecret !== 'string' || secret.codeSecret.length < 32) {
    throw new Error('LOCAL_EMAIL_SECRET_INVALID');
  }
  return {
    enabled: true,
    secret: secret.codeSecret,
    send: delivery({ ...env, MIBOLSILLO_SMTP_PASSWORD: secret.password }),
  };
}
module.exports = { loadLocalEmail };
