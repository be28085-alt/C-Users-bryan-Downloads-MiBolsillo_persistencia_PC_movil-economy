// Comprueba operaciones y reintentos asincrónicos sobre el repositorio SQLite.
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  vm = require('node:vm'),
  path = require('node:path');
const { applyOperations, revisionOf } = require('../scripts/storage-patch.cjs');
const source = fs.readFileSync(path.join(__dirname, '../src/storage/sqliteBackend.js'), 'utf8');
function transport(handler) {
  const initial = JSON.stringify({
    version: 'FINANZAS_V2',
    revision: 'r1',
    data: {
      movimientos: Array.from({ length: 1000 }, (_, i) => ({
        id: String(i),
        valor: 10,
        concepto: 'Registro existente ' + i,
      })),
    },
  });
  const config = { token: 'test', user: { id: 1 }, initialRaw: initial, initialRevision: 'r1' };
  const context = vm.createContext({
    AbortSignal,
    fetch: handler,
    CustomEvent: class {},
    dispatchEvent() {},
    MiBolsilloSQLiteConfig: config,
  });
  context.window = context;
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '../src/utils/operationErrors.js'), 'utf8'),
    context,
  );
  vm.runInContext(source, context);
  return { backend: context.MiBolsilloSQLiteBackend, initial };
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

test('las lecturas fuera de orden nunca reemplazan la respuesta de una consulta más reciente', async () => {
  for (const order of ['old-first', 'new-first']) {
    const old = deferred(),
      latest = deferred();
    let calls = 0;
    const t = transport(() => ({
      ok: true,
      json: () => (++calls === 1 ? old.promise : latest.promise),
    }));
    const oldRaw = JSON.stringify({ ...JSON.parse(t.initial), revision: 'r2' });
    const latestRaw = JSON.stringify({ ...JSON.parse(t.initial), revision: 'r3' });
    const first = t.backend.refresh(),
      second = t.backend.refresh();
    // request espera primero fetch y después JSON; ambos cuerpos quedan pendientes.
    await Promise.resolve();
    await Promise.resolve();
    if (order === 'old-first') {
      old.resolve({ raw: oldRaw, revision: 'r2' });
      assert.equal(await first, t.initial);
      latest.resolve({ raw: latestRaw, revision: 'r3' });
    } else {
      latest.resolve({ raw: latestRaw, revision: 'r3' });
      await second;
      old.resolve({ raw: oldRaw, revision: 'r2' });
    }
    await Promise.all([first, second]);
    assert.equal(t.backend.getItem(), latestRaw);
  }
});

test('un GET anterior o durante el PATCH no puede reemplazar su confirmación', async () => {
  for (const moment of ['before', 'during']) {
    const read = deferred(),
      write = deferred();
    const t = transport((url, options) => ({
      ok: true,
      json: () => (options.method === 'GET' ? read.promise : write.promise),
    }));
    const next = JSON.parse(t.initial);
    next.revision = 'write-confirmed';
    let reading;
    if (moment === 'before') reading = t.backend.refresh();
    const saving = t.backend.setItem('state', JSON.stringify(next), t.initial);
    if (moment === 'during') reading = t.backend.refresh();
    write.resolve({ revision: next.revision });
    await saving;
    read.resolve({ raw: t.initial, revision: 'r1' });
    assert.equal(await reading, JSON.stringify(next));
    assert.equal(t.backend.getWriteStatus().confirmedOperation, next.revision);
  }
});

