// Cierre real del navegador, reinicio del servidor y SQLite exclusivo con cuentas ficticias.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
fs.mkdirSync(path.resolve('tmp'), { recursive: true });
const output = fs.mkdtempSync(path.resolve('tmp/navigation-memory-'));
const dbPath = path.join(output, 'synthetic.sqlite');
let browser, server, origin;
const launch = () =>
  chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
async function start(port = 0) {
  server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
}
async function stop() {
  if (!server) return;
  const current = server;
  server = null;
  await new Promise((resolve) => {
    current.close(resolve);
    current.closeAllConnections();
  });
}
async function context(options = {}) {
  const ctx = await browser.newContext(options);
  await ctx.route('https://**/*', (route) => route.abort());
  return ctx;
}
async function open(ctx, mode, query = '') {
  const page = await ctx.newPage();
  await page.setViewportSize({ width: mode === 'desktop' ? 1366 : 390, height: 950 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + (mode === 'mobile' ? '/mobile.html' : '/') + query);
  let app = page;
  if (mode !== 'mobile') {
    await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    app = await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame();
  }
  await app.waitForFunction(
    () => window.Finanzas && (typeof pcApp !== 'undefined' || window.mobileApp?.initialized),
  );
  return { page, app, errors };
}
async function go(app, view, options = {}) {
  const result = await app.evaluate(
    async ({ view, options }) => {
      const route = window.NavigationMemory.destination(
        view,
        options.modulo || (view.startsWith('negocio-') ? 'EMPRESARIAL' : 'PERSONAL'),
        options,
      );
      return typeof pcApp !== 'undefined'
        ? pcApp.switchView(view, options)
        : mobileApp.openNavigation(route);
    },
    { view, options },
  );
  return result;
}
async function visible(app, view) {
  await app.waitForFunction((target) => {
    const metadata = window.NavigationDomain.views[target];
    const id =
      typeof pcApp !== 'undefined' ? target : metadata.business ? 'negocio' : metadata.mobile;
    return document.getElementById('view-' + id)?.classList.contains('active');
  }, view);
}
const data = async (ctx) =>
  JSON.parse((await (await ctx.request.get(origin + '/api/storage')).json()).raw).data;
async function main() {
  await start();
  browser = await launch();
  for (const mode of ['desktop', 'compact', 'mobile']) {
    let ctx = await context();
    assert.equal(
      (
        await ctx.request.post(origin + '/api/auth/register', {
          data: {
            nombre: 'Navegación ficticia',
            email: mode + '@navigation.test',
            password: 'Prueba-navegacion-2026',
          },
        })
      ).status(),
      201,
    );
    let current = await open(ctx, mode);
    await current.app.evaluate(() =>
      Finanzas.agregarMovimiento({
        tipo: 'INGRESO',
        valor: 100.01,
        concepto: 'Dato ficticio',
        categoria: 'Otros',
        fecha: '2026-12-05',
      }),
    );
    assert.equal((await go(current.app, 'negocio-inventario')).ok, true);
    await visible(current.app, 'negocio-inventario');
    const stored = await data(ctx);
    assert.equal(stored.navegacion.vista, 'negocio-inventario');
    assert.equal(stored.moduloActivo, 'EMPRESARIAL');
    const cookies = await ctx.storageState();
    const port = server.address().port;
    await browser.close();
    browser = null;
    await stop();
    await start(port);
    browser = await launch();
    ctx = await context({ storageState: cookies });
    current = await open(ctx, mode);
    await visible(current.app, 'negocio-inventario');
    assert.deepEqual((await data(ctx)).movimientos, stored.movimientos);
    assert.equal(
      (await go(current.app, 'negocio-gestion', { pestana: 'production', detalle: 'costs' })).ok,
      true,
    );
    await current.app
      .locator(
        '[data-business-section="management"] [data-bm="recipe-tab"][data-tab="costs"][aria-pressed="true"]',
      )
      .waitFor();
    await current.page.reload();
    await current.page.close();
    current = await open(ctx, mode);
    await visible(current.app, 'negocio-gestion');
    await current.app
      .locator(
        '[data-business-section="management"] [data-bm="recipe-tab"][data-tab="costs"][aria-pressed="true"]',
      )
      .waitFor();

    const beforeFailure = await data(ctx);
    await ctx.route('**/api/storage', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: '{"error":"Fallo ficticio"}',
          })
        : route.continue(),
    );
    assert.ok((await go(current.app, 'negocio-ventas')).error);
    await visible(current.app, 'negocio-gestion');
    assert.deepEqual(await data(ctx), beforeFailure);
    await ctx.unroute('**/api/storage');
    assert.equal((await go(current.app, 'negocio-ventas')).ok, true);

    // COMMIT realizado con respuesta perdida: la misma opción permite recuperar la intención original.
    await ctx.route('**/api/storage', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      await route.fetch();
      await route.abort();
    });
    const ambiguous = await go(current.app, 'negocio-inventario');
    assert.ok(ambiguous.error);
    await visible(current.app, 'negocio-ventas');
    assert.ok((await go(current.app, 'negocio-caja')).error);
    await ctx.unroute('**/api/storage');
    assert.equal((await go(current.app, 'negocio-inventario')).ok, true);
    await visible(current.app, 'negocio-inventario');

    assert.equal((await go(current.app, 'metas')).ok, true);
    await visible(current.app, 'metas');
    const other = await open(ctx, mode === 'mobile' ? 'desktop' : 'mobile');
    await visible(other.app, 'metas');
    if (mode !== 'mobile') await other.app.locator('#subpane-metas.active').waitFor();
    assert.equal((await go(current.app, 'negocio-informes', { pestana: 'purchases' })).ok, true);
    await visible(current.app, 'negocio-informes');
    await visible(other.app, 'metas');
    assert.equal((await data(ctx)).navegacion.pestana, 'purchases');
    await other.page.close();
    await current.page.close();
    current = await open(ctx, mode);
    await visible(current.app, 'negocio-informes');
    assert.equal(
      await current.app.locator('[data-business-report]').getAttribute('data-report-section'),
      'purchases',
    );

    assert.equal((await go(current.app, 'perfil', { modulo: 'EMPRESARIAL' })).ok, true);
    await current.page.close();
    current = await open(ctx, mode);
    await visible(current.app, 'perfil');
    assert.equal(
      await current.app.evaluate(() =>
        typeof pcApp !== 'undefined' ? pcApp.currentModule : mobileApp.currentModule,
      ),
      'EMPRESARIAL',
    );
    await current.page.close();
    current = await open(ctx, mode, '?modulo=PERSONAL');
    await visible(current.app, 'inicio');
    await current.page.waitForURL((url) => !url.searchParams.has('modulo'));
    assert.ok(!current.page.url().includes('modulo='));
    await go(current.app, 'movimientos');
    await current.page.close();
    current = await open(ctx, mode);
    await visible(current.app, 'movimientos');
    assert.deepEqual((await data(ctx)).movimientos, stored.movimientos);
    assert.deepEqual(current.errors, []);
    await ctx.close();
    console.log(
      'PASS ' +
        mode +
        ': cierre del navegador y servidor, sección y subpestaña, fallos/reintento, cuenta y equivalencia PC/móvil',
    );
  }
  const fresh = await context();
  await fresh.request.post(origin + '/api/auth/register', {
    data: {
      nombre: 'Otra cuenta ficticia',
      email: 'otra@navigation.test',
      password: 'Prueba-navegacion-2026',
    },
  });
  const current = await open(fresh, 'desktop');
  await visible(current.app, 'inicio');
  assert.equal((await data(fresh)).navegacion, undefined);
  await fresh.close();
  console.log(
    'PASS: una cuenta nueva no hereda la ubicación de otra persona. Evidencia: ' + output,
  );
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
    await stop();
  });
