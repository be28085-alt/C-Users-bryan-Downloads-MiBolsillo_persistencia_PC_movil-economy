// Entrega por dependencias explícitas: no lee Git, bases, credenciales, históricos ni respaldos.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { digest, regularFile, verifyRelease } = require('./manifest.cjs');
const ROOT = path.resolve(__dirname, '../..');
const ADMIN = [
  'package.json',
  'pnpm-lock.yaml',
  'scripts/release/start.cjs',
  'scripts/release/check.cjs',
  'scripts/release/init.cjs',
  'scripts/release/snapshot.cjs',
  'scripts/release/manifest.cjs',
  'scripts/read-local-email-secret.ps1',
  'deploy/production.env.example',
  'deploy/mibolsillo.service',
  'deploy/nginx.conf.example',
  'docs/DESPLIEGUE_PRODUCCION.md',
];
const PUBLIC =
  /^(?:(?:index|desktop|mobile)\.html|(?:src|styles)\/.+\.(?:js|css|svg|png|jpg|jpeg|webp|gif|woff2?|ttf|txt))$/;

function local(reference, parent) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(reference)) return null;
  const file = path.posix.normalize(
    path.posix.join(path.posix.dirname(parent), reference.split(/[?#]/)[0]),
  );
  if (!PUBLIC.test(file)) throw new Error('RELEASE_PUBLIC_DEPENDENCY_REFUSED');
  return file;
}

function prepareOutput(root, output) {
  const base = fs.realpathSync(root);
  const relative = path.relative(base, path.resolve(output));
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('RELEASE_OUTPUT_OUTSIDE_PROJECT');
  }
  let target = base;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    target = path.join(target, part);
    if (!fs.existsSync(target)) fs.mkdirSync(target);
    const entry = fs.lstatSync(target);
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      throw new Error('RELEASE_OUTPUT_LINK_REFUSED');
    }
  }
  return target;
}

/** Construye una carpeta nueva identificada por contenido; no limpia directorios ni sobrescribe entregas. */
function buildRelease({ root = ROOT, output = path.join(root, 'dist') } = {}) {
  const contents = new Map();
  function add(file, type) {
    if (contents.has(file)) return;
    if (type === 'public' && !PUBLIC.test(file)) throw new Error('RELEASE_PUBLIC_FILE_REFUSED');
    if (type === 'server' && !/^scripts\/[\w/-]+\.cjs$/.test(file)) {
      throw new Error('RELEASE_SERVER_FILE_REFUSED');
    }
    const data = fs.readFileSync(regularFile(root, file));
    contents.set(file, data);
    if (type === 'server') {
      for (const [, dependency] of data.toString().matchAll(/require\(['"]([^'"]+)['"]\)/g)) {
        if (dependency.startsWith('.')) {
          add(
            path.posix.normalize(path.posix.join(path.posix.dirname(file), dependency)),
            'server',
          );
        }
      }
      // El validador carga los dominios en una VM; son referencias de archivo, no require.
      if (file === 'scripts/financial-validation.cjs') {
        for (const [, dependency] of data.toString().matchAll(/['"](src\/[^'"]+\.js)['"]/g)) {
          add(dependency, 'public');
        }
      }
    }
    if (file.endsWith('.html')) {
      for (const [, reference] of data
        .toString()
        .matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
        const dependency = local(reference, file);
        if (dependency) add(dependency, 'public');
      }
    }
    if (file.endsWith('.css')) {
      for (const match of data
        .toString()
        .matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]/g)) {
        const dependency = local(match[1] || match[2], file);
        if (dependency) add(dependency, 'public');
      }
    }
  }
  for (const file of ADMIN) add(file, file.endsWith('.cjs') ? 'server' : 'admin');
  for (const file of [
    'index.html',
    'desktop.html',
    'mobile.html',
    'src/vendor/qrcode.LICENSE.txt',
  ]) {
    add(file, 'public');
  }
  const files = [...contents]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([file, data]) => ({ path: file, bytes: data.length, sha256: digest(data) }));
  const id = digest(JSON.stringify(files));
  const target = path.join(prepareOutput(root, output), 'server-release-' + id.slice(0, 12));
  if (fs.existsSync(target)) {
    if (fs.lstatSync(target).isSymbolicLink()) throw new Error('RELEASE_OUTPUT_LINK_REFUSED');
    if (verifyRelease(target).id !== id) throw new Error('RELEASE_DESTINATION_EXISTS');
    return { directory: target, ...verifyRelease(target) };
  }
  fs.mkdirSync(target);
  for (const [file, data] of contents) {
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, data, { flag: 'wx' });
  }
  fs.writeFileSync(
    path.join(target, 'release-manifest.json'),
    JSON.stringify({ format: 'MIBOLSILLO_SERVER_RELEASE', version: 1, id, files }, null, 2) + '\n',
    { flag: 'wx' },
  );
  return { directory: target, ...verifyRelease(target) };
}
if (require.main === module) {
  try {
    console.log(JSON.stringify(buildRelease()));
  } catch {
    console.error('RELEASE_BUILD_FAILED: revisa dependencias, enlaces y permisos.');
    process.exitCode = 1;
  }
}
module.exports = { buildRelease };
