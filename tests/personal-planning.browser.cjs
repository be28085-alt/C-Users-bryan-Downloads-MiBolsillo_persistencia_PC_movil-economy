// Interfaz real con SQLite temporal: formulario principal, plan recurrente e informes por fecha.
'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const out = fs.mkdtempSync(path.resolve('tmp/personal-planning-browser-'));
let server, browser;
/** El historial y los últimos movimientos muestran el nombre, conservando el ID persistido. */
async function verifyMovementCategoryName(page, mobile, customId) {
  await page.evaluate(
    (m) => (m ? mobileApp.switchTab('movimientos') : pcApp.switchView('movimientos')),
    mobile,
  );
  const movementRow = page
    .locator(
      mobile ? '#mobileGroupedTransactionsList .transaction-row-item' : '#tableFullMovements tr',
    )
    .filter({ hasText: 'Factura Internet' });
  assert.equal(await movementRow.count(), 1);
  const category = movementRow.locator(mobile ? '.tx-subtext' : '.table-category-badge');
  assert.match(await category.textContent(), /Internet/);
  assert.equal((await category.textContent()).includes(customId), false);
  await page.evaluate(
    (m) => (m ? mobileApp.switchTab('inicio') : pcApp.switchView('inicio')),
    mobile,
  );
  const recent = page
    .locator(
      mobile ? '#mobileRecentTransactionsList .transaction-row-item' : '#tableRecentMovements tr',
    )
    .filter({ hasText: 'Factura Internet' });
  const recentCategory = recent.locator(mobile ? '.tx-subtext' : '.table-category-badge');
  assert.match(await recentCategory.textContent(), /Internet/);
  assert.equal((await recentCategory.textContent()).includes(customId), false);
  assert.equal(
    await page.evaluate(
      () => Finanzas.state.movimientos.find((m) => m.concepto === 'Factura Internet').categoria,
    ),
    customId,
  );
}
/** Comprueba el consumo visible de categorías personalizadas en ambas interfaces. */
async function verifyBudgetVisibility(page, mobile, limit) {
  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  const list = page.locator(mobile ? '#mobileListCategoriesBudget' : '#planDetailedCategoriesList');
  const customRow = list.locator(':scope > div').filter({ hasText: 'Internet' });
  assert.equal(await customRow.count(), 1);
  assert.match(await customRow.textContent(), /60 COP/);
  assert.match(await customRow.textContent(), new RegExp('Límite: ' + limit + ' COP'));
  if (!limit) assert.match(await customRow.textContent(), /Sin asignar/);
  const total = await page.evaluate(() => ({
    gastos: Finanzas.calcTotalGastos(),
    desglose: Finanzas.getCategoriasPresupuesto().reduce((sum, row) => sum + row.gastado, 0),
  }));
  assert.deepEqual(total, { gastos: 110, desglose: 110 });
  if (!mobile) {
    await page.evaluate(() => pcApp.switchView('inicio'));
    const dashboardRow = page
      .locator('#dashboardCategoryBudgetsList > div')
      .filter({ hasText: 'Internet' });
    assert.equal(await dashboardRow.count(), 1);
    assert.match(await dashboardRow.textContent(), /60 COP de/);
  }
}
async function run(page, context, origin, mobile) {
  const email = (mobile ? 'mobile' : 'pc') + '-plan@example.test';
  assert.equal(
    (
      await context.request.post(origin + '/api/auth/register', {
        data: { nombre: 'Cuenta ficticia', email, password: 'Plan-ficticio-2026' },
      })
    ).status(),
    201,
  );
  await page.goto(origin + '/' + (mobile ? 'mobile.html' : 'desktop.html'));
  await page.waitForFunction(() => window.Finanzas && window.PersonalPlanner);
  await page.evaluate(() => FinanzasStorage.ready());
  await page.addStyleTag({
    content:
      '*{animation:none!important;transition:none!important}.toast-container,.pc-toast-container{display:none!important}',
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.evaluate(async () => {
    const r = await Finanzas.agregarMovimiento({
      tipo: 'GASTO',
      valor: 50,
      concepto: 'Histórico',
      categoria: 'Alimentación',
      fecha: '2026-12-01',
    });
    if (r.error) throw new Error(r.error);
  });
  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  await page.locator('[data-plan-open]:visible').click();
  const modal = page.locator('dialog[open]');
  await modal.locator('[data-plan-row]').first().locator('[data-limit]').fill('200');
  await modal.getByRole('button', { name: 'Añadir categoría', exact: true }).click();
  const custom = modal.locator('[data-plan-row]').last();
  await custom.locator('[data-name]').fill('Internet');
  await custom.locator('[data-limit]').fill('80');
  const customId = await custom.getAttribute('data-id');
  const read = async () =>
    JSON.parse((await (await context.request.get(origin + '/api/storage')).json()).raw).data;
  const before = await read();
  let fail = true;
  await page.route('**/api/storage', (route) =>
    fail && ['PATCH', 'POST'].includes(route.request().method())
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"error":"Fallo de prueba"}',
        })
      : route.continue(),
  );
  await modal.locator('button[type=submit]').click();
  await modal
    .locator('[data-plan-feedback]')
    .filter({ hasText: /guardar|guardado/ })
    .waitFor();
  assert.deepEqual(await read(), before);
  fail = false;
  await modal.locator('button[type=submit]').click();
  await modal.waitFor({ state: 'hidden' });
  await page.unroute('**/api/storage');
  assert.equal(await page.evaluate(() => Finanzas.getPresupuestoPeriodo()), 280);
  await page.screenshot({
    path: path.join(out, (mobile ? 'mobile' : 'pc') + '-plan.png'),
    fullPage: true,
  });
  if (mobile) {
    await page.evaluate(() => mobileApp.openModalRegistrar());
    await page.locator('#mobSelectCategoria').selectOption(customId);
    await page.locator('#mobInputMonto').fill('60');
    await page.locator('#mobInputConcepto').fill('Factura Internet');
    await page.locator('#mobInputFecha').fill('2026-12-08');
    await page.locator('#modalMobileRegistrar button[type=submit]').click();
    await page.locator('#modalMobileRegistrar').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#mobInputMonto').inputValue(), '');
  } else {
    await page.evaluate(() => pcApp.switchView('registrar'));
    await page.locator('#regCategoryGrid button').filter({ hasText: 'Internet' }).click();
    await page.locator('#regInputMonto').fill('60');
    await page.locator('#regInputConcepto').fill('Factura Internet');
    await page.locator('#regInputFecha').fill('2026-12-08');
    await page.locator('#formRegistrarMovimiento button[type=submit]').click();
    await page.waitForFunction(() =>
      Finanzas.state.movimientos.some((m) => m.concepto === 'Factura Internet'),
    );
    assert.equal(await page.locator('#regInputMonto').inputValue(), '');
  }
  assert.equal(
    (await read()).movimientos.filter((m) => m.concepto === 'Factura Internet').length,
    1,
  );
  await verifyBudgetVisibility(page, mobile, 80);
  await verifyMovementCategoryName(page, mobile, customId);
  await page.evaluate(
    (m) => (m ? mobileApp.switchTab('movimientos') : pcApp.switchView('movimientos')),
    mobile,
  );
  assert.match(
    await page
      .locator(mobile ? '#mobileGroupedTransactionsList' : '#tableMovimientosBody')
      .textContent()
      .catch(() => page.locator('#view-movimientos').textContent()),
    /Factura Internet/,
  );
  await page.evaluate(
    (m) => (m ? mobileApp.switchTab('informes') : pcApp.switchView('informes')),
    mobile,
  );
  const range = page.locator('[data-personal-range=reports]');
  await range.locator('[name=mode]').selectOption('SEMANA');
  await range.locator('[name=week]').fill('2026-W50');
  await range.locator('button').filter({ hasText: 'Aplicar filtro' }).click();
  assert.equal(await page.evaluate(() => window.PersonalPlanner.report().gastos), 60);
  assert.match(
    await page.locator(mobile ? '#lblMobileReportExpense' : '#infKpiGastos').textContent(),
    /60/,
  );
  await range.locator('[data-range-export]').click();
  const pdfDialog = page.locator('.monthly-pdf-dialog[open]');
  await pdfDialog.locator('[name="month"]').fill('2026-12');
  const download = page.waitForEvent('download');
  await pdfDialog.locator('[type="submit"]').click();
  const filename = path.join(out, (mobile ? 'mobile' : 'pc') + '.pdf');
  await (await download).saveAs(filename);
  assert.match(fs.readFileSync(filename).toString('latin1'), /diciembre de 2026/);
  await pdfDialog.locator('[data-pdf-close]').click();
  await page.evaluate(() => Finanzas.cambiarPeriodo(1));
  assert.equal(await page.evaluate(() => Finanzas.getPresupuestoPeriodo()), 280);
  assert.equal(await page.evaluate(() => Finanzas.calcTotalGastos()), 0);
  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  await page.locator('[data-plan-open]:visible').click();
  await modal.locator(`[data-id="${customId}"] [data-plan-remove]`).click();
  await modal.locator('button[type=submit]').click();
  await modal.waitFor({ state: 'hidden' });
  assert.equal(
    await page.evaluate((id) => Finanzas.getCategorias().gasto.some((c) => c.id === id), customId),
    false,
  );
  await page.evaluate(() => Finanzas.cambiarPeriodo(-1));
  assert.equal(await page.evaluate(() => Finanzas.getPresupuestoPeriodo()), 280);
  assert.equal(await page.evaluate(() => Finanzas.calcTotalGastos()), 110);
  // Retirar una categoría del mes con gastos no debe ocultar su consumo confirmado.
  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  await page.locator('[data-plan-open]:visible').click();
  await modal.locator(`[data-id="${customId}"] [data-plan-remove]`).click();
  await modal.locator('button[type=submit]').click();
  await modal.waitFor({ state: 'hidden' });
  await verifyBudgetVisibility(page, mobile, 0);
  assert.ok(
    await page.evaluate(() => Finanzas.evaluarAlertas().some((a) => a.titulo.includes('Internet'))),
  );
  const saved = await read();
  await page.reload();
  await page.waitForFunction(() => window.Finanzas);
  await page.evaluate(() => FinanzasStorage.ready());
  assert.deepEqual(
    await page.evaluate(() => Finanzas.state.planesCategorias),
    saved.planesCategorias,
  );
  assert.deepEqual(await page.evaluate(() => Finanzas.state.movimientos), saved.movimientos);
  await verifyBudgetVisibility(page, mobile, 0);
  await verifyMovementCategoryName(page, mobile, customId);
  await page.evaluate((m) => (m ? mobileApp.switchTab('plan') : pcApp.switchView('plan')), mobile);
  if (mobile) {
    await page
      .locator('#mobileListCategoriesBudget > div')
      .filter({ hasText: 'Internet' })
      .scrollIntoViewIfNeeded();
  }
  await page.screenshot({
    path: path.join(out, (mobile ? 'mobile' : 'pc') + '-consumo-recargado.png'),
    fullPage: true,
    animations: 'disabled',
  });
  assert.deepEqual(errors, []);
  console.log(
    'PASS ' +
      (mobile ? 'mobile' : 'desktop') +
      ': plan mensual, consumo visible sin límite, campos vacíos, semana, CSV, historial y recarga SQLite',
  );
}
(async () => {
  server = createServer({ dbPath: path.join(out, 'synthetic.sqlite') });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: mobile ? 390 : 1440, height: 940 },
    });
    context.setDefaultTimeout(12000);
    await context.route('https://**/*', (r) => r.abort());
    const page = await context.newPage();
    try {
      await run(page, context, origin, mobile);
    } catch (e) {
      console.error(await page.locator('[data-plan-feedback]').allTextContents());
      await page.screenshot({ path: path.join(out, 'failure-' + mobile + '.png'), fullPage: true });
      throw e;
    } finally {
      await context.close();
    }
  }
  console.log('Artifacts: ' + out);
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server) await new Promise((r) => server.close(r));
  });
