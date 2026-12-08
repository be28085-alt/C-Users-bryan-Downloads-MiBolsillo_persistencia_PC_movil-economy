// Integración PC/móvil autenticada y SQLite temporal: Receta, fabricación y sesión.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/production-browser-'));
let server, browser;
const dialog = (page) => page.locator('.bm-dialog[open]');
async function fill(page, values, root = dialog(page)) {
  for (const [name, value] of Object.entries(values)) {
    await root.locator(`[name="${name}"]`).fill(String(value));
  }
}
async function submit(page, close = true) {
  await dialog(page).locator('button[type="submit"]').click();
  if (close) await page.waitForFunction(() => !document.querySelector('.bm-dialog')?.open);
}
async function section(page, name, tab = '') {
  await page.evaluate(([name, tab]) => BusinessUI.navigate(name, tab), [name, tab]);
  return page.locator(`[data-business-section="${name}"]`);
}
async function recipeSection(page, tab = 'recipes') {
  const root = await section(page, 'management');
  const entry = root.locator('[data-bm="tab"][data-tab="production"]');
  assert.equal((await entry.innerText()).trim(), 'Receta');
  await entry.click();
  await page.evaluate(() => Finanzas._navigationTail);
  await root.locator(`[data-bm="recipe-tab"][data-tab="${tab}"]`).click();
  await page.evaluate(() => Finanzas._navigationTail);
  return root;
}
async function read(context, origin) {
  const response = await context.request.get(origin + '/api/storage');
  assert.equal(response.status(), 200);
  return JSON.parse((await response.json()).raw).data;
}
async function flow(page, context, origin, mobile) {
  const email = `fabricacion-${mobile ? 'movil' : 'pc'}@example.test`,
    password = 'Prueba-fabricacion-2026';
  const registered = await context.request.post(origin + '/api/auth/register', {
    data: { nombre: 'Cuenta ficticia', email, password },
  });
  assert.equal(registered.status(), 201);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const entry = mobile ? 'mobile.html' : 'desktop.html';
  await page.goto(origin + '/' + entry);
  await page.waitForFunction(() => window.Finanzas?.state && window.BusinessUI);
  await page.evaluate(() => FinanzasStorage.ready());
  await page.addStyleTag({
    content:
      '*{animation:none!important;transition:none!important}.toast-container,.pc-toast-container{display:none!important}',
  });
  await page.evaluate(
    (m) =>
      m
        ? mobileApp.setModulo('EMPRESARIAL', 'inventario')
        : pcApp.setModulo('EMPRESARIAL', 'negocio-inventario'),
    mobile,
  );
  assert.equal(await page.evaluate(() => FinanzasStorage.getBackendInfo().mode), 'sqlite');
  assert.equal((await read(context, origin)).productos.length, 0);
  let root = await section(page, 'inventory');
  await root.getByRole('button', { name: '+ Producto', exact: true }).click();
  assert.equal(await dialog(page).locator('[name="montoPagado"]').count(), 1);
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  root = await section(page, 'products');
  await root.getByRole('button', { name: '+ Nuevo producto', exact: true }).click();
  await fill(page, {
    nombre: 'Materia ficticia',
    sku: 'RAW',
    stock: 100,
    costoUnitario: 10,
    precioVenta: 20,
  });
  await submit(page);
  let disk = await read(context, origin);
  const raw = disk.productos[0];
  root = await recipeSection(page, 'recipes');
  await root.getByRole('button', { name: '+ Receta', exact: true }).click();
  await fill(page, {
    nombre: 'Receta ficticia',
    referencia: 'REF',
    cantidadBase: 1,
    porcentajeGanancia: 40,
  });
  await dialog(page)
    .getByRole('button', { name: '+ Crear producto terminado', exact: true })
    .click();
  await fill(page, { nombre: 'Fabricado ficticio', sku: 'FIN', precioVenta: 1 });
  await submit(page, false);
  await dialog(page).locator('[name="cantidadBase"]').waitFor();
  assert.equal(await dialog(page).locator('[name="nombre"]').inputValue(), 'Receta ficticia');
  await dialog(page).locator('[name="material.id"]').selectOption(raw.id);
  await fill(page, { 'material.cantidad': 2 });
  await dialog(page).getByRole('button', { name: '+ Trabajador / actividad', exact: true }).click();
  await fill(page, {
    'labor.actividad': 'Acabados',
    'labor.trabajador': 'Paula ficticia',
    'labor.cantidad': 1,
    'labor.tarifa': 5,
    'labor.pagoInicial': 3,
  });
  await dialog(page).locator('[name="labor.modalidad"]').selectOption('HORA');
  await dialog(page).locator('[name="labor.estadoPago"]').selectOption('PARCIAL');
  await dialog(page).getByRole('button', { name: '+ Costo adicional', exact: true }).click();
  await fill(page, { 'extra.concepto': 'Empaque', 'extra.tarifa': 5 });
  await dialog(page).locator('[name="extra.estadoPago"]').selectOption('PAGADA');
  await page.screenshot({ path: path.join(output, `${entry}-recipe.png`), fullPage: true });
  await submit(page);
  disk = await read(context, origin);
  const recipe = disk.formulas[0],
    finished = disk.productos.find((p) => p.sku === 'FIN');
  assert.equal(recipe.ultimoCostoEstimado, 30);
  assert.equal(disk.productos.find((p) => p.id === raw.id).stock, 100);
  root = await recipeSection(page, 'recipes');
  assert.equal(await root.getByRole('heading', { name: 'Receta', exact: true }).count(), 1);
  assert.equal(
    await root.getByRole('button', { name: 'Aplicar precio sugerido', exact: true }).count(),
    0,
  );
  await root.getByText('Ver composición', { exact: true }).click();
  await page.screenshot({
    path: path.join(output, `${entry}-recipes-separated.png`),
    fullPage: true,
  });
  root = await recipeSection(page, 'costs');
  assert.equal(
    await root.getByRole('heading', { name: 'Costos y precios', exact: true }).count(),
    1,
  );
  assert.equal(await root.getByRole('button', { name: '+ Receta', exact: true }).count(), 0);
  assert.equal(await root.getByRole('button', { name: 'Producir', exact: true }).count(), 0);
  await root.getByRole('button', { name: 'Configurar precio', exact: true }).click();
  await fill(page, { porcentajeGanancia: 0 });
  await dialog(page)
    .getByText(/El porcentaje es 0 %/)
    .waitFor();
  await dialog(page).locator('[name="modalidadPrecio"]').selectOption('MANUAL');
  await fill(page, { precioManual: 1 });
  await dialog(page)
    .getByRole('alert')
    .filter({ hasText: /por debajo del costo/ })
    .waitFor();
  await dialog(page).locator('[name="modalidadPrecio"]').selectOption('MARGEN');
  await fill(page, { porcentajeGanancia: 25 });
  await submit(page);
  disk = await read(context, origin);
  assert.equal(disk.productos.find((p) => p.id === finished.id).precioVenta, 1);
  assert.equal(disk.formulas[0].ultimoCostoEstimado, 30);
  await page.reload();
  await page.waitForFunction(() => window.Finanzas?.state && window.BusinessUI);
  assert.equal(await page.evaluate(() => Finanzas.state.formulas[0].precio.modalidad), 'MARGEN');
  await page.evaluate(
    (m) =>
      m
        ? mobileApp.setModulo('EMPRESARIAL', 'gestion')
        : pcApp.setModulo('EMPRESARIAL', 'negocio-gestion'),
    mobile,
  );

  root = await recipeSection(page, 'costs');
  const row = root.locator(`[data-record-id="${recipe.id}"]`);
  assert.match(await row.locator('[data-label="Precio sugerido"]').innerText(), /40/);
  await root.getByText('Ver costos y comparación', { exact: true }).click();
  if (mobile) {
    assert.ok(
      await root
        .locator('[data-label="Desglose y variación"] details')
        .evaluate(
          (details) =>
            details.getBoundingClientRect().width >=
            details.parentElement.getBoundingClientRect().width - 2,
        ),
    );
  }

  await page.screenshot({
    path: path.join(output, `${entry}-costs-separated.png`),
    fullPage: true,
  });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await root.getByRole('button', { name: 'Configurar precio', exact: true }).click();
  await dialog(page).locator('[name="modalidadPrecio"]').selectOption('COSTO');
  await fill(page, { porcentajeGanancia: 40 });
  const beforePricing = await read(context, origin);
  await page.route('**/api/storage', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"error":"Fallo SQLite ficticio"}',
        })
      : route.continue(),
  );
  await submit(page, false);
  await dialog(page)
    .locator('.bm-form-feedback')
    .filter({ hasText: /No se pudo guardar/ })
    .waitFor();
  assert.deepEqual(await read(context, origin), beforePricing);
  assert.equal(await dialog(page).locator('[name="porcentajeGanancia"]').inputValue(), '40');
  await page.unroute('**/api/storage');
  await submit(page);
  root = await recipeSection(page, 'recipes');
  await root.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await fill(page, { cantidad: 2 });
  await submit(page);
  disk = await read(context, origin);
  const order = disk.ordenesProduccion[0];
  assert.equal(order.costoEstimado, 60);
  root = await recipeSection(page, 'production-history');
  await root.locator(`[data-record-id="${order.id}"] [data-kind="order"]`).click();
  await dialog(page).locator('[data-production-actual-toggle]').check();
  assert.equal(await dialog(page).locator('[name="material.cantidad"]').inputValue(), '4');
  await fill(page, { 'material.cantidad': 5 });
  await submit(page);
  root = await recipeSection(page, 'production-history');
  await root.getByRole('button', { name: 'Finalizar fabricación', exact: true }).click();
  const before = await read(context, origin);
  let fail = true;
  await page.route('**/api/storage', (route) =>
    fail && ['PATCH', 'POST'].includes(route.request().method())
      ? route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: '{"error":"Fallo SQLite ficticio"}',
        })
      : route.continue(),
  );
  await submit(page, false);
  await dialog(page)
    .locator('.bm-form-feedback')
    .filter({ hasText: /No se pudo guardar/ })
    .waitFor();
  assert.deepEqual(await read(context, origin), before);
  fail = false;
  await submit(page);
  await page.unroute('**/api/storage');
  disk = await read(context, origin);
  assert.equal(disk.producciones.length, 1);
  assert.equal(disk.producciones[0].costoTotal, 70);
  assert.equal(disk.productos.find((p) => p.id === raw.id).stock, 95);
  assert.equal(disk.productos.find((p) => p.id === finished.id).stock, 2);
  assert.equal(disk.productos.find((p) => p.id === finished.id).costoUnitario, 35);
  assert.equal(disk.pagosEmpleado.length, 0);
  root = await recipeSection(page, 'costs');
  await root.getByRole('button', { name: 'Aplicar precio sugerido', exact: true }).click();
  await submit(page);
  assert.equal(
    (await read(context, origin)).productos.find((p) => p.id === finished.id).precioVenta,
    42,
  );
  root = await recipeSection(page, 'production-history');
  await root.getByRole('button', { name: 'Registrar pago', exact: true }).click();
  await fill(page, { monto: 7 });
  await submit(page);
  assert.equal(await page.evaluate(() => Finanzas.getCajaYFlujo().flujoNeto), -20);
  const downloadPromise = page.waitForEvent('download');
  root = await recipeSection(page, 'production-history');
  await root.getByRole('button', { name: 'Exportar informe CSV', exact: true }).click();
  const download = await downloadPromise;
  await download.saveAs(path.join(output, `${entry}-production.csv`));
  assert.equal(await root.locator('[data-production-filter]').count(), 0);
  assert.equal(
    await root.getByRole('heading', { name: 'Consumo de materias primas', exact: true }).count(),
    1,
  );
  await page.screenshot({ path: path.join(output, `${entry}-production.png`), fullPage: true });
  assert.equal(await page.locator('[data-tab="trash"]').count(), 0);
  assert.equal(
    await page.locator('[data-business-section="management"] [data-tab="trash"]').count(),
    0,
  );
  assert.ok((await page.locator('[data-bm="navigate"][data-section="trash"]').count()) > 0);
  const final = await read(context, origin);
  await page.reload();
  await page.waitForFunction(() => window.Finanzas?.state);
  assert.deepEqual(await page.evaluate(() => Finanzas.state.producciones), final.producciones);
  assert.deepEqual(await page.evaluate(() => Finanzas.state.formulas), final.formulas);
  assert.deepEqual(await page.evaluate(() => Finanzas.state.productos), final.productos);
  // Cerrar la sesión invalida el acceso; otra cuenta comienza sin recetas ni productos.
  await page.evaluate(
    (m) => (m ? mobileApp.switchTab('perfil') : pcApp.switchView('perfil')),
    mobile,
  );
  await page.locator('#account-logout').click();
  await page.waitForURL(origin + '/');
  assert.equal((await context.request.get(origin + '/api/storage')).status(), 401);
  const login = await context.request.post(origin + '/api/auth/login', {
    data: { email, password },
  });
  assert.equal(login.status(), 200);
  await page.goto(origin + '/' + entry);
  await page.waitForFunction(() => window.Finanzas?.state);
  assert.deepEqual((await read(context, origin)).producciones, final.producciones);
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${entry}: SQLite, receta anidada, orden/consumo real, fallo/reintento, pagos, filtros/CSV y cierre de sesión`,
  );
}
(async () => {
  server = createServer({ dbPath: path.join(output, 'synthetic.sqlite') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: { width: mobile ? 390 : 1440, height: 940 },
    });
    context.setDefaultTimeout(15000);
    await context.route('https://**/*', (route) => route.abort());
    const page = await context.newPage();
    try {
      await flow(page, context, origin, mobile);
    } catch (error) {
      await page.screenshot({ path: path.join(output, `failure-${mobile}.png`), fullPage: true });
      throw error;
    } finally {
      await context.close();
    }
  }
  console.log(`Artifacts: ${output}`);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
  });
