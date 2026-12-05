// Entregas reales y bases ficticias aisladas; nunca abre la base de esta instalación.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { buildRelease } = require('../scripts/release/build.cjs');
const { verifyRelease, regularFile } = require('../scripts/release/manifest.cjs');
const { initialize } = require('../scripts/release/init.cjs');
const { checkProduction, privateDatabase } = require('../scripts/release/config.cjs');
const { snapshot, verify, restore } = require('../scripts/release/snapshot.cjs');
const ROOT = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(ROOT, 'tmp'), { recursive: true });
const temporary = () => fs.mkdtempSync(path.join(ROOT, 'tmp', 'release-test-'));
const release = buildRelease({ output: path.join(temporary(), 'output') });

function sourceFixture() {
  const source = path.join(temporary(), 'source');
  fs.cpSync(release.directory, source, { recursive: true });
  return source;
}
function databaseFixture() {
  const directory = temporary();
  const root = path.join(directory, 'application');
  fs.mkdirSync(root);
  return { root, filename: path.join(directory, 'synthetic.sqlite'), directory };
}
function environment(filename) {
  return {
    MIBOLSILLO_ENV: 'production',
    MIBOLSILLO_HOST: '127.0.0.1',
    PORT: '5500',
    MIBOLSILLO_PUBLIC_ORIGIN: 'https://finanzas.example.test',
    MIBOLSILLO_TRUSTED_PROXIES: '127.0.0.1',
    MIBOLSILLO_DB_PATH: filename,
    MIBOLSILLO_EMAIL_VERIFICATION: '1',
    MIBOLSILLO_SMTP_HOST: 'smtp.example.test',
    MIBOLSILLO_SMTP_PORT: '465',
    MIBOLSILLO_SMTP_USER: 'ficticio@example.test',
    MIBOLSILLO_SMTP_PASSWORD: 'credencial-ficticia-sin-uso-real',
    MIBOLSILLO_EMAIL_CODE_SECRET: 'secreto-ficticio-de-pruebas-con-mas-de-32-caracteres',
  };
}

test('entrega determinista incluye PC/móvil y dependencias; excluye datos, históricos y archivos no referenciados', () => {
  const source = sourceFixture();
  for (const file of [
    'private/secret.json',
    'database/private.sqlite',
    'legacy/secret.js',
    '.git/secret',
    '.env',
    'src/unreferenced-private.js',
  ]) {
    fs.mkdirSync(path.dirname(path.join(source, file)), { recursive: true });
    fs.writeFileSync(path.join(source, file), 'SYNTHETIC_PRIVATE_CANARY');
  }
  const built = buildRelease({ root: source });
  assert.equal(built.id, release.id);
  assert.equal(buildRelease({ root: source }).id, built.id);
  const manifest = JSON.parse(fs.readFileSync(path.join(built.directory, 'release-manifest.json')));
  assert.ok(manifest.files.length >= 120);
  for (const file of [
    'desktop.html',
    'mobile.html',
    'scripts/serve-sqlite.cjs',
    'scripts/backend/storage-controller.cjs',
    'src/domains/shared/decimalMoney.js',
  ]) {
    assert.ok(
      manifest.files.some((entry) => entry.path === file),
      file,
    );
  }
  for (const file of manifest.files) {
    assert.ok(
      !fs.readFileSync(path.join(built.directory, file.path)).includes('SYNTHETIC_PRIVATE_CANARY'),
    );
  }
  fs.appendFileSync(path.join(source, 'styles/loadingFeedback.css'), '\n/* Cambio sintético */\n');
  assert.notEqual(buildRelease({ root: source }).id, built.id);
});

test('manifiesto detecta modificación, omisión y archivo añadido; no sobrescribe una entrega alterada', () => {
  for (const kind of ['modify', 'missing', 'extra']) {
    const source = sourceFixture();
    const built = buildRelease({ root: source });
    if (kind === 'modify') {
      fs.appendFileSync(path.join(built.directory, 'desktop.html'), 'alterado');
    }
    if (kind === 'missing') fs.unlinkSync(path.join(built.directory, 'desktop.html'));
    if (kind === 'extra') {
      fs.writeFileSync(path.join(built.directory, '.env'), 'SYNTHETIC_PRIVATE_CANARY');
    }
    assert.throws(() => verifyRelease(built.directory));
    assert.throws(() => buildRelease({ root: source }));
  }
});

