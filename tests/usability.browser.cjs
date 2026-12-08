// Verifica acciones reales, teclado y mensajes de formularios con SQLite ficticio.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { createServer } = require('../scripts/serve-sqlite.cjs');
const output = fs.mkdtempSync(path.join(__dirname, '../tmp/usability-'));
let server, browser;
(async () => {
  server = createServer({ dbPath: path.join(output, 'accounts.sqlite') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  for (const mode of ['desktop', 'compact', 'mobile']) {
    const mobile = mode === 'mobile';
    const context = await browser.newContext({
      viewport: { width: mode === 'desktop' ? 1366 : 390, height: 950 },
      hasTouch: mobile,
    });
    await context.route('https://**/*', (route) => route.abort());
    assert.equal(
      (
        await context.request.post(origin + '/api/auth/register', {
          data: {
            nombre: 'Usuario 24',
            email: mode + '@example.test',
            password: 'Prueba-amigable-2026',
          },
        })
      ).status(),
      201,
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', async (dialog) => {
      errors.push('Diálogo inesperado: ' + dialog.type());
      await dialog.dismiss();
    });
    await page.goto(origin + (mode === 'compact' ? '/' : '/' + mode + '.html'));
    if (mode === 'compact') await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
    let app =
      mode === 'compact'
        ? await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame()
        : page;
    await app.waitForFunction(
      (isMobile) =>
        window.Finanzas &&
        (isMobile ? window.mobileApp?.initialized : typeof pcApp !== 'undefined'),
      mobile,
    );
    await app.locator('[data-personal-guide]').waitFor();
    await page.screenshot({ path: path.join(output, mode + '-inicio.png'), fullPage: true });
    // Abrir, recorrer y cerrar vuelve al botón de origen sin escribir datos.
    const trigger = app.locator('[data-start="movement"]');
    await trigger.click();
    const modal = mobile ? '#modalMobileRegistrar' : '#modalPcNuevoMovimiento';
    const amount = mobile ? '#mobInputMonto' : '#modalQuickValor';
    const concept = mobile ? '#mobInputConcepto' : '#modalQuickConcepto';
    assert.equal(await app.locator(modal + ' [role="dialog"]').getAttribute('aria-modal'), 'true');
    assert.equal(
      await app.locator(amount).evaluate((input) => document.activeElement === input),
      true,
    );
    const controls = app.locator(
      modal +
        ' button:visible:not([disabled]),' +
        modal +
        ' input:visible:not([type="hidden"]),' +
        modal +
        ' select:visible',
    );
    await controls.last().focus();
    await page.keyboard.press('Tab');
    assert.equal(
      await controls.first().evaluate((control) => document.activeElement === control),
      true,
    );
    await page.keyboard.press('Escape');
    assert.equal(await trigger.evaluate((button) => document.activeElement === button), true);
    assert.equal(await app.evaluate(() => Finanzas.state.movimientos.length), 0);
    await trigger.click();
    await app.locator(concept).fill('Borrador sin guardar');
    await app.locator(concept).click();
    assert.equal(
      await app.locator(modal).evaluate((element) => element.classList.contains('hidden')),
      false,
    );
    const conceptBounds = await app.locator(concept).boundingBox();
    await page.mouse.move(conceptBounds.x + 10, conceptBounds.y + 10);
    await page.mouse.down();
    await page.mouse.move(2, 2);
    await page.mouse.up();
    assert.equal(
      await app.locator(modal).evaluate((element) => element.classList.contains('hidden')),
      false,
    );
    if (mobile) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    await app.waitForFunction(
      (selector) => document.querySelector(selector).classList.contains('hidden'),
      modal,
    );
    assert.equal(await trigger.evaluate((button) => document.activeElement === button), true);
    if (mobile) {
      for (const [action, target] of [
        ['personal-income', '#modalMobileRegistrar'],
        ['personal-expense', '#modalMobileRegistrar'],
        ['personal-saving', '#modalMobileNuevaMeta'],
        ['personal-debt', '#modalMobileNuevaDeuda'],
      ]) {
        await app.locator('#mobilePersonalNav .nav-center-action-btn').click();
        await app.locator('[data-quick-action="' + action + '"]').click();
        await app.waitForFunction(
          (selector) => !document.querySelector(selector).classList.contains('hidden'),
          target,
        );
        assert.equal(
          await app.locator(target).evaluate((element) => !element.classList.contains('hidden')),
          true,
        );
        if (action.includes('income')) {
          assert.equal(await app.evaluate(() => mobileApp.modalType), 'INGRESO');
        }
        if (action.includes('expense')) {
          assert.equal(await app.evaluate(() => mobileApp.modalType), 'GASTO');
        }
        assert.equal(
          await app.evaluate(
            () =>
              Finanzas.state.movimientos.length +
              Finanzas.state.metas.length +
              Finanzas.state.deudas.length,
          ),
          0,
        );
        await page.keyboard.press('Escape');
      }
      await app.evaluate(() => mobileApp.switchTab('inicio'));
    }
    await trigger.click();
    await app.locator(amount).fill('1000');
    await app.locator(concept).fill('   ');
    await app.locator(modal + ' button[type="submit"]').click();
    assert.equal(await app.locator(concept).getAttribute('aria-invalid'), 'true');
    assert.equal(
      await app.locator(concept).evaluate((input) => document.activeElement === input),
      true,
    );
    assert.equal(await app.locator(modal + ' [data-form-feedback]').isVisible(), true);
    await page.screenshot({ path: path.join(output, mode + '-error.png'), fullPage: true });
    await app.locator(concept).fill('Compra 24');
    let releaseWrite;
    const heldWrite = new Promise((resolve) => {
      releaseWrite = resolve;
    });
    const writes = async (route) => {
      if (route.request().method() === 'PATCH') await heldWrite;
      await route.continue();
    };
    await context.route('**/api/storage', writes);
    await app.locator(modal + ' button[type="submit"]').click();
    await app.locator(modal + ' form[aria-busy="true"]').waitFor();
    await app.locator('.app-loading-feedback:not([hidden])').waitFor();
    await page.screenshot({ path: path.join(output, mode + '-cargando.png') });
    if (mobile) await page.touchscreen.tap(2, 2);
    else await page.mouse.click(2, 2);
    assert.equal(await app.locator(modal + ' button[type="submit"]').textContent(), 'Guardando…');
    await page.keyboard.press('Escape');
    assert.equal(
      await app.locator(modal).evaluate((element) => element.classList.contains('hidden')),
      false,
    );
    releaseWrite();
    await app.waitForFunction(
      (selector) => document.querySelector(selector).classList.contains('hidden'),
      modal,
    );
    await context.unroute('**/api/storage', writes);
    assert.equal(
      await app.evaluate(
        () =>
          Finanzas.state.movimientos.filter((movement) => movement.concepto === 'Compra 24').length,
      ),
      1,
    );
    // Nombres con números se escriben y confirman sin restricciones arbitrarias.
    await app.evaluate((isMobile) => (isMobile ? mobileApp : pcApp).openModalNuevaMeta(), mobile);
    await app.locator(mobile ? '#mobMetaNombre' : '#inputMetaNombre').fill('Viaje 2027');
    await app.locator(mobile ? '#mobMetaObjetivo' : '#inputMetaObjetivo').fill('20000');
    await app.locator(mobile ? '#mobMetaAhorrado' : '#inputMetaAhorrado').fill('0');
    const goalModal = mobile ? '#modalMobileNuevaMeta' : '#modalPcNuevaMeta';
    await app.locator(goalModal + ' button[type="submit"]').click();
    await app.waitForFunction(
      (selector) => document.querySelector(selector).classList.contains('hidden'),
      goalModal,
    );
    await page.reload();
    if (mode === 'compact') {
      await page.locator('#mibolsillo-app').waitFor({ state: 'visible' });
      app = await (await page.locator('#mibolsillo-app').elementHandle()).contentFrame();
    }
    await app.waitForFunction(() =>
      window.Finanzas?.state.metas.some((goal) => goal.nombre === 'Viaje 2027'),
    );
    assert.equal(
      await app.evaluate(
        () =>
          Finanzas.state.movimientos.filter((movement) => movement.concepto === 'Compra 24').length,
      ),
      1,
    );
    assert.equal(await app.locator('[data-personal-guide]').count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS ' + mode + ': acciones, foco, validación, guardado ocupado y recarga SQLite');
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
