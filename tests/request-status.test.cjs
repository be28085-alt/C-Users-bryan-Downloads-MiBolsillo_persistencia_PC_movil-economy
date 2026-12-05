// El indicador no puede alterar respuestas, reintentar escrituras ni revelar cuerpos privados.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('esperas concurrentes y errores de observadores conservan cada resultado sin reintentos', async () => {
  const requests = [],
    notices = [],
    counts = [];
  const context = {
    URL,
    AbortSignal,
    console: { warn: (code) => notices.push(code) },
    window: {
      location: { origin: 'http://localhost' },
      fetch: () =>
        new Promise((resolve, reject) => {
          requests.push({ resolve, reject });
        }),
    },
  };
  vm.runInNewContext(fs.readFileSync('src/utils/apiClient.js', 'utf8'), context);
  const api = context.window.MiBolsilloApi;
  const unsubscribe = api.subscribe((pending) => counts.push(pending));
  api.subscribe(() => {
    throw new Error('DETALLE_PRIVADO_SINTETICO');
  });
  const first = api.fetch('/api/storage', { method: 'PATCH', body: 'dato ficticio' });
  const second = api.fetch('/api/auth/session');
  assert.deepEqual(counts, [0, 1, 2]);
  const confirmed = { ok: true, status: 200 };
  requests[0].resolve(confirmed);
  assert.equal(await first, confirmed);
  assert.equal(counts.at(-1), 1, 'otra solicitud aún pendiente mantiene la espera');
  requests[1].reject(new Error('conexión ficticia interrumpida'));
  await assert.rejects(second, /conexión ficticia/);
  assert.equal(counts.at(-1), 0);
  assert.equal(requests.length, 2, 'no reintenta ninguna operación');
  assert.ok(notices.every((code) => code === 'request-status-observer-failed'));
  unsubscribe();
  const countBefore = counts.length;
  const third = api.fetch('/api/auth/session');
  requests[2].resolve(confirmed);
  await third;
  assert.equal(counts.length, countBefore);
});
