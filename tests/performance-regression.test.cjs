'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { receipts, initializeReceipts } = require('../scripts/storage-receipts.cjs');
const { app } = require('./helpers/browser-core.cjs');
const { fixture } = require('../scripts/performance/measure.cjs');
const { createPublicCompression } = require('../scripts/backend/public-compression.cjs');
const { gunzipSync } = require('node:zlib');

test('gzip público respeta negociación, invalida por contenido y mantiene memoria acotada', () => {
  const encoder = createPublicCompression(),
    body = Buffer.from('public-style '.repeat(300));
  assert.equal(encoder.encode(body, 'gzip;q=0').gzip, false);
  assert.equal(encoder.encode(body, 'br').gzip, false);
  const first = encoder.encode(body, 'gzip');
  assert.deepEqual(gunzipSync(first.body), body);
  assert.deepEqual(
    gunzipSync(encoder.encode(Buffer.from('other-style '.repeat(300)), 'gzip').body),
    Buffer.from('other-style '.repeat(300)),
  );
  for (let i = 0; i < 200; i++) encoder.encode(Buffer.from(String(i) + 'x'.repeat(3000)), 'gzip');
  assert.ok(encoder.stats().entries <= 128);
  assert.ok(encoder.stats().bytes <= 2 * 1024 * 1024);
  encoder.clear();
  assert.equal(encoder.stats().entries, 0);
});

test('servidor comprime solo JS/CSS públicos; HTML y bootstrap autenticados siguen privados', async (t) => {
  const fs = require('node:fs'),
    path = require('node:path'),
    http = require('node:http');
  const { createServer } = require('../scripts/serve-sqlite.cjs');
  const folder = fs.mkdtempSync(path.resolve('tmp/performance-private-'));
  const server = createServer({ dbPath: path.join(folder, 'synthetic.sqlite') });
  server.sqlite.backups.close();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const session = await server.sqlite.accounts.register({
    nombre: 'Ficticia',
    email: 'gzip@example.test',
    password: 'Synthetic-only-2026',
  });
  const request = (resource) =>
    new Promise((resolve, reject) => {
      http
        .get(
          {
            hostname: '127.0.0.1',
            port: server.address().port,
            path: resource,
            headers: { 'Accept-Encoding': 'gzip', Cookie: session.cookie.split(';')[0] },
          },
          (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () =>
              resolve({
                status: res.statusCode,
                headers: res.headers,
                body: Buffer.concat(chunks),
              }),
            );
          },
        )
        .on('error', reject);
    });
  const script = await request('/src/utils/desktop.js');
  assert.equal(script.headers['content-encoding'], 'gzip');
  assert.deepEqual(gunzipSync(script.body), fs.readFileSync('src/utils/desktop.js'));
  for (const resource of ['/desktop.html', '/api/sqlite-bootstrap.js', '/api/storage']) {
    const res = await request(resource);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], undefined);
    assert.equal(res.headers['cache-control'], 'no-store');
  }
});
test('sentencias reutilizadas mantienen scopes distintos y no reutilizan resultados', () => {
  const db = new DatabaseSync(':memory:');
  try {
    initializeReceipts(db);
    const original = db.prepare.bind(db);
    let count = 0;
    db.prepare = (...args) => {
      count++;
      return original(...args);
    };
    db.exec('BEGIN');
    receipts(db, 'user:1').remember({ operationId: 'same', requestHash: 'first' });
    receipts(db, 'user:2').remember({ operationId: 'same', requestHash: 'second' });
    db.exec('COMMIT');
    for (let i = 0; i < 1000; i++) {
      assert.equal(receipts(db, 'user:1').get('same').request_hash, 'first');
      assert.equal(receipts(db, 'user:2').get('same').request_hash, 'second');
    }
    assert.equal(count, 3);
    db.exec("UPDATE storage_receipts SET request_hash='changed' WHERE scope='user:1'");
    assert.equal(receipts(db, 'user:1').get('same').request_hash, 'changed');
  } finally {
    db.close();
  }
});
for (const entry of ['desktop.html', 'mobile.html']) {
  test(entry + ': indicadores agrupan sin cambiar períodos, decimales ni el modelo', () => {
    const { context } = app(entry),
      model = fixture(1000);
    model.suppliers.push({ id: 'empty' });
    model.purchases.push({ proveedorId: 'excluded', total: 'invalid', fecha: '2026-11-01' });
    model.payables = [...model.payables, { proveedorId: 'excluded', saldoPendiente: 'invalid' }];
    const before = JSON.stringify(model),
      result = context.BusinessWorkspaceMetrics.build(model),
      D = context.BusinessReportsDomain;
    for (const supplier of result.suppliers) {
      const rows = model.purchases.filter(
        (r) =>
          r.proveedorId === supplier.id &&
          r.estado !== 'ANULADA' &&
          context.FinanzasDates.esFechaISOValida(r.fecha) &&
          r.fecha >= model.report.range.from &&
          r.fecha <= model.report.range.to,
      );
      assert.equal(
        supplier.purchaseTotal,
        D.decimal(rows.reduce((s, r) => s + D.cents(r.total), 0n)),
      );
      assert.equal(
        supplier.lastPurchase,
        rows
          .map((r) => r.fecha)
          .sort()
          .at(-1) || '',
      );
    }
    assert.equal(JSON.stringify(model), before);
    model.purchases[1].total = '20.99';
    const next = context.BusinessWorkspaceMetrics.build(model);
    assert.notDeepEqual(next.suppliers, result.suppliers);
  });
}
