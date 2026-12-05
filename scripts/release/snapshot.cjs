// Copias consistentes y recuperación hacia un archivo nuevo; nunca reemplaza datos existentes.
'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const { DatabaseSync } = require('node:sqlite');
const { createPrivateSnapshot, preparePrivateFile } = require('../private-files.cjs');
const { privateDatabase, unusedDatabase, integrity, ROOT } = require('./config.cjs');
const hash = (buffer) => createHash('sha256').update(buffer).digest('hex');

/** Valida huella e integridad en lectura. La huella detecta corrupción, no acredita autenticidad. */
function verify(filename, { root = ROOT } = {}) {
  const target = privateDatabase(filename, root);
  const manifest = JSON.parse(fs.readFileSync(target + '.manifest.json', 'utf8'));
  const data = fs.readFileSync(target);
  if (
    manifest.format !== 'MIBOLSILLO_SQLITE_SNAPSHOT' ||
    manifest.version !== 1 ||
    manifest.bytes !== data.length ||
    manifest.sha256 !== hash(data)
  ) {
    throw new Error('SNAPSHOT_CHECKSUM_FAILED');
  }
  const db = new DatabaseSync(target, { readOnly: true });
  try {
    integrity(db);
  } finally {
    db.close();
  }
  return { ok: true, sha256: manifest.sha256 };
}

/** Incluye el WAL confirmado mediante VACUUM INTO; no copia a ciegas el archivo abierto. */
function snapshot(filename, output, { root = ROOT } = {}) {
  const source = privateDatabase(filename, root);
  const target = privateDatabase(output, root);
  unusedDatabase(target);
  if (fs.existsSync(target) || fs.existsSync(target + '.manifest.json')) {
    throw new Error('SNAPSHOT_DESTINATION_EXISTS');
  }
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    integrity(db);
    createPrivateSnapshot(db, target);
  } finally {
    db.close();
  }
  const data = fs.readFileSync(target);
  const manifest = {
    format: 'MIBOLSILLO_SQLITE_SNAPSHOT',
    version: 1,
    bytes: data.length,
    sha256: hash(data),
  };
  if (!preparePrivateFile(target + '.manifest.json')) throw new Error('SNAPSHOT_MANIFEST_EXISTS');
  fs.writeFileSync(target + '.manifest.json', JSON.stringify(manifest) + '\n');
  return verify(target, { root });
}

/** Recupera solo a una ruta nueva. La sustitución de producción exige detener escritores y autorización. */
function restore(filename, output, { root = ROOT } = {}) {
  const verified = verify(filename, { root });
  const target = privateDatabase(output, root);
  unusedDatabase(target);
  // La apertura exclusiva impide sobrescribir si otro proceso crea el destino durante la comprobación.
  const data = fs.readFileSync(privateDatabase(filename, root));
  if (hash(data) !== verified.sha256) throw new Error('SNAPSHOT_CHANGED');
  const descriptor = fs.openSync(target, 'wx', 0o600);
  try {
    fs.writeFileSync(descriptor, data);
  } finally {
    fs.closeSync(descriptor);
  }
  const db = new DatabaseSync(target, { readOnly: true });
  try {
    integrity(db);
  } finally {
    db.close();
  }
  return { ok: true, restoredToNewFile: true, sha256: verified.sha256 };
}
if (require.main === module) {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { db: { type: 'string' }, backup: { type: 'string' }, out: { type: 'string' } },
    });
    let result;
    if (positionals.length !== 1) throw new Error('COMMAND_REQUIRED');
    if (positionals[0] === 'backup') result = snapshot(values.db, values.out);
    else if (positionals[0] === 'verify') result = verify(values.backup);
    else if (positionals[0] === 'restore') result = restore(values.backup, values.out);
    else throw new Error('COMMAND_INVALID');
    console.log(JSON.stringify(result));
  } catch {
    console.error(
      'SNAPSHOT_OPERATION_FAILED: revisa rutas privadas, permisos, huella y destinos nuevos.',
    );
    process.exitCode = 1;
  }
}
module.exports = { snapshot, verify, restore };
