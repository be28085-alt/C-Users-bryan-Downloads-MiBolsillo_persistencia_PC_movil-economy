// Menú final y papelera real, con cuentas ficticias y SQLite temporal en PC y móvil.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/business-trash-browser-'));
let browser, server;
const dialog = (page) => page.locator('.bm-dialog[open]');
async function submit(page, closed = true) {
  await dialog(page).locator('button[type=submit]').click();
  if (closed) await page.waitForFunction(() => !document.querySelector('.bm-dialog')?.open);
}
async function disk(context, origin) {
  const response = await context.request.get(origin + '/api/storage');
  assert.equal(response.status(), 200);
  return JSON.parse((await response.json()).raw).data;
}
async function openTrash(page, mobile) {
  if (mobile) {
    await page.locator('#mobileBusinessOptionsToggle').click();
    const last = page.locator('#mobileBusinessOptionsList [data-quick-action]').last();
    assert.equal(await last.getAttribute('data-quick-action'), 'business-trash');
    await last.click();
  } else {
    assert.equal(
      await page.locator('#navEmpresarial button').last().getAttribute('data-view'),
      'negocio-papelera',
    );
    assert.equal(
      await page.locator('#navEmpresarial button').nth(8).getAttribute('data-view'),
      'perfil',
    );
    const sidebar = page.locator('#navEmpresarial [data-view="negocio-papelera"]');
    if (await sidebar.isVisible()) await sidebar.click();
    else {
      await page.locator('#responsiveBottomNav [aria-label="Más secciones"]').click();
      const last = page.locator('#responsiveMenu [data-responsive-view]').last();
      assert.equal(await last.getAttribute('data-responsive-view'), 'negocio-papelera');
      await last.click();
    }
  }
  const root = page.locator('[data-business-section="trash"]');
  await root.waitFor({ state: 'visible' });
  assert.equal(
    await root.locator('.bm-mobile-sections button').last().getAttribute('data-section'),
    'trash',
  );
  return root;
}
async function inventory(page) {
  await page.evaluate(() => BusinessUI.navigate('inventory'));
  return page.locator('[data-business-section="inventory"]');
}
async function flow(page, context, origin, mobile, label) {
  const registered = await context.request.post(origin + '/api/auth/register', {
    data: {
      nombre: 'Cuenta de papelera',
      email: `papelera-${label}@example.test`,
      password: 'Papelera-ficticia-2026',
    },
  });
  assert.equal(registered.status(), 201);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin + '/' + (mobile ? 'mobile.html' : 'desktop.html'));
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
  const fixture = await page.evaluate(async () => {
    const s = Finanzas.getBusinessService();
    const unused = (
      await s.execute('saveProduct', {
        nombre: 'Registro <b>ficticio</b>',
        descripcion: 'buscar recuperación',
        sku: 'RECOVER',
        stock: 0,
        costoUnitario: 10,
        precioVenta: 20,
      })
    ).record;
    const used = (
      await s.execute('saveProduct', {
        nombre: 'Con existencias',
        sku: 'KEEP',
        stock: 5,
        costoUnitario: 2,
        precioVenta: 3,
      })
    ).record;
    const legacy = (
      await s.execute('saveProduct', {
        nombre: 'Archivo anterior',
        sku: 'LEGACY',
        stock: 0,
        precioVenta: 1,
        estado: 'ARCHIVADO',
      })
    ).record;
    return { unused, used, legacy, personal: JSON.stringify(Finanzas.state.movimientos) };
  });
  let root = await inventory(page);
  assert.equal(await root.locator(`[data-record-id="${fixture.legacy.id}"]`).count(), 0);
  await root.locator(`[data-record-id="${fixture.unused.id}"] [data-bm=archive]`).click();
  await submit(page);
  assert.equal(await root.locator(`[data-record-id="${fixture.unused.id}"]`).count(), 0);
  assert.equal(
    (await disk(context, origin)).productos.find((p) => p.id === fixture.unused.id).estado,
    'ARCHIVADO',
  );
  root = await openTrash(page, mobile);
  await root.locator('[data-bm-search]').fill('recuperación');
  await root.locator('[data-bm-filter]').selectOption('formulas');
  assert.equal(await root.locator('tr[data-record-id]').count(), 0);
  await root.locator('[data-bm-filter]').selectOption('productos');
  assert.equal(await root.locator('tr[data-record-id]').count(), 1);
  assert.equal(await root.locator('tbody b').count(), 0);
  await page.screenshot({ path: path.join(output, `${label}-menu-trash.png`), fullPage: true });
  await root.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await submit(page);
  root = await inventory(page);
  assert.equal(await root.locator(`[data-record-id="${fixture.unused.id}"]`).count(), 1);
  const restored = (await disk(context, origin)).productos.find((p) => p.id === fixture.unused.id);
  assert.equal(restored.precioVenta, 20);
  assert.equal(restored.costoUnitario, 10);
  await root.locator(`[data-record-id="${fixture.unused.id}"] [data-bm=archive]`).click();
  await submit(page);
  root = await openTrash(page, mobile);
  await root.locator('[data-bm-search]').fill('RECOVER');
  await root.getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
  await dialog(page).locator('[name=confirmar]').check();
  const before = await disk(context, origin);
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
  assert.deepEqual(await disk(context, origin), before);
  fail = false;
  await submit(page);
  await page.unroute('**/api/storage');
  assert.equal(
    (await disk(context, origin)).productos.some((p) => p.id === fixture.unused.id),
    false,
  );
  root = await inventory(page);
  await root.locator(`[data-record-id="${fixture.used.id}"] [data-bm=archive]`).click();
  await submit(page);
  root = await openTrash(page, mobile);
  await root.locator('[data-bm-search]').fill('KEEP');
  await root.getByRole('button', { name: 'Eliminar definitivamente', exact: true }).click();
  await dialog(page).locator('[name=confirmar]').check();
  await submit(page, false);
  await dialog(page)
    .locator('.bm-form-feedback')
    .filter({ hasText: /existencias|historial/ })
    .waitFor();
  await dialog(page).getByRole('button', { name: 'Cancelar', exact: true }).click();
  await root.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await submit(page);
  await root.locator('[data-bm-search]').fill('LEGACY');
  assert.equal(
    await root.locator('tbody').getByText('Archivo anterior', { exact: true }).count(),
    2,
  );
  await root.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await submit(page);
  const final = await disk(context, origin);
  assert.equal(final.productos.find((p) => p.id === fixture.used.id).stock, 5);
  assert.equal(final.productos.find((p) => p.id === fixture.legacy.id).estado, 'DISPONIBLE');
  await page.reload();
  await page.waitForFunction(() => window.Finanzas?.state);
  await page.evaluate(() => FinanzasStorage.ready());
  assert.deepEqual(await page.evaluate(() => Finanzas.state.productos), final.productos);
  assert.equal(
    await page.evaluate(() => JSON.stringify(Finanzas.state.movimientos)),
    fixture.personal,
  );
  assert.equal(await page.evaluate(() => FinanzasStorage.getBackendInfo().mode), 'sqlite');
  assert.deepEqual(errors, []);
  console.log(
    `PASS ${label}: última opción, búsqueda, restauración, purga protegida, fallo/reintento y recarga SQLite`,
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
  for (const [mobile, width, label] of [
    [false, 1440, 'pc'],
    [false, 390, 'pc-estrecho'],
    [true, 390, 'movil'],
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 940 } });
    context.setDefaultTimeout(15000);
    await context.route('https://**/*', (route) => route.abort());
    const page = await context.newPage();
    try {
      await flow(page, context, origin, mobile, label);
    } catch (error) {
      await page.screenshot({ path: path.join(output, `${label}-failure.png`), fullPage: true });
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
