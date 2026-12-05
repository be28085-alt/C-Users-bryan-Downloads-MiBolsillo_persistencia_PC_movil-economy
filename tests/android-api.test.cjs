// Orígenes sintéticos y SQLite temporal: no usa ninguna cuenta ni servicio real.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const { securityPolicy } = require('../scripts/security-policy.cjs');

test('cliente remoto restringe HTTPS/rutas y conserva señal, credenciales y cuerpo sin reintentar', async () => {
  const calls = [];
  const context = {
    URL,
    AbortSignal,
    window: {
      location: { origin: 'https://localhost' },
      MiBolsilloApiOrigin: 'https://api.example.test',
      fetch: (...args) => {
        calls.push(args);
        return Promise.resolve({ ok: true });
      },
    },
  };
  vm.runInNewContext(fs.readFileSync('src/utils/apiClient.js', 'utf8'), context);
  const api = context.window.MiBolsilloApi;
  const signal = AbortSignal.timeout(1000);
  await api.fetch('/api/storage', { method: 'PATCH', body: '{"operationId":"ficticio"}', signal });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'https://api.example.test/api/storage');
  assert.equal(calls[0][1].credentials, 'include');
  assert.equal(calls[0][1].signal, signal);
  assert.equal(calls[0][1].redirect, 'error');
  for (const route of ['https://evil.test/api/storage', '//evil.test', '/api/../../secret']) {
    assert.throws(() => api.url(route), /Ruta/);
  }
  context.window.MiBolsilloApiOrigin = 'http://api.example.test';
  assert.throws(
    () => vm.runInNewContext(fs.readFileSync('src/utils/apiClient.js', 'utf8'), context),
    /HTTPS/,
  );
});

test('Android remoto conserva autenticación, CORS exacto, CSRF y aislamiento', async () => {
  assert.throws(() => securityPolicy({ androidAccess: true }), /producción/);
  const directory = fs.mkdtempSync(path.resolve('tmp/android-api-'));
  const server = createServer({
    dbPath: path.join(directory, 'synthetic.sqlite'),
    security: { mode: 'production', publicOrigin: 'https://api.example.test', androidAccess: true },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const request = (route, options = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: server.address().port,
          path: route,
          method: options.method || 'GET',
          headers: {
            host: 'api.example.test',
            'x-forwarded-proto': 'https',
            origin: 'https://localhost',
            'sec-fetch-site': 'cross-site',
            ...options.headers,
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, data }));
        },
      );
      req.on('error', reject);
      req.end(options.body ? JSON.stringify(options.body) : undefined);
    });
  try {
    const preflight = await request('/api/storage', {
      method: 'OPTIONS',
      headers: {
        'access-control-request-method': 'PATCH',
        'access-control-request-headers': 'content-type,x-mibolsillo-token,x-mibolsillo-account',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], 'https://localhost');
    assert.equal(
      (await request('/api/storage', { headers: { origin: 'https://evil.test' } })).status,
      403,
    );
    assert.equal((await request('/api/storage')).status, 401);
    assert.equal((await request('/desktop.html')).status, 403);
    const account = await request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: {
        nombre: 'Cuenta ficticia',
        email: 'android@example.test',
        password: 'Prueba-Android-2026',
      },
    });
    assert.equal(account.status, 201);
    const cookie = account.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly; SameSite=None; Secure;/);
    const session = JSON.parse(account.data);
    const headers = { cookie: cookie.split(';')[0] };
    assert.equal((await request('/api/auth/session', { headers })).status, 200);
    assert.equal(
      (
        await request('/api/storage', {
          method: 'PATCH',
          headers: { ...headers, 'content-type': 'application/json' },
          body: {},
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request('/api/storage', {
          headers: { ...headers, 'x-mibolsillo-account': String(session.user.id + 1) },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request('/api/auth/logout', {
          method: 'POST',
          headers: { ...headers, 'x-mibolsillo-token': session.csrfToken },
        })
      ).status,
      200,
    );
    assert.equal((await request('/api/auth/session', { headers })).status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
