// El manifiesto acredita los bytes de la entrega, no la autenticidad de su autor.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const digest = (data) => createHash('sha256').update(data).digest('hex');

/** No acepta enlaces, rutas ocultas ni recorridos fuera de la raíz, antes de leer contenido. */
function regularFile(root, relative) {
  if (
    typeof relative !== 'string' ||
    !relative ||
    relative.includes('\\') ||
    relative.includes(':') ||
    relative.split('/').some((part) => !part || part.startsWith('.')) ||
    path.posix.isAbsolute(relative)
  ) {
    throw new Error('RELEASE_PATH_INVALID');
  }
  const base = fs.realpathSync(root);
  let target = base;
  const parts = relative.split('/');
  for (const [index, part] of parts.entries()) {
    target = path.join(target, part);
    const entry = fs.lstatSync(target);
    if (
      entry.isSymbolicLink() ||
      (index < parts.length - 1 ? !entry.isDirectory() : !entry.isFile() || entry.nlink !== 1)
    ) {
      throw new Error('RELEASE_LINK_OR_SPECIAL_FILE');
    }
  }
  return target;
}

function walk(root, prefix = '') {
  const files = [];
  for (const item of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
    // La instalación de dependencias ocurre después de verificar la entrega.
    if (!prefix && item.name === 'node_modules') continue;
    const relative = prefix + item.name;
    if (item.isDirectory() && !item.isSymbolicLink()) files.push(...walk(root, relative + '/'));
    else {
      regularFile(root, relative);
      files.push(relative);
    }
  }
  return files.sort();
}

function verifyRelease(root) {
  const manifest = JSON.parse(fs.readFileSync(regularFile(root, 'release-manifest.json'), 'utf8'));
  if (
    manifest.format !== 'MIBOLSILLO_SERVER_RELEASE' ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.files)
  ) {
    throw new Error('RELEASE_MANIFEST_INVALID');
  }
  const expected = manifest.files
    .map((file) => file.path)
    .concat('release-manifest.json')
    .sort();
  if (JSON.stringify(walk(root)) !== JSON.stringify(expected)) {
    throw new Error('RELEASE_FILE_SET_MISMATCH');
  }
  for (const file of manifest.files) {
    const data = fs.readFileSync(regularFile(root, file.path));
    if (data.length !== file.bytes || digest(data) !== file.sha256) {
      throw new Error('RELEASE_CONTENT_MISMATCH');
    }
  }
  const id = digest(JSON.stringify(manifest.files));
  if (id !== manifest.id) throw new Error('RELEASE_ID_MISMATCH');
  return { ok: true, id, files: manifest.files.length };
}
if (require.main === module) {
  try {
    console.log(JSON.stringify(verifyRelease(process.argv[2] || path.resolve(__dirname, '../..'))));
  } catch {
    console.error('RELEASE_VERIFICATION_FAILED');
    process.exitCode = 1;
  }
}
module.exports = { digest, regularFile, verifyRelease };
