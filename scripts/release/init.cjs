// Solo crea una instalación vacía nueva. Nunca migra ni reemplaza una base existente.
'use strict';
const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { openStore } = require('../backend/sqlite-state-repository.cjs');
const { openAccounts } = require('../auth-store.cjs');
const { applyEmailCodes } = require('../persistence/email-code-schema.cjs');
const { privateDatabase, unusedDatabase, integrity, ROOT } = require('./config.cjs');
function initialize(filename, { root = ROOT } = {}) {
  const target = privateDatabase(filename, root);
  unusedDatabase(target);
  const descriptor = fs.openSync(target, 'wx', 0o600);
  fs.closeSync(descriptor);
  const store = openStore(target);
  try {
    openAccounts(store.db, target);
    applyEmailCodes(store.db);
    integrity(store.db);
    return { ok: true, newEmptyDatabase: true };
  } finally {
    store.close();
  }
}
if (require.main === module) {
  try {
    const { values } = parseArgs({ options: { db: { type: 'string' } } });
    console.log(JSON.stringify(initialize(values.db)));
  } catch {
    console.error(
      'DATABASE_INIT_REFUSED: usa una ruta privada nueva; se conserva cualquier archivo existente.',
    );
    process.exitCode = 1;
  }
}
module.exports = { initialize };
