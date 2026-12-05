// Regresión real en dos pestañas: editores, período, respuestas atrasadas y reintento incierto.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.resolve('tmp/cross-tab-persistence-'));
let server, browser;
const results = [];
async function main() {
  server = createServer({ dbPath: path.join(output, 'synthetic.sqlite') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  const data = async (context) =>
    JSON.parse((await (await context.request.get(origin + '/api/storage')).json()).raw).data;
  const ready = (page) =>
    page.waitForFunction(
      () =>
        window.Finanzas &&
        window.FinanzasStorage &&
        (typeof pcApp !== 'undefined' || window.mobileApp?.initialized),
    );
  const add = (page, concept, valor = 100.01) =>
    page.evaluate(
      ({ concept, valor }) =>
        Finanzas.agregarMovimiento({
          tipo: 'INGRESO',
          concepto: concept,
          valor,
          fecha: '2026-12-05',
          categoria: 'Salario',
          cuenta: 'Principal',
        }),
      { concept, valor },
    );
  for (const mode of ['desktop', 'mobile']) {
    const context = await browser.newContext();
    await context.route('https://**/*', (route) => route.abort());
    assert.equal(
      (
        await context.request.post(origin + '/api/auth/register', {
          data: {
            nombre: 'Cuenta sintética',
            email: mode + '@example.test',
            password: 'Prueba-pestanas-2026',
          },
        })
      ).status(),
      201,
    );
    const a = await context.newPage(),
      b = await context.newPage();
    await a.setViewportSize({ width: mode === 'desktop' ? 1366 : 390, height: 950 });
    await a.goto(origin + '/' + mode + '.html');
    await ready(a);
    await b.goto(origin + '/' + (mode === 'desktop' ? 'mobile' : 'desktop') + '.html');
    await ready(b);
    await add(b, 'Propagación');
    await a.waitForFunction(() =>
      Finanzas.state.movimientos.some((m) => m.concepto === 'Propagación'),
    );
    results.push({ interface: mode, case: 'propagation', passed: true });
    const outcomes = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        add(index % 2 ? a : b, 'Concurrente ' + index, index % 2 ? 100.01 : 200.02),
      ),
    );
    const saved = await data(context);
    assert.equal(outcomes.filter((r) => r.error).length, 0);
    assert.equal(saved.movimientos.filter((m) => m.concepto.startsWith('Concurrente')).length, 10);
    results.push({
      interface: mode,
      case: 'concurrent_creates',
      confirmed: outcomes.filter((r) => !r.error).length,
      errors: outcomes.filter((r) => r.error).map((r) => r.error),
      stored: saved.movimientos.filter((m) => m.concepto.startsWith('Concurrente')).length,
    });
    await a.reload();
    await ready(a);
    await b.reload();
    await ready(b);
    results.push({
      interface: mode,
      case: 'reload',
      sameCount:
        (await a.evaluate(() => Finanzas.state.movimientos.length)) === saved.movimientos.length,
    });
    // Un editor abierto conserva valores antiguos aunque el modelo reciba la edición de B.
    const id = saved.movimientos.find((m) => m.concepto === 'Propagación').id;
    await a.evaluate(
      (isMobile) =>
        isMobile ? mobileApp.switchTab('movimientos') : pcApp.switchView('movimientos'),
      mode === 'mobile',
    );
    await a.locator('[data-edit-movement="' + id + '"]').click();
    const oldAmount = await a.locator('#personal-movement-editor [name="valor"]').inputValue();
    const edited = await b.evaluate((id) => {
      const m = Finanzas.state.movimientos.find((m) => m.id === id);
      return Finanzas.actualizarMovimiento(id, {
        ...m,
        valor: 999,
        concepto: 'Editado en otra pestaña',
      });
    }, id);
    assert.equal(edited.error, null);
    await a.waitForFunction(
      (id) => Finanzas.state.movimientos.find((m) => m.id === id)?.valor === 999,
      id,
    );
    await a
      .locator('#personal-movement-editor [name="concepto"]')
      .fill('Solo cambié el concepto local');
    await a.locator('#personal-movement-editor button[type="submit"]').click();
    await a.locator('#personal-movement-editor form > p[role=alert]:not([hidden])').waitFor();
    assert.match(
      await a.locator('#personal-movement-editor form > p[role=alert]').textContent(),
      /movimiento cambió/i,
    );
    assert.equal(await a.locator('#personal-movement-editor [name=valor]').inputValue(), oldAmount);
    assert.equal(
      await a.locator('#personal-movement-editor [name=concepto]').inputValue(),
      'Solo cambié el concepto local',
    );
    const afterEdit = (await data(context)).movimientos.find((m) => m.id === id);
    assert.equal(afterEdit.valor, 999);
    results.push({
      interface: mode,
      case: 'stale_editor_rejected',
      remoteAmountPreserved: afterEdit.valor === 999,
    });
    await a.keyboard.press('Escape');
    await a.locator('[data-edit-movement="' + id + '"]').click();
    assert.equal(await a.locator('#personal-movement-editor [name=valor]').inputValue(), '999');
    await a.locator('#personal-movement-editor [name=concepto]').fill('Edición revisada');
    await a.locator('#personal-movement-editor button[type=submit]').click();
    await a.waitForFunction(() => !document.getElementById('personal-movement-editor').open);
    assert.equal((await data(context)).movimientos.find((m) => m.id === id).valor, 999);
    // Cambiar el mes en B rechaza el presupuesto abierto en A y conserva el borrador.
    await a.evaluate(
      (isMobile) =>
        isMobile ? mobileApp.openModalConfigPresupuesto() : pcApp.openModalAjustarPresupuesto(),
      mode === 'mobile',
    );
    const budgetModal =
      mode === 'mobile' ? '#modalMobilePresupuesto' : '#modalPcAjustarPresupuesto';
    await a
      .locator(mode === 'mobile' ? '#mobInputPresupuestoMonto' : '#inputPresupuestoGlobal')
      .fill('111000');
    const monthOpened = await a.evaluate(() => Finanzas.clavePeriodo());
    await b.evaluate(() => Finanzas.cambiarPeriodo(-1));
    await a.waitForFunction((month) => Finanzas.clavePeriodo() !== month, monthOpened);
    const monthAtSave = await a.evaluate(() => Finanzas.clavePeriodo());
    const budgetBefore = await data(context);
    await a.locator(budgetModal + ' button[type="submit"]').click();
    await a.locator(budgetModal + ' [data-form-feedback]:not([hidden])').waitFor();
    assert.match(
      await a.locator(budgetModal + ' [data-form-feedback]').textContent(),
      /cambió el mes/i,
    );
    assert.equal(
      await a
        .locator(mode === 'mobile' ? '#mobInputPresupuestoMonto' : '#inputPresupuestoGlobal')
        .inputValue(),
      '111.000',
    );
    const budgetData = await data(context);
    assert.deepEqual(budgetData.presupuestosPorPeriodo, budgetBefore.presupuestosPorPeriodo);
    results.push({ interface: mode, case: 'budget_period_rejected', monthOpened, monthAtSave });
    await a.keyboard.press('Escape');
    await a.evaluate(() => Finanzas.cambiarPeriodo(1));
    await a.evaluate(
      (isMobile) =>
        isMobile ? mobileApp.openModalConfigPresupuesto() : pcApp.openModalAjustarPresupuesto(),
      mode === 'mobile',
    );
    await a
      .locator(mode === 'mobile' ? '#mobInputPresupuestoMonto' : '#inputPresupuestoGlobal')
      .fill('111000');
    await a.locator(budgetModal + ' button[type=submit]').click();
    await a.waitForFunction(
      (selector) => document.querySelector(selector).classList.contains('hidden'),
      budgetModal,
    );
    assert.equal((await data(context)).presupuestosPorPeriodo[monthOpened].limite, 111000);
    // Deshabilitar el canal para observar exclusivamente el comportamiento de refrescos HTTP.
    await a.addInitScript(() => {
      window.BroadcastChannel = class {
        constructor() {
          throw new Error('canal deshabilitado para ensayo');
        }
      };
    });
    await a.reload();
    await ready(a);
    await add(b, 'Antes de primera lectura');
    let release,
      captured,
      intercept = true;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    const wasCaptured = new Promise((resolve) => {
      captured = resolve;
    });
    await a.route('**/api/storage?*', async (route) => {
      if (intercept && route.request().method() === 'GET') {
        intercept = false;
        const response = await route.fetch();
        captured();
        await held;
        return route.fulfill({ response });
      }
      return route.continue();
    });
    const firstRead = a.evaluate(() => FinanzasStorage.refreshFromBackend());
    await wasCaptured;
    await add(b, 'Después de primera lectura');
    await a.evaluate(() => FinanzasStorage.refreshFromBackend());
    const newestCount = await a.evaluate(() => Finanzas.state.movimientos.length);
    release();
    await firstRead;
    const regressedCount = await a.evaluate(() => Finanzas.state.movimientos.length);
    assert.equal(regressedCount, newestCount);
    assert.equal(newestCount, (await data(context)).movimientos.length);
    results.push({
      interface: mode,
      case: 'out_of_order_reads_ignored',
      newestCount,
      regressedCount,
    });
    await a.unroute('**/api/storage?*');
    await a.evaluate(() => window.dispatchEvent(new Event('focus')));
    await a.waitForFunction(
      (count) => Finanzas.state.movimientos.length === count,
      (await data(context)).movimientos.length,
    );
    // Una respuesta perdida después del COMMIT conserva la clave del editor original.
    await a.evaluate(
      (isMobile) =>
        isMobile ? mobileApp.switchTab('movimientos') : pcApp.switchView('movimientos'),
      mode === 'mobile',
    );
    await a.locator('[data-edit-movement="' + id + '"]').click();
    await a.locator('#personal-movement-editor [name=valor]').fill('444');
    const ids = [];
    let lost = true;
    await a.route('**/api/storage', async (route) => {
      if (route.request().method() === 'PATCH') {
        ids.push(route.request().postDataJSON().operationId);
        if (lost) {
          await route.fetch();
          return route.abort('failed');
        }
      }
      return route.continue();
    });
    await a.locator('#personal-movement-editor button[type=submit]').click();
    await a.waitForFunction(() => Boolean(Finanzas._unconfirmedPersonal));
    await a.locator('#personal-movement-editor form > p[role=alert]:not([hidden])').waitFor();
    assert.equal((await data(context)).movimientos.find((m) => m.id === id).valor, 444);
    assert.equal(await a.locator('#personal-movement-editor [name=valor]').inputValue(), '444');
    lost = false;
    await a.locator('#personal-movement-editor button[type=submit]').click();
    await a.waitForFunction(() => !document.getElementById('personal-movement-editor').open);
    assert.equal(new Set(ids).size, 1);
    assert.equal(await a.evaluate(() => Boolean(Finanzas._unconfirmedPersonal)), false);
    await a.unroute('**/api/storage');
    await a.reload();
    await ready(a);
    assert.equal(
      await a.evaluate((id) => Finanzas.state.movimientos.find((m) => m.id === id).valor, id),
      444,
    );
    assert.equal((await data(context)).presupuestosPorPeriodo[monthOpened].limite, 111000);
    results.push({
      interface: mode,
      case: 'uncertain_edit_recovered_once_and_reloaded',
      attempts: ids.length,
    });
    // Recuperar el canal original con un documento nuevo y comprobar cierre de sesión compartido.
    await a.close();
    const c = await context.newPage();
    await c.goto(origin + '/' + mode + '.html');
    await ready(c);
    await b.evaluate(() =>
      typeof pcApp !== 'undefined' ? pcApp.switchView('perfil') : mobileApp.switchTab('perfil'),
    );
    await b.locator('#account-logout').click();
    await c.waitForURL(origin + '/');
    results.push({
      interface: mode,
      case: 'logout_propagates',
      privateApiDenied: (await context.request.get(origin + '/api/storage')).status() === 401,
    });
    await context.close();
    console.log(
      'PASS ' +
        mode +
        ': concurrencia, conflicto de edición y mes, respuestas atrasadas, recuperación y recarga SQLite',
    );
  }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
  console.log('Artifacts: ' + output);
}
main()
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
