'use strict';
// Ensayo acotado; no equivale a una prueba de horas ni a capacidad de producción.
const fs = require('node:fs'),
  path = require('node:path'),
  { performance } = require('node:perf_hooks');
const { fixture, stats } = require('./load.cjs');
const { emptyState } = require('../auth-store.cjs');
const { createPrivateSnapshot } = require('../private-files.cjs');
async function run() {
  const f = await fixture();
  try {
    const db = f.server.sqlite.store.db,
      registered = [];
    let count = 1;
    const seed = db.prepare('SELECT password_salt,password_hash FROM auth_users WHERE id=1').get();
    for (const target of [100, 1000, 5000, 10000]) {
      const begin = performance.now();
      db.exec('BEGIN IMMEDIATE');
      for (; count < target; count++) {
        const id = count + 1,
          email = 'synthetic-' + id + '@example.test';
        db.prepare(
          "INSERT INTO auth_users(id,nombre,email,password_algorithm,password_salt,password_hash,created_at) VALUES(?,'Ficticio',?,'argon2id',?,?,?)",
        ).run(id, email, seed.password_salt, seed.password_hash, Date.now());
        db.prepare('INSERT INTO user_states(user_id,raw) VALUES(?,?)').run(
          id,
          emptyState({ nombre: 'Ficticio', email }),
        );
      }
      db.exec('COMMIT');
      registered.push({
        registered: target,
        seedMs: performance.now() - begin,
        allocatedBytes:
          db.prepare('PRAGMA page_count').get().page_count *
          db.prepare('PRAGMA page_size').get().page_size,
      });
    }
    const start = performance.now(),
      cpu = process.cpuUsage(),
      samples = [],
      memory = [],
      statuses = {};
    while (performance.now() - start < 60000) {
      const t = performance.now(),
        response = await f.request(f.base + '/api/storage', { headers: f.headers });
      await response.arrayBuffer();
      samples.push(performance.now() - t);
      statuses[response.status] = (statuses[response.status] || 0) + 1;
      memory.push({ elapsed: performance.now() - start, ...process.memoryUsage() });
      await new Promise((r) => setTimeout(r, 250));
    }
    const snapshot = path.join(path.dirname(f.server.sqlite.dbPath), 'stability-snapshot.sqlite'),
      backupStart = performance.now();
    createPrivateSnapshot(db, snapshot);
    const backupMs = performance.now() - backupStart;
    return {
      scope:
        '10000 usuarios registrados sintéticos con hash reutilizado SOLO para poblar; no son usuarios activos ni logins medidos. Estabilidad corta: 60 s, una cuenta lectora.',
      registered,
      durationMs: performance.now() - start,
      response: stats(samples),
      statuses,
      memory,
      cpu: process.cpuUsage(cpu),
      backupMs,
      integrity: db.prepare('PRAGMA integrity_check').get().integrity_check,
    };
  } finally {
    await f.close();
  }
}
if (require.main === module) {
  run()
    .then((result) => fs.writeFileSync(process.argv[2], JSON.stringify(result, null, 2)))
    .catch(() => {
      console.error('Falló el ensayo aislado de estabilidad');
      process.exitCode = 1;
    });
}
module.exports = { run };