test('empaquetado rechaza referencias privadas y enlaces antes de leerlos', () => {
  const source = sourceFixture();
  fs.appendFileSync(path.join(source, 'desktop.html'), '<script src="../private.js"></script>');
  assert.throws(() => buildRelease({ root: source }), /DEPENDENCY_REFUSED/);
  const linked = sourceFixture();
  const original = path.join(linked, 'desktop.html');
  const outside = path.join(path.dirname(linked), 'outside.html');
  fs.renameSync(original, outside);
  fs.linkSync(outside, original);
  assert.throws(() => buildRelease({ root: linked }), /LINK_OR_SPECIAL_FILE/);
  const junction = sourceFixture();
  fs.renameSync(path.join(junction, 'styles'), path.join(path.dirname(junction), 'outside-styles'));
  fs.symlinkSync(
    path.join(path.dirname(junction), 'outside-styles'),
    path.join(junction, 'styles'),
    'junction',
  );
  assert.throws(() => buildRelease({ root: junction }), /LINK_OR_SPECIAL_FILE/);
  assert.throws(() => regularFile(source, '../private.json'), /PATH_INVALID/);
  const clean = sourceFixture();
  const outputLink = path.join(clean, 'output-link');
  fs.symlinkSync(temporary(), outputLink, 'junction');
  // Fuente limpia: la comprobación del destino también rechaza junctions.
  assert.throws(() => buildRelease({ root: clean, output: outputLink }), /OUTPUT_LINK_REFUSED/);
});

test('inicializador crea solo una base vacía nueva y el preflight no altera datos', () => {
  const f = databaseFixture();
  assert.deepEqual(initialize(f.filename, f), { ok: true, newEmptyDatabase: true });
  const before = fs.readFileSync(f.filename);
  const env = environment(f.filename);
  assert.deepEqual(checkProduction({ ...f, env }), { ok: true, codes: [] });
  assert.deepEqual(fs.readFileSync(f.filename), before);
  assert.throws(() => initialize(f.filename, f), /DESTINATION_EXISTS/);
  const empty = path.join(f.directory, 'existing-empty.sqlite');
  fs.writeFileSync(empty, '');
  assert.throws(() => initialize(empty, f), /DESTINATION_EXISTS/);
  assert.equal(fs.statSync(empty).size, 0);
  const orphan = path.join(f.directory, 'orphan.sqlite');
  fs.writeFileSync(orphan + '-wal', 'WAL sintético');
  assert.throws(() => initialize(orphan, f), /DESTINATION_EXISTS/);
  assert.ok(!fs.existsSync(orphan));
  assert.throws(
    () => privateDatabase(path.join(f.root, 'private.sqlite'), f.root),
    /OUTSIDE_RELEASE/,
  );
});

test('preflight rechaza entorno inseguro, marcadores, base ausente y esquema incompatible sin exponer valores', () => {
  const f = databaseFixture();
  initialize(f.filename, f);
  const valid = environment(f.filename);
  const failures = [
    ['MIBOLSILLO_ENV', 'local'],
    ['MIBOLSILLO_HOST', '0.0.0.0'],
    ['PORT', '0'],
    ['MIBOLSILLO_PUBLIC_ORIGIN', 'http://finanzas.example.test'],
    ['MIBOLSILLO_PUBLIC_ORIGIN', 'https://REEMPLAZAR.invalid'],
    ['MIBOLSILLO_TRUSTED_PROXIES', '*'],
    ['MIBOLSILLO_TRUSTED_PROXIES', ''],
    ['MIBOLSILLO_EMAIL_VERIFICATION', '0'],
    ['MIBOLSILLO_EMAIL_CODE_SECRET', 'corta'],
    ['MIBOLSILLO_SMTP_PASSWORD', 'REEMPLAZAR'],
    ['MIBOLSILLO_SMTP_PORT', '25'],
    ['MIBOLSILLO_DB_PATH', 'relative.sqlite'],
    ['MIBOLSILLO_DB_PATH', path.join(f.directory, 'missing.sqlite')],
  ];
  for (const [name, value] of failures) {
    const result = checkProduction({ ...f, env: { ...valid, [name]: value } });
    assert.equal(result.ok, false, name);
    assert.ok(result.codes.length);
    assert.ok(!JSON.stringify(result).includes(valid.MIBOLSILLO_SMTP_PASSWORD));
  }
  assert.ok(!fs.existsSync(path.join(f.directory, 'missing.sqlite')));
  const db = new DatabaseSync(f.filename);
  db.exec("UPDATE auth_email_schema SET checksum='incompatible'");
  db.close();
  assert.equal(checkProduction({ ...f, env: valid }).ok, false);
});

test('instantánea incluye WAL confirmado; recuperación exacta y rechazo de corrupción/sobrescritura', () => {
  const f = databaseFixture();
  const db = new DatabaseSync(f.filename);
  db.exec(
    'PRAGMA journal_mode=WAL; CREATE TABLE balances(personal_cents INTEGER, business_units INTEGER); INSERT INTO balances VALUES(100001,1234567)',
  );
  const out = path.join(f.directory, 'backup.sqlite');
  const checked = snapshot(f.filename, out, f);
  const recovered = path.join(f.directory, 'recovered.sqlite');
  assert.equal(restore(out, recovered, f).sha256, checked.sha256);
  assert.deepEqual(fs.readFileSync(recovered), fs.readFileSync(out));
  const restored = new DatabaseSync(recovered, { readOnly: true });
  assert.deepEqual(
    { ...restored.prepare('SELECT * FROM balances').get() },
    { personal_cents: 100001, business_units: 1234567 },
  );
  restored.close();
  const before = fs.readFileSync(out);
  assert.throws(() => snapshot(f.filename, out, f), /DESTINATION_EXISTS/);
  assert.throws(() => restore(out, recovered, f), /DESTINATION_EXISTS/);
  assert.deepEqual(fs.readFileSync(out), before);
  db.close();
  fs.appendFileSync(out, 'corrupto');
  assert.throws(() => verify(out, f), /CHECKSUM_FAILED/);
  assert.throws(
    () => restore(out, path.join(f.directory, 'not-created.sqlite'), f),
    /CHECKSUM_FAILED/,
  );
  assert.ok(!fs.existsSync(path.join(f.directory, 'not-created.sqlite')));
});

