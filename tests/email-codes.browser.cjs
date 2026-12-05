// Formularios PC/móvil y buzón ficticio: no envía correos ni usa datos reales.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const { run } = require('../scripts/migrate-schema.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/email-browser-'));
const dbPath = path.join(output, 'synthetic.sqlite');
let server, browser;
(async () => {
  server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  await new Promise((resolve) => server.close(resolve));
  run({ filename: dbPath, apply: true, emailCodes: true });
  const messages = [];
  let holdDelivery = null;
  server = createServer({
    dbPath,
    email: {
      enabled: true,
      secret: 'secreto-ficticio-de-buzon-no-usar-en-produccion',
      send: async (message) => {
        if (holdDelivery) await holdDelivery;
        messages.push(message);
      },
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  for (const width of [1366, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 950 } });
    await context.route('https://**/*', (route) => route.abort());
    context.setDefaultTimeout(12000);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const email = `persona-${width}@example.test`;
    await page.goto(origin);
    await page.locator('#account-submit').waitFor({ state: 'visible' });
    await page.locator('#account-toggle').click();
    assert.equal(await page.locator('#account-forgot').isVisible(), true);
    await page.locator('#account-forgot').click();
    await page.getByRole('heading', { name: 'Recuperar contraseña', exact: true }).waitFor();
    await page.locator('#account-toggle').click();
    await page.locator('#account-toggle').click();
    await page.locator('#account-name').fill('Persona ficticia');
    await page.locator('#account-email').fill(email);
    await page.locator('#account-password').fill('Primera-Prueba-2026');
    await page.locator('#account-confirm').fill('Primera-Prueba-2026');
    let releaseDelivery;
    holdDelivery = new Promise((resolve) => {
      releaseDelivery = resolve;
    });
    await page.locator('#account-submit').click();
    await page.locator('.app-loading-feedback:not([hidden])').waitFor();
    assert.equal(await page.locator('#account-submit').isDisabled(), true);
    await page.screenshot({ path: path.join(output, `enviando-${width}.png`) });
    releaseDelivery();
    holdDelivery = null;
    await page.locator('#account-code').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#account-email').getAttribute('readonly'), '');
    assert.equal(await page.locator('#account-resend').isDisabled(), true);
    assert.equal(
      server.sqlite.store.db
        .prepare('SELECT count(*) AS n FROM auth_users WHERE email=?')
        .get(email).n,
      0,
    );
    assert.equal((await context.request.get(origin + '/api/storage')).status(), 401);
    await page.locator('#account-code').fill('xxxxxx');
    // El patrón HTML rechaza entradas no numéricas sin enviar la contraseña.
    await page.locator('#account-code').fill(messages.at(-1).code);
    await page.screenshot({ path: path.join(output, `verify-${width}.png`) });
    await page.locator('#account-submit').click();
    await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    let app = await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame();
    await app.waitForFunction(() => window.Finanzas?.state && typeof pcApp !== 'undefined');
    const saved = await app.evaluate(() =>
      Finanzas.agregarMovimiento({
        tipo: 'INGRESO',
        concepto: 'Ingreso protegido',
        valor: '50000',
        fecha: '2026-12-03',
      }),
    );
    assert.ok(!saved.error);
    await app.evaluate(() => pcApp.switchView('perfil'));
    await app.locator('#account-logout').click();
    await page.locator('#account-submit').waitFor({ state: 'visible' });
    await page.locator('#account-forgot').click();
    await page.locator('#account-email').fill(email);
    await page.locator('#account-submit').click();
    await page.locator('#account-code').waitFor({ state: 'visible' });
    await page.locator('#account-code').fill(messages.at(-1).code);
    await page.locator('#account-password').fill('Segunda-Prueba-2026');
    await page.locator('#account-confirm').fill('Segunda-Prueba-2026');
    await page.locator('#account-show').check();
    assert.equal(await page.locator('#account-password').getAttribute('type'), 'text');
    await page.locator('#account-show').uncheck();
    const resetCode = messages.at(-1).code;
    await page.locator('#account-code').fill(resetCode === '000000' ? '111111' : '000000');
    await page.locator('#account-submit').click();
    await page.locator('#account-error:not([hidden])').waitFor();
    assert.equal(await page.locator('#account-password').inputValue(), 'Segunda-Prueba-2026');
    await page.locator('#account-code').fill(resetCode);
    await page.screenshot({ path: path.join(output, `reset-${width}.png`) });
    await page.locator('#account-submit').click();
    await page
      .getByText('Contraseña actualizada. Inicia sesión con tu nueva contraseña.', { exact: true })
      .waitFor();
    assert.equal(
      (
        await context.request.post(origin + '/api/auth/login', {
          data: { email, password: 'Primera-Prueba-2026' },
        })
      ).status(),
      401,
    );
    await page.locator('#account-email').fill(email);
    await page.locator('#account-password').fill('Segunda-Prueba-2026');
    await page.locator('#account-submit').click();
    await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    app = await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame();
    await app.waitForFunction(() => window.Finanzas?.state && typeof pcApp !== 'undefined');
    assert.equal(await app.evaluate(() => Finanzas.calcSaldoTotal()), 50000);
    await page.reload();
    await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `PASS ${width}px: registro verificado, recuperación, nueva credencial y saldo conservado.`,
    );
  }
  console.log('Evidencia: ' + output);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  });
