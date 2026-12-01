'use strict';
// Métricas de laboratorio en un servidor efímero; nunca conecta al hosting o base real.
const fs = require('node:fs'),
  path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../serve-sqlite.cjs');
async function run() {
  const directory = fs.mkdtempSync(path.resolve('tmp/performance-phase7/browser-'));
  const server = createServer({ dbPath: path.join(directory, 'synthetic.sqlite') });
  server.sqlite.backups.close();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port,
    browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const mode of ['desktop', 'mobile']) {
      for (let repeat = 0; repeat < 3; repeat++) {
        const mobile = mode === 'mobile';
        const context = await browser.newContext({
          viewport: { width: mobile ? 390 : 1366, height: 950 },
        });
        await context.route('https://**/*', (route) => route.abort());
        if (process.argv.includes('--baseline')) {
          await context.route('**/src/domains/business/workspaceMetrics.js*', (route) =>
            route.fulfill({
              contentType: 'application/javascript',
              body: fs.readFileSync(
                path.resolve('tmp/performance-phase7/workspaceMetrics.js'),
                'utf8',
              ),
            }),
          );
        }
        const response = await context.request.post(base + '/api/auth/register', {
          data: {
            nombre: 'Ficticia',
            email: mode + repeat + '@example.test',
            password: 'Synthetic-only-2026',
          },
        });
        if (response.status() !== 201) throw Error('Registro de prueba falló');
        const page = await context.newPage(),
          session = await context.newCDPSession(page);
        await session.send('Performance.enable');
        if (mobile) {
          await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await session.send('Network.enable');
          await session.send('Network.emulateNetworkConditions', {
            offline: false,
            latency: 150,
            downloadThroughput: 200000,
            uploadThroughput: 100000,
          });
        }
        await page.addInitScript(() => {
          window.__lab = { lcp: null, cls: 0, longTasks: [] };
          for (const type of ['largest-contentful-paint', 'layout-shift', 'longtask']) {
            try {
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  if (type === 'largest-contentful-paint') window.__lab.lcp = entry.startTime;
                  if (type === 'layout-shift' && !entry.hadRecentInput) {
                    window.__lab.cls += entry.value;
                  }
                  if (type === 'longtask') window.__lab.longTasks.push(entry.duration);
                }
              }).observe({ type, buffered: true });
            } catch {
              /* Métrica no disponible en este motor. */
            }
          }
        });
        await page.goto(base + '/' + mode + '.html');
        await page.waitForFunction(() => window.Finanzas);
        await page.waitForTimeout(2000);
        const measured = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0],
            resources = performance.getEntriesByType('resource');
          return {
            ttfbMs: nav.responseStart - nav.requestStart,
            loadMs: nav.loadEventEnd - nav.startTime,
            fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
            lcpLabMs: window.__lab.lcp,
            clsLab: window.__lab.cls,
            longTaskBlockingProxyMs: window.__lab.longTasks.reduce(
              (sum, ms) => sum + Math.max(0, ms - 50),
              0,
            ),
            requests: resources.length + 1,
            transferBytes: resources.reduce((sum, r) => sum + r.transferSize, nav.transferSize),
            charts: typeof Chart === 'undefined' ? null : Object.keys(Chart.instances).length,
          };
        });
        const metrics = await session.send('Performance.getMetrics'),
          dom = await session.send('Memory.getDOMCounters');
        rows.push({
          mode,
          repeat,
          cpuThrottle: mobile ? 4 : 1,
          ...measured,
          cdp: metrics.metrics.filter((m) =>
            ['JSHeapUsedSize', 'ScriptDuration', 'TaskDuration'].includes(m.name),
          ),
          dom,
        });
        await context.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
  return {
    scope:
      'Laboratorio local, documento vacío; móvil CPU x4 y 1.6 Mbps/150 ms. LCP/CLS observados, proxy longtask no equivale a Lighthouse TBT; INP de campo no medido.',
    rows,
  };
}
if (require.main === module) {
  run()
    .then((result) => fs.writeFileSync(process.argv[2], JSON.stringify(result, null, 2)))
    .catch(() => {
      console.error('Fallo de medición aislada en navegador');
      process.exitCode = 1;
    });
}
module.exports = { run };
