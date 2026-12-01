'use strict';
const fs = require('node:fs'),
  { performance } = require('node:perf_hooks');
const { randomUUID } = require('node:crypto');
const { fixture, stats } = require('./load.cjs');
/** Usuarios distintos con sesiones reales preparadas por el repositorio en bases ficticias. */
async function run() {
  const stages = [];
  for (const vus of [1, 5, 10, 25, 50, 100]) {
    const f = await fixture();
    try {
      const users = [f.headers];
      for (let i = 1; i < vus; i++) {
        const session = await f.server.sqlite.accounts.register({
          nombre: 'Ficticia ' + i,
          email: 'multi' + i + '@example.test',
          password: 'Synthetic-only-2026',
        });
        users.push({
          Cookie: session.cookie.split(';')[0],
          'X-MiBolsillo-Token': session.csrfToken,
          'Content-Type': 'application/json',
        });
      }
      const committed = Array(vus).fill(0);
      const times = [],
        statuses = {},
        writes = {},
        start = performance.now();
      for (let round = 0; round < 3; round++) {
        await Promise.all(
          users.map(async (headers, index) => {
            const t = performance.now(),
              res = await f.request(f.base + '/api/storage', { headers });
            const envelope = await res.json();
            if (res.status !== 200) throw Error('Lectura fallida');
            const state = JSON.parse(envelope.raw);
            if (
              state.data.usuario.email !==
              (index ? 'multi' + index + '@example.test' : 'load@example.test')
            ) {
              throw Error('Aislamiento incorrecto');
            }
            times.push(performance.now() - t);
            statuses[res.status] = (statuses[res.status] || 0) + 1;
            state.revision = randomUUID();
            state.data.movimientos.push({
              id: randomUUID(),
              tipo: 'INGRESO',
              valor: 1.01,
              concepto: 'Ficticio',
              fecha: '2026-11-30',
            });
            const saved = await f.request(f.base + '/api/storage', {
              method: 'POST',
              headers,
              body: JSON.stringify({ expectedRaw: envelope.raw, raw: JSON.stringify(state) }),
            });
            await saved.arrayBuffer();
            writes[saved.status] = (writes[saved.status] || 0) + 1;
            if (saved.status === 200) committed[index]++;
          }),
        );
      }
      for (let i = 1; i <= vus; i++) {
        const state = JSON.parse(f.server.sqlite.accounts.scoped(i).get()).data;
        if (state.movimientos.length !== committed[i - 1]) {
          throw Error('Resultado SQLite no concilia con confirmaciones HTTP');
        }
      }
      stages.push({
        distinctUsers: vus,
        rounds: 3,
        read: stats(times),
        statuses,
        writes,
        elapsedMs: performance.now() - start,
        validatedAccounts: vus,
        confirmedWrites: committed.reduce((sum, count) => sum + count, 0),
      });
    } finally {
      await f.close();
    }
  }
  return {
    scope:
      'Sesiones preparadas por repositorio para fixture; no benchmark de admisión/login masivo. HTTP y cuotas normales intactos.',
    stages,
  };
}
if (require.main === module) {
  run()
    .then((result) => fs.writeFileSync(process.argv[2], JSON.stringify(result, null, 2)))
    .catch(() => {
      console.error('Falló la carga multiusuario aislada');
      process.exitCode = 1;
    });
}
module.exports = { run };
