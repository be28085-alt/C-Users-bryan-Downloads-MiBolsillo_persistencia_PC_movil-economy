'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { performance } = require('node:perf_hooks');
const { createServer } = require('../serve-sqlite.cjs');
const { randomUUID } = require('node:crypto');
const http = require('node:http');
function request(url, options = {}, agent) {
  return new Promise((resolve) => {
    const req = http.request(
      url,
      { method: options.method || 'GET', headers: options.headers, agent },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const body = Buffer.concat(chunks);
          resolve({
            status: res.statusCode,
            json: async () => JSON.parse(body.toString()),
            arrayBuffer: async () => body,
            headers: {
              get: (name) => {
                const v = res.headers[name.toLowerCase()];
                return Array.isArray(v) ? v[0] : v;
              },
            },
          });
        });
      },
    );
    req.on('error', () => resolve({ status: 0, arrayBuffer: async () => Buffer.alloc(0) }));
    if (options.body) req.write(options.body);
    req.end();
  });
}

const stats = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return {
    samples: s.length,
    meanMs: a.reduce((x, y) => x + y, 0) / a.length,
    medianMs: s[Math.floor(s.length * 0.5)],
    p95Ms: s[Math.min(s.length - 1, Math.floor(s.length * 0.95))],
    p99Ms: s[Math.min(s.length - 1, Math.floor(s.length * 0.99))],
  };
};
async function fixture() {
  const directory = fs.mkdtempSync(path.resolve('tmp/performance-phase7/load-'));
  const server = createServer({ dbPath: path.join(directory, 'synthetic.sqlite') });
  server.sqlite.backups.close();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 100 });
  await server.sqlite.accounts.register({
    nombre: 'Ficticia',
    email: 'load@example.test',
    password: 'Synthetic-only-2026',
  });
  const start = performance.now();
  const response = await request(
    base + '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'load@example.test', password: 'Synthetic-only-2026' }),
    },
    agent,
  );
  const identity = await response.json();
  if (response.status !== 200) throw Error('Login sintético falló');
  const headers = {
    Cookie: response.headers.get('set-cookie').split(';')[0],
    'X-MiBolsillo-Token': identity.csrfToken,
    'Content-Type': 'application/json',
  };
  return {
    server,
    base,
    headers,
    request: (url, opts) => request(url, opts, agent),
    loginMs: performance.now() - start,
    close: () =>
      new Promise((r) => {
        agent.destroy();
        server.close(r);
        server.closeAllConnections();
      }),
  };
}
async function run() {
  const stages = [];
  for (const vus of [1, 5, 10, 25, 50, 100]) {
    const f = await fixture();
    try {
      const statuses = {},
        times = [],
        cpu = process.cpuUsage(),
        mem = process.memoryUsage(),
        start = performance.now();
      for (let repeat = 0; repeat < 3; repeat++) {
        await Promise.all(
          Array.from({ length: vus }, async () => {
            const t = performance.now();
            const res = await f.request(f.base + '/api/storage', { headers: f.headers });
            await res.arrayBuffer();
            times.push(performance.now() - t);
            statuses[res.status] = (statuses[res.status] || 0) + 1;
          }),
        );
      }
      const duration = performance.now() - start;
      const writes = {};
      for (let repeat = 0; repeat < 3; repeat++) {
        const raw = f.server.sqlite.accounts.scoped(1).get(),
          candidate = JSON.parse(raw);
        candidate.revision = randomUUID();
        candidate.data.movimientos.push({
          id: randomUUID(),
          tipo: 'INGRESO',
          valor: 1.01,
          concepto: 'Sintético',
          fecha: '2026-11-30',
        });
        await Promise.all(
          Array.from({ length: vus }, async () => {
            const res = await f.request(f.base + '/api/storage', {
              method: 'POST',
              headers: f.headers,
              body: JSON.stringify({ expectedRaw: raw, raw: JSON.stringify(candidate) }),
            });
            await res.arrayBuffer();
            writes[res.status] = (writes[res.status] || 0) + 1;
          }),
        );
      }
      const persisted = JSON.parse(f.server.sqlite.accounts.scoped(1).get()).data.movimientos
        .length;
      if (persisted !== (writes[200] || 0)) throw Error('Escrituras no concilian');
      stages.push({
        vus,
        scope: 'workers sobre una misma cuenta, no usuarios distintos',
        loginMs: f.loginMs,
        read: stats(times),
        rps: times.length / (duration / 1000),
        statuses,
        writes,
        persisted,
        cpu: process.cpuUsage(cpu),
        memoryBefore: mem,
        memoryAfter: process.memoryUsage(),
        sqliteBusyObserved: null,
      });
    } finally {
      await f.close();
    }
  }
  return stages;
}
if (require.main === module) {
  run()
    .then((x) =>
      fs.writeFileSync(
        process.argv[2],
        JSON.stringify(
          {
            policy: 'seguridad predeterminada intacta; 409/429 clasificados, sin rebase',
            stages: x,
          },
          null,
          2,
        ),
      ),
    )
    .catch(() => {
      console.error('El ensayo aislado falló');
      process.exitCode = 1;
    });
}
module.exports = { stats, fixture, run };
