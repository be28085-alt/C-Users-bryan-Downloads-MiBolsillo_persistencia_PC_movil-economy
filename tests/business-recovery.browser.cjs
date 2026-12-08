// Formularios PC/móvil y SQLite aislado: fechas, recuperación 429 y recarga.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/business-recovery-'));
let server, browser;
async function read(context, origin) {
  const response = await context.request.get(origin + '/api/storage');
  assert.equal(response.status(), 200);
  return (await response.json()).raw;
}
async function invoice(page, date, customer, product) {
  await page.evaluate(() => BusinessUI.navigate('sales'));
  await page
    .locator('[data-business-section="sales"]')
    .getByRole('button', { name: '+ Confirmar venta', exact: true })
    .click();
  const dialog = page.locator('.invoice-dialog[open]');
  await dialog.locator('[name="customerId"]').selectOption(customer.id);
  await dialog.locator('[name="productId"]').selectOption(product.id);
  await dialog.locator('[name="paymentTerms"]').selectOption('CREDITO');
  await dialog.locator('[name="date"]').fill(date);
  await dialog.locator('[name="dueDate"]').fill(date);
  await dialog.locator('[name="tax"]').selectOption('IVA:0');
  await dialog.locator('#inv-editor [value="submit"]').click();
  await dialog.locator('.inv-sale-complete').waitFor();
  return dialog;
}
async function flow(origin, mode) {
  const context = await browser.newContext({
    viewport: { width: mode === 'desktop' ? 1366 : 390, height: 950 },
  });
  await context.route('https://**/*', (route) => route.abort());
  assert.equal(
    (
      await context.request.post(origin + '/api/auth/register', {
        data: {
          nombre: 'Prueba ficticia',
          email: mode + '@recovery.test',
          password: 'Prueba-recuperacion-2026',
        },
      })
    ).status(),
    201,
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + '/' + mode + '.html');
  await page.waitForFunction(() => window.Finanzas?.state && window.BusinessUI);
  const fixture = await page.evaluate(async (mobile) => {
    await FinanzasStorage.ready();
    await (mobile
      ? mobileApp.setModulo('EMPRESARIAL', 'inventario')
      : pcApp.setModulo('EMPRESARIAL', 'negocio-inventario'));
    const service = Finanzas.getBusinessService();
    const customer = (
      await service.execute('saveCustomer', {
        nombre: 'Cliente ficticio',
        cedula: '123456',
        email: 'cliente@example.test',
        direccion: 'Dirección ficticia',
      })
    ).record;
    const product = (
      await service.execute('saveProduct', {
        nombre: 'Artículo ficticio',
        stock: 5,
        costoUnitario: 10,
        precioVenta: 30,
      })
    ).record;
    return { customer, product, today: BusinessUtils.today() };
  }, mode === 'mobile');
  let dialog = await invoice(page, '2099-01-15', fixture.customer, fixture.product);
  const beforePayment = await read(context, origin);
  await dialog.locator('#inv-payment [name="amount"]').fill('10');
  await dialog.locator('#inv-payment button').click();
  await dialog
    .locator('.inv-message')
    .filter({ hasText: /anterior.*emisión/ })
    .waitFor();
  assert.equal(await dialog.locator('#inv-payment [name="amount"]').inputValue(), '10');
  assert.equal(await read(context, origin), beforePayment);
  await page.screenshot({ path: path.join(output, mode + '-fecha-rechazada.png'), fullPage: true });
  await dialog.locator('[data-inv="close"]').first().click();
  dialog = await invoice(page, fixture.today, fixture.customer, fixture.product);
  await dialog.locator('#inv-payment [name="amount"]').fill('30');
  await dialog.locator('#inv-payment button').click();
  await page.waitForFunction(() => Finanzas.state.pagosVenta.length === 1);
  await dialog.locator('[data-inv="close"]').first().click();
  await page.evaluate(() => BusinessUI.navigate('expenses'));
  await page
    .locator('[data-business-section="expenses"]')
    .getByRole('button', { name: '+ Gasto', exact: true })
    .click();
  const expense = page.locator('.bm-dialog[open]');
  await expense.locator('[name="descripcion"]').fill('Gasto conservado tras cuota');
  await expense.locator('[name="monto"]').fill('150');
  const beforeExpense = await read(context, origin);
  let attemptedWrites = 0;
  await page.route('**/api/storage', (route) => {
    if (route.request().method() === 'PATCH') {
      attemptedWrites++;
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '2' },
        contentType: 'application/json',
        body: '{"error":"Demasiadas solicitudes"}',
      });
    }
    return route.continue();
  });
  await expense.locator('button[type="submit"]').click();
  await expense
    .locator('.bm-form-feedback')
    .filter({ hasText: /Espera 2 segundos/ })
    .waitFor();
  assert.equal(
    await expense.locator('[name="descripcion"]').inputValue(),
    'Gasto conservado tras cuota',
  );
  assert.equal(await read(context, origin), beforeExpense);
  await expense.locator('button[type="submit"]').click();
  await expense
    .locator('.bm-form-feedback')
    .filter({ hasText: /Espera [12] segundos/ })
    .waitFor();
  assert.equal(attemptedWrites, 1);
  await page.screenshot({ path: path.join(output, mode + '-cuota.png'), fullPage: true });
  await page.unroute('**/api/storage');
  // Espera semántica: Retry-After es dos segundos, no se debe reenviar al vencer.
  await page.waitForTimeout(2100);
  assert.equal(await read(context, origin), beforeExpense);
  await expense.locator('button[type="submit"]').click();
  await expense.waitFor({ state: 'hidden' });
  const confirmed = JSON.parse(await read(context, origin)).data;
  assert.equal(
    confirmed.gastosNegocio.filter((g) => g.descripcion === 'Gasto conservado tras cuota').length,
    1,
  );
  await page.reload();
  await page.waitForFunction(() => window.Finanzas?.state);
  await page.evaluate(() => FinanzasStorage.ready());
  assert.equal(await page.evaluate(() => Finanzas.state.pagosVenta.length), 1);
  assert.equal(
    await page.evaluate(
      () =>
        Finanzas.state.gastosNegocio.filter((g) => g.descripcion === 'Gasto conservado tras cuota')
          .length,
    ),
    1,
  );
  assert.deepEqual(errors, []);
  await context.close();
  console.log(
    'PASS ' +
      mode +
      ': fechas rechazadas sin cambios, cobro válido, cuota respetada y un gasto tras reintento/recarga',
  );
}
(async () => {
  server = createServer({ dbPath: path.join(output, 'synthetic.sqlite') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({ headless: true });
  for (const mode of ['desktop', 'mobile']) {
    await flow('http://127.0.0.1:' + server.address().port, mode);
  }
  console.log('Artifacts: ' + output);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  });
