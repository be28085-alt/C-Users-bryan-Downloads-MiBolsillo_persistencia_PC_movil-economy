// Buzón ficticio en memoria y bases aisladas; nunca envía un correo real.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const { run } = require('../scripts/migrate-schema.cjs');
async function fixture() {
  const dbPath = path.join(fs.mkdtempSync(path.resolve('tmp/email-codes-')), 'synthetic.sqlite');
  let server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => server.close(resolve));
  const applied = run({ filename: dbPath, apply: true, emailCodes: true });
  assert.equal(applied.snapshotCreated, true);
  assert.equal(run({ filename: dbPath, apply: true, emailCodes: true }).snapshotCreated, false);
  let time = Date.now(),
    fail = false;
  const messages = [];
  const options = {
    enabled: true,
    secret: 'clave-ficticia-de-pruebas-no-utilizar-en-produccion',
    now: () => time,
    send: async (message) => {
      if (fail) throw Object.assign(new Error('Fallo ficticio'), { status: 503 });
      messages.push(message);
    },
  };
  server = createServer({ dbPath, email: options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    server,
    dbPath,
    messages,
    options,
    next: () => {
      time += 61000;
    },
    expire: () => {
      time += 600001;
    },
    fail: () => {
      fail = true;
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}
const credentials = {
  nombre: 'Persona ficticia',
  email: 'persona@gmail.test',
  password: 'Prueba-segura-2026',
};

test('registro exige correo probado; código de uso único y recuperación revoca sesiones sin cambiar finanzas', async () => {
  const f = await fixture(),
    accounts = f.server.sqlite.accounts;
  try {
    await assert.rejects(() => accounts.register(credentials), /Código/);
    await accounts.requestEmailCode(credentials.email, 'register');
    const code = f.messages.at(-1).code;
    assert.match(code, /^[0-9]{6}$/);
    assert.ok(
      !JSON.stringify(
        f.server.sqlite.store.db.prepare('SELECT * FROM auth_email_codes').all(),
      ).includes(code),
    );
    await assert.rejects(() => accounts.register({ ...credentials, code: 'incorrecto' }), /Código/);
    const session = await accounts.register({ ...credentials, code });
    await assert.rejects(() => accounts.register({ ...credentials, code }), /Código/);
    const cookie = session.cookie.split(';')[0];
    const before = accounts.scoped(session.user.id).get();
    await accounts.requestEmailCode(credentials.email, 'reset');
    const reset = f.messages.at(-1).code;
    await accounts.resetPassword({
      email: credentials.email,
      code: reset,
      newPassword: 'Nueva-segura-2026',
    });
    assert.equal(accounts.session({ headers: { cookie } }), null);
    assert.equal(accounts.scoped(session.user.id).get(), before);
    await assert.rejects(() => accounts.login(credentials), /incorrectos/);
    assert.equal(
      (await accounts.login({ email: credentials.email, password: 'Nueva-segura-2026' })).user.id,
      session.user.id,
    );
    await assert.rejects(
      () =>
        accounts.resetPassword({
          email: credentials.email,
          code: reset,
          newPassword: 'Otra-segura-2026',
        }),
      /Código/,
    );
  } finally {
    await f.stop();
  }
});

test('caducidad, cinco intentos persistentes, reenvío, propósito y fallo de entrega', async () => {
  const f = await fixture(),
    accounts = f.server.sqlite.accounts;
  try {
    await accounts.requestEmailCode(credentials.email, 'register');
    const first = f.messages.at(-1).code;
    await assert.rejects(() => accounts.requestEmailCode(credentials.email, 'register'), /minuto/);
    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => accounts.register({ ...credentials, code: 'xxxxxx' }), /Código/);
    }
    await assert.rejects(() => accounts.register({ ...credentials, code: first }), /Código/);
    f.next();
    await accounts.requestEmailCode(credentials.email, 'register');
    const second = f.messages.at(-1).code;
    await assert.rejects(
      () =>
        accounts.resetPassword({
          email: credentials.email,
          code: second,
          newPassword: 'Nueva-segura-2026',
        }),
      /Código/,
    );
    f.expire();
    await assert.rejects(() => accounts.register({ ...credentials, code: second }), /Código/);
    f.fail();
    await assert.rejects(() => accounts.requestEmailCode(credentials.email, 'register'), /Fallo/);
    assert.equal(
      f.server.sqlite.store.db.prepare('SELECT ready FROM auth_email_codes').get().ready,
      0,
    );
  } finally {
    await f.stop();
  }
});

test('HTTP no admite bypass ni enumera cuentas al solicitar recuperación', async () => {
  const f = await fixture();
  const origin = 'http://127.0.0.1:' + f.server.address().port;
  const post = (route, body, headers = {}) =>
    fetch(origin + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  try {
    assert.equal((await post('/api/auth/register', credentials)).status, 400);
    assert.equal(
      (
        await post(
          '/api/auth/email-code',
          { email: credentials.email, purpose: 'register' },
          { origin: 'https://evil.test' },
        )
      ).status,
      403,
    );
    const requested = await post('/api/auth/email-code', {
      email: credentials.email,
      purpose: 'register',
    });
    assert.equal(requested.status, 200);
    assert.equal(JSON.stringify(await requested.json()).includes(f.messages.at(-1).code), false);
    const registered = await post('/api/auth/register', {
      ...credentials,
      code: f.messages.at(-1).code,
    });
    assert.equal(registered.status, 201);
    const existing = await post('/api/auth/email-code', {
      email: credentials.email,
      purpose: 'reset',
    });
    const unknown = await post('/api/auth/email-code', {
      email: 'desconocido@example.test',
      purpose: 'reset',
    });
    assert.equal(existing.status, unknown.status);
    assert.deepEqual(await existing.json(), await unknown.json());
    assert.equal(f.messages.length, 3);
  } finally {
    await f.stop();
  }
});

test('el código y sus intentos sobreviven a reiniciar; dos confirmaciones no crean dos cuentas', async () => {
  const f = await fixture();
  await f.server.sqlite.accounts.requestEmailCode(credentials.email, 'register');
  const code = f.messages.at(-1).code;
  for (let i = 0; i < 4; i++) {
    await assert.rejects(
      () => f.server.sqlite.accounts.register({ ...credentials, code: 'xxxxxx' }),
      /Código/,
    );
  }
  await f.stop();
  const server = createServer({ dbPath: f.dbPath, email: f.options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    assert.equal(
      server.sqlite.store.db.prepare('SELECT attempts FROM auth_email_codes').get().attempts,
      4,
    );
    const results = await Promise.allSettled([
      server.sqlite.accounts.register({ ...credentials, code }),
      server.sqlite.accounts.register({ ...credentials, code }),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(server.sqlite.store.db.prepare('SELECT count(*) AS n FROM auth_users').get().n, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
