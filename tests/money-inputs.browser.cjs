// Escritura real, edición y confirmación SQLite de importes en PC y móvil.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/money-inputs-browser-'));
let server, browser;

async function paste(input, text) {
  await input.evaluate((element, text) => {
    element.select();
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, text);
}
async function run(page, context, origin, mobile) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  const registered = await context.request.post(origin + '/api/auth/register', {
    data: {
      nombre: 'Prueba de importes',
      email: `${mobile ? 'mobile' : 'pc'}@money.example.test`,
      password: 'Prueba-importes-2026',
    },
  });
  assert.equal(registered.status(), 201);
  const read = async () =>
    JSON.parse((await (await context.request.get(origin + '/api/storage')).json()).raw).data;
  await page.goto(origin + '/' + (mobile ? 'mobile.html' : 'desktop.html'));
  await page.waitForFunction(() => window.Finanzas && window.FinanzasMoneyInputs);
  await page.evaluate(() => FinanzasStorage.ready());
  await page.addStyleTag({
    content:
      '*{animation:none!important;transition:none!important}.toast-container,.pc-toast-container{display:none!important}',
  });
  assert.equal(await page.locator('input[type=number]').count(), 0);
  await page.evaluate(
    (m) => (m ? mobileApp.openModalRegistrar() : pcApp.switchView('registrar')),
    mobile,
  );
  const amount = page.locator(mobile ? '#mobInputMonto' : '#regInputMonto');
  await amount.fill('');
  for (const [digit, expected] of [
    ['5', '5'],
    ['0', '50'],
    ['0', '500'],
    ['0', '5.000'],
  ]) {
    await amount.pressSequentially(digit);
    assert.equal(await amount.inputValue(), expected);
  }
  await amount.press(',');
  await amount.pressSequentially('25');
  assert.equal(await amount.inputValue(), '5.000,25');
  await amount.evaluate((input) => input.setSelectionRange(2, 2));
  await amount.press('9');
  assert.equal(await amount.inputValue(), '59.000,25');
  await amount.press('Backspace');
  assert.equal(await amount.inputValue(), '5.000,25');
  await paste(amount, '1.234,56');
  assert.equal(await amount.inputValue(), '1.234,56');
  await paste(amount, '1,234');
  assert.equal(
    await amount.inputValue(),
    '1.234,56',
    'el pegado con precisión excesiva no descarta cifras',
  );
  await amount.fill('');
  await amount.pressSequentially('5000,25');
  assert.match(
    await page
      .locator(mobile ? '#mobLblSaldoProyectado' : '#lblLiveProjectedBalance')
      .textContent(),
    /5\.000,25/,
  );
  await page
    .locator(mobile ? '#mobInputConcepto' : '#regInputConcepto')
    .fill('Gasto de prueba decimal');
  await page.locator(mobile ? '#mobInputFecha' : '#regInputFecha').fill('2026-12-02');
  const save = page.locator(
    mobile
      ? '#modalMobileRegistrar button[type=submit]'
      : '#formRegistrarMovimiento button[type=submit]',
  );
  const before = await read();
  await page.route('**/api/storage', (route) =>
    ['PATCH', 'POST'].includes(route.request().method())
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"error":"Fallo de prueba"}',
        })
      : route.continue(),
  );
  const rejected = page.waitForResponse(
    (r) => r.url().endsWith('/api/storage') && r.status() === 503,
  );
  await save.click();
  await rejected;
  await page.waitForFunction((m) => (m ? mobileApp : pcApp)._pendingForms.size === 0, mobile);
  assert.equal(await amount.inputValue(), '5.000,25');
  assert.deepEqual(await read(), before);
  await page.unroute('**/api/storage');
  await save.click();
  await page.waitForFunction(() =>
    Finanzas.state.movimientos.some((m) => m.concepto === 'Gasto de prueba decimal'),
  );
  assert.equal(
    (await read()).movimientos.find((m) => m.concepto === 'Gasto de prueba decimal').valor,
    5000.25,
  );
  await page.reload();
  await page.waitForFunction(() => window.Finanzas);
  await page.evaluate(() => FinanzasStorage.ready());
  assert.equal(
    await page.evaluate(
      () => Finanzas.state.movimientos.find((m) => m.concepto === 'Gasto de prueba decimal').valor,
    ),
    5000.25,
  );

  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  await page.locator('[data-plan-open]:visible').click();
  const planner = page.locator('dialog[open]');
  const limit = planner.locator('[data-limit]').first();
  await limit.click();
  await limit.pressSequentially('100000,75');
  assert.equal(await limit.inputValue(), '100.000,75');
  await planner.locator('button[type=submit]').click();
  await planner.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => Finanzas.getPresupuestoPeriodo()), 100000.75);

  await page.evaluate(
    (m) =>
      m
        ? mobileApp.setModulo('EMPRESARIAL', 'productos')
        : pcApp.setModulo('EMPRESARIAL', 'negocio-productos'),
    mobile,
  );
  await page.evaluate(() => BusinessUI.navigate('products'));
  await page
    .locator('[data-business-section=products]')
    .getByRole('button', { name: '+ Nuevo producto', exact: true })
    .click();
  const business = page.locator('.bm-dialog[open]');
  await business.locator('[name=nombre]').fill('Producto decimal ficticio');
  await business.locator('[name=sku]').fill('DECIMAL-TEST');
  const stock = business.locator('[name=stock]');
  await stock.fill('');
  await stock.pressSequentially('1234,5678');
  assert.equal(await stock.inputValue(), '1.234,5678');
  const cost = business.locator('[name=costoUnitario]');
  await cost.pressSequentially('4416,6667');
  assert.equal(await cost.inputValue(), '4.416,6667');
  await business.locator('[name=precioVenta]').pressSequentially('5000');
  assert.equal(await business.locator('[name=precioVenta]').inputValue(), '5.000');
  assert.equal(await stock.inputValue(), '1.234,5678');
  await page.screenshot({
    path: path.join(output, `${mobile ? 'mobile' : 'pc'}-money.png`),
    animations: 'disabled',
  });
  await business.locator('button[type=submit]').click();
  await business.waitFor({ state: 'hidden' });
  const persisted = (await read()).productos.find((p) => p.sku === 'DECIMAL-TEST');
  assert.equal(persisted.costoUnitario, 4416.6667);
  assert.equal(persisted.precioVenta, 5000);
  assert.equal(persisted.stock, 1234.5678);
  await page.reload();
  await page.waitForFunction(() => window.Finanzas);
  await page.evaluate(() => FinanzasStorage.ready());
  assert.equal(
    await page.evaluate(
      () => Finanzas.state.productos.find((p) => p.sku === 'DECIMAL-TEST').costoUnitario,
    ),
    4416.6667,
  );
  assert.equal(
    await page.evaluate(() => Finanzas.state.productos.find((p) => p.sku === 'DECIMAL-TEST').stock),
    1234.5678,
  );
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${mobile ? 'mobile' : 'desktop'}: miles mientras se escribe, centavos, cursor, pegado, rechazo/reintento y recarga SQLite personal/negocio`,
  );
}
(async () => {
  server = createServer({ dbPath: path.join(output, 'synthetic.sqlite') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: mobile ? 390 : 1440, height: 950 },
    });
    context.setDefaultTimeout(12000);
    await context.route('https://**/*', (route) => route.abort());
    try {
      await run(await context.newPage(), context, origin, mobile);
    } finally {
      await context.close();
    }
  }
  console.log('Artifacts: ' + output);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
