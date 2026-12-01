'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const { app } = require(path.join(root, 'tests/helpers/browser-core.cjs'));
function fixture(n) {
  const suppliers = Array.from({ length: Math.max(1, Math.floor(n / 100)) }, (_, i) => ({
    id: 's' + i,
    nombre: 'Ficticio ' + i,
  }));
  const purchases = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    proveedorId: suppliers[i % suppliers.length].id,
    fecha: '2026-11-' + String((i % 28) + 1).padStart(2, '0'),
    total: '10.01',
    saldoPendiente: '1.01',
    estado: i % 7 ? 'ACTIVA' : 'ANULADA',
  }));
  return {
    suppliers,
    purchases,
    payables: purchases,
    products: [],
    expenses: [],
    sales: [],
    cash: { movimientosCaja: [] },
    report: {
      details: [],
      range: { from: '2026-11-01', to: '2026-11-30' },
      monthly: [],
      inventoryValue: '0.00',
      totals: { businessExpenses: '0.00', sales: '0.00' },
    },
  };
}
function measure() {
  const { context } = app();
  const rows = [];
  for (const n of [100, 1000, 10000, 50000, 100000]) {
    const model = fixture(n),
      samples = [];
    let hash;
    for (let i = 0; i < 3; i++) {
      const cpu = process.cpuUsage(),
        mem = process.memoryUsage().heapUsed,
        start = performance.now();
      const result = context.BusinessWorkspaceMetrics.build(model);
      samples.push({
        ms: performance.now() - start,
        cpu: process.cpuUsage(cpu),
        heapDelta: process.memoryUsage().heapUsed - mem,
      });
      const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
      if (hash && hash !== digest) throw Error('Resultado inestable');
      hash = digest;
    }
    rows.push({
      n,
      purchases: n,
      suppliers: model.suppliers.length,
      payables: n,
      jsonBytes: Buffer.byteLength(JSON.stringify(model)),
      samples,
      hash,
    });
  }
  return {
    environment: {
      node: process.version,
      sqlite: process.versions.sqlite,
      os: os.type(),
      release: os.release(),
      cpu: os.cpus()[0].model,
      logicalCPUs: os.cpus().length,
      totalMemory: os.totalmem(),
    },
    scope:
      'Indicadores derivados, no carga DOM ni escrituras; n compras + n pendientes + floor(n/100) proveedores; 3 repeticiones',
    rows,
  };
}
if (require.main === module) {
  const result = measure();
  const output = process.argv[2];
  if (output) fs.writeFileSync(output, JSON.stringify(result, null, 2));
  else console.log(JSON.stringify(result, null, 2));
}
module.exports = { fixture, measure };