test('un fallo de lectura superado no borra el éxito actual; sesión y permisos siguen protegidos', async () => {
  for (const status of [500, 401, 403]) {
    const old = deferred();
    let calls = 0;
    const t = transport(() =>
      ++calls === 1 ? old.promise : { ok: true, json: async () => ({ unchanged: true }) },
    );
    const first = t.backend.refresh();
    await t.backend.refresh();
    old.resolve({ ok: false, status, json: async () => ({ error: 'rechazo ficticio' }) });
    if (status === 500) assert.equal(await first, t.initial);
    else {
      await assert.rejects(
        first,
        (error) => error.code === (status === 401 ? 'session' : 'authorization'),
      );
    }
    assert.equal(t.backend.getItem(), t.initial);
  }
});
test('SQLite async: envía solo cambios y mantiene caché anterior hasta confirmar el COMMIT', async () => {
  let release, request, serverRaw;
  const { backend, initial } = transport(async (url, options) => {
    request = JSON.parse(options.body);
    await new Promise((r) => (release = r));
    serverRaw = applyOperations(initial, request.operations);
    return { ok: true, json: async () => ({ revision: revisionOf(serverRaw) }) };
  });
  const next = JSON.parse(initial);
  next.revision = 'r2';
  next.data.movimientos.unshift({ id: 'new', valor: 0.01, concepto: 'Nuevo' });
  const promise = backend.setItem('state', JSON.stringify(next), initial);
  assert.equal(backend.getItem(), initial);
  assert.ok(JSON.stringify(request).length < initial.length / 10);
  assert.equal(request.operations.find((o) => o.op === 'splice').items.length, 1);
  release();
  await promise;
  assert.equal(backend.getItem(), JSON.stringify(next));
  assert.deepEqual(JSON.parse(serverRaw), next);
});
test('SQLite async: reintento ambiguo conserva operationId; 413 y conflicto no publican caché', async () => {
  let attempts = 0,
    committed;
  const { backend, initial } = transport(async (url, options) => {
    const body = JSON.parse(options.body);
    attempts++;
    if (attempts === 1) {
      committed = applyOperations(initial, body.operations);
      throw Error('Response lost');
    }
    assert.equal(body.operationId, 'r2');
    return { ok: true, json: async () => ({ revision: revisionOf(committed), duplicate: true }) };
  });
  const next = JSON.parse(initial);
  next.revision = 'r2';
  await backend.setItem('state', JSON.stringify(next), initial);
  assert.equal(attempts, 2);
  for (const status of [409, 413]) {
    const t = transport(async () => ({
      ok: false,
      status,
      json: async () => ({ error: 'Rechazado' }),
    }));
    const n = JSON.parse(t.initial);
    n.revision = 'blocked';
    await assert.rejects(t.backend.setItem('state', JSON.stringify(n), t.initial), /Rechazado/);
    assert.equal(t.backend.getItem(), t.initial);
  }
});

for (const [status, code] of [
  [401, 'session'],
  [403, 'authorization'],
  [400, 'validation'],
  [500, 'persistence'],
]) {
  test(
    'SQLite clasifica HTTP ' + status + ' sin publicar cambios ni revelar detalles técnicos',
    async () => {
      const t = transport(async () => ({
        ok: false,
        status,
        json: async () => ({ error: 'SQLITE_CONSTRAINT: private database path' }),
      }));
      const next = JSON.parse(t.initial);
      next.revision = 'rejected';
      await assert.rejects(
        t.backend.setItem('state', JSON.stringify(next), t.initial),
        (error) => error.code === code && !error.message.includes('SQLITE'),
      );
      assert.equal(t.backend.getItem(), t.initial);
      const html = transport(async () => ({
        ok: false,
        status,
        json: async () => {
          throw new SyntaxError('HTML response');
        },
      }));
      const htmlNext = JSON.parse(html.initial);
      htmlNext.revision = 'html-rejected';
      await assert.rejects(
        html.backend.setItem('state', JSON.stringify(htmlNext), html.initial),
        (error) => error.code === code,
      );
      assert.equal(html.backend.getItem(), html.initial);
    },
  );
}

for (const name of ['TypeError', 'TimeoutError']) {
  test(
    'SQLite conserva una escritura incierta tras ' +
      name +
      ' y recupera su misma operación al reintentar',
    async () => {
      let lost = true,
        serverRaw,
        attempts = 0;
      const ids = [];
      const t = transport(async (url, options) => {
        attempts++;
        const body = JSON.parse(options.body);
        ids.push(body.operationId);
        if (!serverRaw) serverRaw = applyOperations(t.initial, body.operations);
        if (lost) throw Object.assign(new Error('Lost'), { name });
        return {
          ok: true,
          json: async () => ({ revision: revisionOf(serverRaw), duplicate: true }),
        };
      });
      const next = JSON.parse(t.initial);
      next.revision = 'uncertain';
      next.data.movimientos.unshift({ id: 'only-once', valor: 3 });
      await assert.rejects(
        t.backend.setItem('state', JSON.stringify(next), t.initial),
        (error) => error.ambiguous === true,
      );
      assert.equal(attempts, 2);
      assert.equal(t.backend.getItem(), t.initial);
      await assert.rejects(t.backend.refresh(), (error) => error.code === 'pending');
      assert.equal(attempts, 2);
      lost = false;
      await t.backend.refresh({ recover: true });
      assert.equal(ids.length, 3);
      assert.equal(new Set(ids).size, 1);
      assert.equal(
        JSON.parse(serverRaw).data.movimientos.filter((m) => m.id === 'only-once').length,
        1,
      );
      assert.equal(t.backend.getItem(), JSON.stringify(next));
    },
  );
}
