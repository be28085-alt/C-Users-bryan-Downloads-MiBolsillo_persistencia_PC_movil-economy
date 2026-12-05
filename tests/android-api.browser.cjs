// Simula orígenes HTTPS de Capacitor/API en Chromium. NO es prueba Android ni Internet real.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/android-remote-browser-'));
let server, browser;
(async () => {
  server = createServer({
    dbPath: path.join(output, 'synthetic.sqlite'),
    security: { mode: 'production', publicOrigin: 'https://api.example.test', androidAccess: true },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({ headless: true });
  let lostResponsesRemaining = 0;
  let lost = false;
  const installRoutes = async (context) => {
    await context.route('https://api.example.test/**', async (route) => {
      const request = route.request();
      const response = await route.fetch({
        url:
          'http://127.0.0.1:' +
          server.address().port +
          new URL(request.url()).pathname +
          new URL(request.url()).search,
        headers: {
          ...(await request.allHeaders()),
          host: 'api.example.test',
          'x-forwarded-proto': 'https',
        },
      });
      if (lostResponsesRemaining > 0 && request.method() === 'PATCH') {
        lostResponsesRemaining--;
        lost = true;
        await route.abort('failed');
      } else await route.fulfill({ response });
    });
    await context.route('https://localhost/**', async (route) => {
      const url = new URL(route.request().url());
      const relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (relative === 'src/utils/apiEnvironment.js') {
        return route.fulfill({
          contentType: 'text/javascript',
          body: 'window.MiBolsilloApiOrigin="https://api.example.test";',
        });
      }
      const file = path.resolve('dist/android-web', relative);
      assert.ok(file.startsWith(path.resolve('dist/android-web') + path.sep));
      await route.fulfill({ path: file });
    });
  };
  let context = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await installRoutes(context);
  let page = await context.newPage();
  await page.goto('https://localhost/');
  await page.locator('#account-toggle').click();
  await page.locator('#account-name').fill('Cuenta Android ficticia');
  await page.locator('#account-email').fill('remota@example.test');
  await page.locator('#account-password').fill('Prueba-Remota-2026');
  await page.locator('#account-confirm').fill('Prueba-Remota-2026');
  await page.locator('#account-submit').click();
  const appFrame = async () => {
    await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    const frame = await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame();
    await frame.waitForFunction(() => window.Finanzas?.state && typeof pcApp !== 'undefined');
    await frame.evaluate(() => FinanzasStorage.ready());
    return frame;
  };
  let app = await appFrame();
  lostResponsesRemaining = 2;
  await app.evaluate(() => {
    Finanzas._personalOperationKey = 'formulario-android-ficticio';
  });
  const payload = {
    tipo: 'INGRESO',
    valor: '50000',
    concepto: 'Ingreso remoto ficticio',
    fecha: '2026-12-03',
  };
  const first = await app.evaluate((data) => Finanzas.agregarMovimiento(data), payload);
  assert.ok(lost, JSON.stringify(first));
  assert.ok(first.error);
  const retried = await app.evaluate((data) => Finanzas.agregarMovimiento(data), payload);
  assert.ok(!retried.error || /anterior se confirmó/.test(retried.error));
  assert.equal(await app.evaluate(() => Finanzas.state.movimientos.length), 1);
  assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 50000);
  // Reinicio de contexto con cookies persistentes: aproximación web, no cierre de Android.
  const storageState = await context.storageState();
  await context.close();
  context = await browser.newContext({ storageState });
  await installRoutes(context);
  page = await context.newPage();
  await page.goto('https://localhost/');
  app = await appFrame();
  assert.equal(await app.evaluate(() => Finanzas.state.movimientos.length), 1);
  assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 50000);
  const cookie = (await context.cookies('https://api.example.test')).find((c) => c.httpOnly);
  assert.ok(cookie?.secure);
  await page.screenshot({ path: path.join(output, 'remote-restored.png') });
  await app.evaluate(() => pcApp.switchView('perfil'));
  await app.locator('#account-logout').click();
  await page.locator('#account-submit').waitFor({ state: 'visible' });
  await page.locator('#account-email').fill('remota@example.test');
  await page.locator('#account-password').fill('Prueba-Remota-2026');
  await page.locator('#account-submit').click();
  app = await appFrame();
  assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 50000);
  // La web del mismo backend recupera la cuenta y el saldo del cliente empaquetado.
  page = await context.newPage();
  await page.goto('https://api.example.test/');
  app = await appFrame();
  assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 50000);
  assert.equal(await app.evaluate(() => Finanzas.state.movimientos.length), 1);
  await context.close();
  context = await browser.newContext();
  await installRoutes(context);
  page = await context.newPage();
  await page.goto('https://localhost/');
  await page.locator('#account-toggle').click();
  await page.locator('#account-name').fill('Otra cuenta ficticia');
  await page.locator('#account-email').fill('otra-remota@example.test');
  await page.locator('#account-password').fill('Prueba-Otra-2026');
  await page.locator('#account-confirm').fill('Prueba-Otra-2026');
  await page.locator('#account-submit').click();
  app = await appFrame();
  assert.equal(await app.evaluate(() => Finanzas.state.movimientos.length), 0);
  assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 0);
  await context.close();
  console.log(
    'PASS: orígenes separados, registro/login/logout, cookie restaurada, ingreso 50000 y respuesta perdida sin duplicación. Solo Chromium con API local simulada.',
  );
  console.log('Evidencia: ' + output);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
