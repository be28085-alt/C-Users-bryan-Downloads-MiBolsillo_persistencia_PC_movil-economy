'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function fixture(retryAfter) {
  let now = Date.parse('2026-12-07T12:00:00Z');
  const calls = [];
  const raw = JSON.stringify({ version: 'FINANZAS_V2', revision: 'r1', data: { movimientos: [] } });
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  const ctx = vm.createContext({
    URL,
    AbortSignal,
    Date: Clock,
    location: { origin: 'http://localhost' },
    MiBolsilloSQLiteConfig: { token: 'ficticio', initialRaw: raw, initialRevision: 'r1' },
    fetch: async (url, options) => {
      calls.push({ url, options });
      return new Response('{}', { status: 429, headers: { 'Retry-After': retryAfter } });
    },
  });
  ctx.window = ctx;
  for (const file of [
    'src/utils/operationErrors.js',
    'src/utils/apiClient.js',
    'src/storage/sqliteBackend.js',
  ]) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  }
  return {
    ctx,
    calls,
    raw,
    advance: (ms) => {
      now += ms;
    },
  };
}
for (const header of ['2', 'Mon, 07 Dec 2026 12:00:02 GMT']) {
  test(`429 con Retry-After ${header}: conserva caché y espera sin repetir escrituras`, async () => {
    const f = fixture(header);
    const backend = f.ctx.MiBolsilloSQLiteBackend;
    const next = JSON.stringify({
      version: 'FINANZAS_V2',
      revision: 'r2',
      data: { movimientos: [{ id: 'nuevo', valor: 1 }] },
    });
    await assert.rejects(
      () => backend.setItem('state', next, f.raw),
      (e) => e.code === 'rate-limit' && e.retryAfter === 2 && !e.ambiguous,
    );
    assert.equal(backend.getItem(), f.raw);
    assert.equal(backend.getWriteStatus().uncertainOperation, null);
    await assert.rejects(() => backend.setItem('state', next, f.raw), /Espera 2 segundos/);
    assert.equal(f.calls.length, 1);
    f.advance(1000);
    await assert.rejects(() => backend.refresh(), /Espera 1 segundo/);
    assert.equal(f.calls.length, 1);
    f.advance(1001);
    assert.equal(f.calls.length, 1, 'No hay reenvío automático al finalizar la espera');
    await assert.rejects(
      () => backend.setItem('state', next, f.raw),
      (e) => e.code === 'rate-limit',
    );
    assert.equal(f.calls.length, 2, 'Solo el reintento explícito vuelve al transporte');
  });
}
test('Retry-After inválido o extremo usa una espera finita y acotada', () => {
  const f = fixture('inválido');
  for (const [value, expected] of [
    ['inválido', 60],
    ['999999999', 3600],
    ['-1', 60],
  ]) {
    const error = f.ctx.MiBolsilloApi.rateLimitError(
      new Response('{}', { status: 429, headers: { 'Retry-After': value } }),
    );
    assert.equal(error.retryAfter, expected);
  }
});
