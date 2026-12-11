// Fase 1: formularios reales de servicios y ventas mixtas contra SQLite aislado.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/commercial-catalog-'));
const results = [];
let browser;
const dialog = (page) => page.locator('.bm-dialog[open]');
async function fill(scope, values) {
  for (const [name, value] of Object.entries(values)) {
    await scope.locator(`[name="${name}"]`).fill(String(value));
  }
}
async function form(page, kind, id = '', collection = '') {
  await page.evaluate(
    ([kind, id, collection]) => BusinessUI.form(kind, id, collection),
    [kind, id, collection],
  );
  await dialog(page).waitFor();
}
async function save(page) {
  await dialog(page).locator('button[type="submit"]').click();
  await page.waitForFunction(
    () =>
      !document.querySelector('.bm-dialog')?.open &&
      !document.querySelector('.bm-dialog')?.hasAttribute('aria-busy'),
  );
}
async function ready(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => window.Finanzas?.state && window.BusinessUI);
  await page.evaluate(() => FinanzasStorage.ready());
}
async function catalog(page, spec) {
  if (spec.tipo === 'SERVICIO') {
    await page.evaluate(() => BusinessUI.navigate('inventory'));
    await page.evaluate(() => Finanzas._navigationTail);
    await page
      .locator('[data-business-section="inventory"]')
      .getByRole('button', { name: '+ Servicio', exact: true })
      .click();
    await dialog(page).waitFor();
  } else await form(page, 'product');
  await dialog(page)
    .locator('[name="tipo"]')
    .selectOption(spec.tipo || 'PRODUCTO');
  await fill(dialog(page), {
    nombre: spec.nombre,
    sku: spec.sku,
    categoria: 'Ensayo comercial',
    precioVenta: spec.precio,
  });
  if (spec.tipo === 'SERVICIO') {
    assert.equal(await dialog(page).locator('[name="stock"]').isVisible(), false);
    await fill(dialog(page), {
      costoOperativo: spec.operativo || 0,
      costoManoObra: spec.labor || 0,
      duracionEstimada: 'Según trabajo',
    });
    await dialog(page)
      .locator('[name="modalidadPrecio"]')
      .selectOption(spec.variable ? 'VARIABLE' : 'FIJO');
    if (spec.variable) {
      await dialog(page).locator('[name="unidadMedida"]').selectOption('__CUSTOM__');
      await fill(dialog(page), { unidadPersonalizada: 'hora' });
    }
  } else await fill(dialog(page), { costoUnitario: spec.costo || 0, stock: spec.stock || 0 });
  await save(page);
  return page.evaluate((sku) => Finanzas.state.productos.find((p) => p.sku === sku), spec.sku);
}
async function invoice(page, customer, lines, date, cash = false) {
  await page.evaluate(() => BusinessUI.navigate('sales'));
  await page.evaluate(() => Finanzas._navigationTail);
  await page
    .locator('[data-business-section="sales"]')
    .getByRole('button', { name: '+ Confirmar venta', exact: true })
    .click();
  const root = page.locator('.invoice-dialog[open]');
  await root.locator('[name="customerId"]').selectOption(customer.id);
  await root.locator('[name="paymentTerms"]').selectOption(cash ? 'CONTADO' : 'CREDITO');
  await fill(root, { date, dueDate: date });
  for (let index = 0; index < lines.length; index++) {
    if (index) await root.locator('[data-inv="add-line"]').click();
    const row = root.locator('.inv-line').nth(index),
      line = lines[index];
    await row.locator('[name="productId"]').selectOption(line.product.id);
    await fill(row, { quantity: line.quantity, discountPercent: 0 });
    await row.locator('[name="tax"]').selectOption('IVA:0');
    if (line.price) {
      assert.equal(await row.locator('[name="unitPrice"]').getAttribute('readonly'), null);
      await fill(row, { unitPrice: line.price });
    }
  }
  let lost = 0;
  if (cash) {
    const previousSales = await page.evaluate(() => Finanzas.state.ventas.length);
    await page.route('**/api/storage', async (route) => {
      if (route.request().method() !== 'PATCH' || lost) return route.continue();
      const response = await route.fetch();
      assert.equal(response.status(), 200);
      const confirmed = await page.context().request.get(new URL('/api/storage', page.url()).href);
      const state = JSON.parse((await confirmed.json()).raw).data;
      if (state.ventas.length > previousSales) {
        lost++;
        await route.abort('failed');
      } else await route.fulfill({ response });
    });
  }
  await root.locator('#inv-editor [value="submit"]').click();
  await root.locator('.inv-sale-complete').waitFor();
  if (cash) {
    await page.unroute('**/api/storage');
    assert.equal(lost, 1, 'Debe perderse la respuesta después de confirmar la venta y su costo');
  }
  return root;
}
async function pay(page, root, amount) {
  await root.locator('#inv-payment [name="amount"]').fill(String(amount));
  await root.locator('#inv-payment button').click();
  await page.waitForFunction(
    () => !document.querySelector('.invoice-dialog')?.hasAttribute('aria-busy'),
  );
}
async function flow(mode, width) {
  const dbPath = path.join(output, `${mode}-${width}.sqlite`);
  const server = createServer({ dbPath });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ viewport: { width, height: 950 } });
  await context.route('https://**/*', (route) => route.abort());
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const read = async () => {
    const response = await context.request.get(origin + '/api/storage');
    assert.equal(response.status(), 200);
    return response.json();
  };
  try {
    const registered = await context.request.post(origin + '/api/auth/register', {
      data: {
        nombre: 'Ensayo Fase 1',
        email: `${mode}${width}@commercial.test`,
        password: 'Prueba-comercial-2026',
      },
    });
    assert.equal(registered.status(), 201);
    const identity = await registered.json();
    await ready(page, origin + '/' + mode + '.html');
    await page.evaluate(() => Finanzas.setModuloActivo('EMPRESARIAL'));
    const date = await page.evaluate(() => InvoiceUtils.today());
    await form(page, 'customer');
    await fill(dialog(page), {
      nombre: 'Cliente ficticio',
      cedula: '123456',
      email: 'cliente@example.test',
      direccion: 'Dirección ficticia',
    });
    await save(page);
    const customer = await page.evaluate(() => Finanzas.state.clientes[0]);
    const hourly = await catalog(page, {
      nombre: 'Asesoría por hora',
      sku: 'HORA',
      tipo: 'SERVICIO',
      precio: 150000,
      operativo: 40000,
      labor: 20000,
      variable: true,
    });
    const job = await catalog(page, {
      nombre: 'Trabajo acordado',
      sku: 'TRABAJO',
      tipo: 'SERVICIO',
      precio: 100000,
      operativo: 20000,
      labor: 10000,
    });
    const install = await catalog(page, {
      nombre: 'Instalación',
      sku: 'INST',
      tipo: 'SERVICIO',
      precio: 800000,
      operativo: 100000,
      labor: 200000,
    });
    const transport = await catalog(page, {
      nombre: 'Transporte',
      sku: 'TRANS',
      tipo: 'SERVICIO',
      precio: 200000,
      operativo: 80000,
    });
    const pool = await catalog(page, {
      nombre: 'Piscina fabricada',
      sku: 'PISC',
      tipo: 'FABRICADO',
      precio: 4000000,
    });
    const raw = await catalog(page, {
      nombre: 'Materia prima',
      sku: 'MAT',
      tipo: 'MATERIA_PRIMA',
      precio: 600000,
      costo: 500000,
      stock: 10,
    });
    const accessories = await catalog(page, {
      nombre: 'Accesorios',
      sku: 'ACC',
      precio: 300000,
      costo: 100000,
      stock: 3,
    });
    await page.evaluate(
      async ({ pool, raw, date }) => {
        const service = Finanzas.getBusinessService();
        const recipe = (
          await service.execute('saveFormula', {
            nombre: 'Piscina de ensayo',
            productoId: pool.id,
            cantidadBase: 1,
            ingredientes: [{ materiaPrimaId: raw.id, cantidadRequerida: 5 }],
          })
        ).record;
        await service.execute('production', { formulaId: recipe.id, cantidad: 1, fecha: date });
      },
      { pool, raw, date },
    );
    let root = await invoice(
      page,
      customer,
      [{ product: hourly, quantity: '2,5', price: '160.000' }],
      date,
    );
    await pay(page, root, 100000);
    await root.getByRole('button', { name: 'Cerrar facturación', exact: true }).click();
    root = await invoice(
      page,
      customer,
      [pool, install, transport, accessories].map((product) => ({ product, quantity: 1 })),
      date,
    );
    await pay(page, root, 1000000);
    await root.getByRole('button', { name: 'Cerrar facturación', exact: true }).click();
    root = await invoice(page, customer, [{ product: job, quantity: 1 }], date, true);
    await root.getByRole('button', { name: 'Cerrar facturación', exact: true }).click();
    let state = JSON.parse((await read()).raw).data;
    assert.equal(state.ventas.length, 3);
    assert.equal(state.ventas.find((v) => v.total === 5300000).costoTotalVenta, 2980000);
    assert.equal(state.productos.find((p) => p.id === raw.id).stock, 5);
    assert.equal(state.productos.find((p) => p.id === accessories.id).stock, 2);
    assert.equal(
      state.movimientosInventario.filter((r) =>
        [hourly, job, install, transport].some((p) => p.id === r.productoId),
      ).length,
      0,
    );
    const cost = state.gastosNegocio.find((g) => g.productoId === hourly.id);
    await form(page, 'payment', cost.id, 'gastosNegocio');
    await fill(dialog(page), { monto: 150000, fecha: date });
    const beforeFailure = (await read()).raw;
    await page.route('**/api/storage', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: '{"error":"Fallo ficticio"}',
          })
        : route.continue(),
    );
    await dialog(page).locator('button[type="submit"]').click();
    await dialog(page)
      .locator('.bm-form-feedback')
      .filter({ hasText: /guardar|Fallo/ })
      .waitFor();
    assert.equal((await read()).raw, beforeFailure);
    assert.equal(await dialog(page).locator('[name="monto"]').inputValue(), '150.000');
    await page.unroute('**/api/storage');
    await save(page);
    const expected = {
      sales: '5800000.00',
      cost: '3160000.00',
      serviceCost: '560000.00',
      profit: '2640000.00',
      cash: 1050000,
      receivable: '4600000.00',
      payable: '410000.00',
    };
    const summary = (p) =>
      p.evaluate(() => {
        const m = BusinessReadModel.build(Finanzas, Finanzas.state.negocioActivoId, 'TODOS');
        return {
          sales: m.report.totals.sales,
          cost: m.report.totals.cogs,
          serviceCost: m.report.totals.costServices,
          profit: m.report.totals.netProfit,
          cash: m.cash.flujoNeto,
          receivable: m.receivableTotal,
          payable: m.payableTotal,
        };
      });
    assert.deepEqual(await summary(page), expected);
    await ready(page, origin + '/' + mode + '.html');
    assert.deepEqual(await summary(page), expected);
    const other = await context.newPage();
    await ready(other, origin + '/' + (mode === 'desktop' ? 'mobile' : 'desktop') + '.html');
    assert.deepEqual(await summary(other), expected);
    await other.close();
    const confirmed = await read(),
      forged = JSON.parse(confirmed.raw);
    forged.data.productos.find((p) => p.id === hourly.id).stock = 10;
    forged.revision = 'forged-service-stock';
    const rejected = await context.request.post(origin + '/api/storage', {
      headers: {
        'X-MiBolsillo-Token': identity.csrfToken,
        'X-MiBolsillo-Account': String(identity.user.id),
      },
      data: { expectedRaw: confirmed.raw, raw: JSON.stringify(forged) },
    });
    assert.equal(rejected.status(), 400);
    assert.equal((await read()).raw, confirmed.raw);
    state = JSON.parse(confirmed.raw).data;
    assert.equal(state.movimientos.length, 0);
    assert.equal(state.pagosGasto.filter((p) => p.gastoId === cost.id).length, 1);
    await page.evaluate(() => BusinessUI.navigate('reports'));
    await page.evaluate(() => Finanzas._navigationTail);
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
    await page.screenshot({ path: path.join(output, `${mode}-${width}.png`), fullPage: true });
    assert.deepEqual(errors, []);
    results.push({ mode, width, estado: 'PASS', ...expected });
    console.log(
      `PASS ${mode} ${width}: servicios fijo/variable, fabricación, venta mixta, costos, 503/reintento, servidor y recarga`,
    );
  } catch (error) {
    await page.screenshot({
      path: path.join(output, `${mode}-${width}-failure.png`),
      fullPage: true,
    });
    console.error(await page.locator('.bm-form-feedback,.inv-message').allTextContents());
    throw error;
  } finally {
    await context.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  }
}
(async () => {
  browser = await chromium.launch({ headless: true });
  for (const [mode, width] of [
    ['desktop', 1366],
    ['desktop', 768],
    ['mobile', 390],
    ['mobile', 320],
  ]) {
    await flow(mode, width);
  }
  console.log('Artifacts: ' + output);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close();
  });