test('servidor empaquetado aplica guardas de producción y abre ambas entradas sin recursos privados', async (t) => {
  const filename = path.join(temporary(), 'synthetic.sqlite');
  const packedInit = require(path.join(release.directory, 'scripts/release/init.cjs'));
  packedInit.initialize(filename);
  const { createServer } = require(path.join(release.directory, 'scripts/serve-sqlite.cjs'));
  const messages = [];
  const server = createServer({
    root: release.directory,
    dbPath: filename,
    security: {
      mode: 'production',
      publicOrigin: 'https://finanzas.example.test',
      trustedProxies: ['127.0.0.1'],
    },
    email: {
      enabled: true,
      secret: environment(filename).MIBOLSILLO_EMAIL_CODE_SECRET,
      send: async (message) => {
        messages.push(message);
      },
    },
  });
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const headers = {
    Host: 'finanzas.example.test',
    'X-Forwarded-Proto': 'https',
    'X-Forwarded-For': '192.0.2.5',
  };
  const request = (route, trusted = true) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: server.address().port,
          path: route,
          headers: trusted ? headers : {},
        },
        (response) => {
          let body = '';
          response.setEncoding('utf8');
          response.on('data', (chunk) => {
            body += chunk;
          });
          response.on('end', () =>
            resolve({ status: response.statusCode, headers: response.headers, body }),
          );
          response.on('error', reject);
        },
      );
      req.on('error', reject);
      req.end();
    });
  assert.equal((await request('/api/auth/options', false)).status, 403);
  const options = await request('/api/auth/options');
  assert.equal(options.status, 200);
  assert.equal(JSON.parse(options.body).emailVerification, true);
  assert.equal((await request('/desktop.html')).status, 302);
  assert.equal((await request('/mobile.html')).status, 302);
  for (const entry of [
    'scripts/release/config.cjs',
    'pnpm-lock.yaml',
    'deploy/production.env.example',
    'release-manifest.json',
  ]) {
    assert.equal((await request('/' + entry)).status, 404);
  }
  const accounts = server.sqlite.accounts;
  const email = 'persona-ficticia@example.test';
  await accounts.requestEmailCode(email, 'register');
  const registered = await accounts.register({
    nombre: 'Persona ficticia',
    email,
    password: 'Prueba-segura-2026',
    code: messages[0].code,
  });
  assert.ok(registered);
  assert.match(registered.cookie, /; Secure;/);
  headers.Cookie = registered.cookie.split(';')[0];
  for (const entry of ['index.html', 'desktop.html', 'mobile.html']) {
    const response = await request('/' + entry);
    assert.equal(response.status, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.ok(response.headers['strict-transport-security']);
    assert.ok(response.body.includes('MiBolsilloSQLiteRequired=true'));
  }
  const { validateFinancialState } = require(
    path.join(release.directory, 'scripts/financial-validation.cjs'),
  );
  const raw = server.sqlite.store.db.prepare('SELECT raw FROM user_states').get().raw;
  assert.equal(validateFinancialState(JSON.parse(raw).data), true);
  assert.equal(
    server.sqlite.store.db.prepare('SELECT COUNT(*) AS count FROM user_states').get().count,
    1,
  );
  assert.deepEqual(verifyRelease(release.directory).id, release.id);
});

test('plantillas Linux conservan loopback, cabeceras de confianza, disco privado y ausencia de caché', () => {
  const nginx = fs.readFileSync(path.join(ROOT, 'deploy/nginx.conf.example'), 'utf8');
  assert.match(nginx, /proxy_pass http:\/\/127\.0\.0\.1:5500/);
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$remote_addr;/);
  assert.ok(!nginx.includes('$proxy_add_x_forwarded_for'));
  assert.match(nginx, /proxy_cache off;/);
  const service = fs.readFileSync(path.join(ROOT, 'deploy/mibolsillo.service'), 'utf8');
  assert.match(service, /User=mibolsillo/);
  assert.match(service, /UMask=0077/);
  assert.match(service, /ReadWritePaths=\/var\/lib\/mibolsillo/);
  assert.match(service, /scripts\/release\/start\.cjs/);
});
