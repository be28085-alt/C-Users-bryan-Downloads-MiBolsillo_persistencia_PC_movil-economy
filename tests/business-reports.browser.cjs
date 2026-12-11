// Prueba con navegador filtros, informes y presentación de datos empresariales.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..'),
  output = path.join(root, 'tmp', 'business-reports');
fs.mkdirSync(output, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  if (req.url === '/api/auth/session') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ legacyMode: true }));
    return;
  }
  const file = path.resolve(
    root,
    '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname),
  );
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end();
    } else {
      res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      res.end(data);
    }
  });
});
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}),
  });
  try {
    const results = [];
    for (const [name, width, height] of ['desktop.html', 'mobile.html'].flatMap((name) =>
      [320, 375, 390, 768, 1024, 1366, 1920].map((width) => [
        name,
        width,
        width < 500 ? 900 : 1100,
      ]),
    )) {
      const context = await browser.newContext({
        viewport: { width, height },
        acceptDownloads: true,
      });
      context.setDefaultTimeout(10000);
      await context.route('https://**/*', (route) => route.abort());
      await context.addInitScript(() => {
        window.print = () => {
          window.__reportPrinted = true;
        };
      });
      const page = await context.newPage(),
        errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addInitScript(() => {
        const NativeDate = Date;
        window.Date = class extends NativeDate {
          constructor(...args) {
            super(...(args.length ? args : ['2026-11-09T20:00:00.000Z']));
          }
          static now() {
            return new NativeDate('2026-11-09T20:00:00.000Z').getTime();
          }
        };
      });
      await page.goto(`${origin}/${name}?modulo=EMPRESARIAL`);
      await page.addStyleTag({
        content:
          '* { animation: none !important; transition: none !important; } .toast-container { display: none !important; }',
      });
      await page.evaluate(() => {
        const n = Finanzas.state.negocioActivoId;
        Finanzas.state.negocios.find((b) => b.id === n).nombre = 'Panadería del Sol';
        Finanzas.state.ventas = [
          {
            id: 'r1',
            negocioId: n,
            clienteId: 'cli',
            clienteNombre: 'Cliente A',
            saldoPendiente: 1250000,
            montoPagado: 3250000,
            fechaVencimiento: '2026-11-08',
            fecha: '2026-11-09',
            total: 4500000,
            costoTotalVenta: 1700000,
            detalles: [{ cantidad: 100, costoUnitario: 17000 }],
          },
          {
            id: 'r2',
            negocioId: n,
            fecha: '2026-11-01',
            total: 2300000,
            costoTotalVenta: 900000,
            detalles: [{ cantidad: 100, costoUnitario: 9000 }],
          },
          {
            id: 'r3',
            negocioId: n,
            fecha: '2026-10-31',
            total: 5200000,
            costoTotalVenta: 2100000,
            detalles: [{ cantidad: 100, costoUnitario: 21000 }],
          },
          ...['06', '07', '08', '09'].map((m, i) => ({
            id: 'h' + m,
            negocioId: n,
            fecha: `2026-${m}-15`,
            total: 2500000 + i * 450000,
            costoTotalVenta: 1000000 + i * 120000,
            detalles: [],
          })),
        ];
        Finanzas.state.ingresosNegocio = [
          { id: 'i', negocioId: n, fecha: '2026-11-05', monto: 200000 },
        ];
        Finanzas.state.gastosNegocio = [
          { id: 'g1', negocioId: n, fecha: '2026-11-02', monto: 850000, categoria: 'Arriendo' },
          {
            id: 'g2',
            negocioId: n,
            fecha: '2026-11-03',
            monto: 280000,
            categoria: 'Servicios públicos',
          },
          { id: 'g3', negocioId: n, fecha: '2026-11-04', monto: 120000, categoria: 'Transporte' },
          {
            id: 'g4',
            negocioId: n,
            fecha: '2026-11-05',
            monto: 150000,
            categoria: 'Marketing y publicidad',
          },
          { id: 'g5', negocioId: n, fecha: '2026-10-02', monto: 900000, categoria: 'Arriendo' },
        ];
        Finanzas.state.pagosEmpleado = [
          { id: 'pay', negocioId: n, fecha: '2026-11-05', monto: 1000000 },
        ];
        Finanzas.state.clientes = [
          { id: 'cli', negocioId: n, nombre: 'Cliente', saldoPendiente: 1250000 },
        ];
        Finanzas.state.proveedores = [
          { id: 'prov', negocioId: n, nombre: 'Café Hacienda El Retiro', saldoPendiente: 1000000 },
        ];
        Finanzas.state.compras = [
          {
            id: 'edafa30b-5e59-4c83-898a-e05d8f169888',
            negocioId: n,
            proveedorId: 'prov',
            proveedorNombre: 'Café Hacienda El Retiro',
            fecha: '2026-11-09',
            fechaVencimiento: '2026-12-09',
            total: 723520,
            montoPagado: 723520,
            saldoPendiente: 0,
            estado: 'CONFIRMADA',
          },
          {
            id: 'comp-101',
            negocioId: n,
            proveedorId: 'prov',
            proveedorNombre: 'Café Hacienda El Retiro',
            fecha: '2026-11-02',
            fechaVencimiento: '2026-11-08',
            total: 1500000,
            montoPagado: 500000,
            saldoPendiente: 1000000,
            estado: 'CONFIRMADA',
          },
        ];
        Finanzas.guardarEstado();
        if (typeof pcApp !== 'undefined') pcApp.switchView('negocio-informes');
        else mobileApp.switchBusinessTab('informes');
      });
      const report = page.locator('[data-business-report]');
      await report.locator('[data-report-period]').waitFor();
      assert.equal(await report.locator('.br-toolbar [data-report-action="print"]').count(), 1);
      assert.equal(
        await report
          .locator(
            '[data-report-action="csv"], [data-report-action="save-view"], .br-eyebrow, .br-storage-note',
          )
          .count(),
        0,
      );
      assert.equal(await report.locator('.br-header,h1').count(), 0);
      assert.equal(await report.getAttribute('aria-label'), 'Informes de Mi Negocio');
      const values = await Promise.all(
        ['netProfit', 'income', 'expenses', 'salesCount'].map((field) =>
          report.locator(`[data-report-value="${field}"]`).innerText(),
        ),
      );
      assert.deepEqual(values, ['+2.000.000 COP', '7.000.000 COP', '5.000.000 COP', '2']);
      results.push(values);
      assert.equal(await report.locator('svg.br-bars').count(), 1);
      assert.equal(
        await report.locator('[data-report-value="sales"]').innerText(),
        '6.800.000 COP',
      );
      assert.equal(
        await report.locator('[data-report-value="grossProfit"]').innerText(),
        '4.200.000 COP',
      );
      assert.equal(
        await report.locator('[data-report-value="businessExpenses"]').innerText(),
        '1.400.000 COP',
      );
      assert.equal(
        await report.locator('[data-report-value="employeePayments"]').innerText(),
        '1.000.000 COP',
      );
      assert.equal(await report.locator('[data-report-detail="sales"] tbody tr').count(), 2);
      assert.equal(await report.locator('[data-report-detail="expenses"] tbody tr').count(), 5);
      await report.locator('[data-report-period]').selectOption('PERSONALIZADO');
      await report.locator('[data-report-from]').fill('2026-11-03');
      await report.locator('[data-report-to]').fill('2026-11-05');
      await report.locator('[data-report-action="range"]').click();
      assert.equal(
        await report.locator('[data-report-value="netProfit"]').innerText(),
        '-1.350.000 COP',
      );
      assert.equal(await report.locator('[data-report-detail="expenses"] tbody tr').count(), 4);
      assert.equal(
        await report
          .locator('[data-report-detail="sales"]')
          .getByText('No hay registros en el período seleccionado.')
          .count(),
        1,
      );
      await report.locator('[data-report-from]').fill('2026-11-10');
      await report.locator('[data-report-action="range"]').click();
      assert.match(await report.locator('.br-feedback').innerText(), /Desde/);
      assert.equal(
        await report.locator('[data-report-value="netProfit"]').innerText(),
        '-1.350.000 COP',
      );
      const customCSV = await report.evaluate((root) =>
        BusinessReportsView.csv(
          BusinessReportsDomain.build(Finanzas.state, Finanzas.state.negocioActivoId, {
            period: root.dataset.reportPeriod,
            from: root.dataset.reportFrom,
            to: root.dataset.reportTo,
          }),
        ),
      );
      assert.match(customCSV, /"Desde";"2026-11-03"/);
      assert.match(customCSV, /"Utilidad neta";"-1350000.00"/);
      await report.locator('[data-report-period]').selectOption('MES_ACTUAL');
      assert.equal(await report.locator('.br-results tr').count(), 7);
      await report.locator('[data-report-tab="purchases"]').click();
      await page.evaluate(() => Finanzas._navigationTail);
      assert.equal(
        await report
          .locator('[data-report-detail="suppliers"] [data-report-contact-id="prov"]')
          .count(),
        1,
      );
      assert.match(
        await report.locator('[data-report-detail="suppliers"]').innerText(),
        /Café Hacienda El Retiro/,
      );
      assert.equal(await report.locator('[data-report-detail="purchases"] tbody tr').count(), 2);
      assert.match(
        await report.locator('[data-report-panel="purchases"]').innerText(),
        /2\.223\.520 COP/,
      );
      assert.match(
        await report.locator('[data-report-panel="purchases"]').innerText(),
        /CMP-EDAFA30B/,
      );
      await report
        .locator('[data-report-detail="purchases"] [data-report-record="detail"]')
        .first()
        .click();
      await page
        .locator('.bm-dialog[open]')
        .getByRole('heading', { name: 'Consultar registro' })
        .waitFor();
      await page.locator('.bm-dialog[open] [data-bm="close"]').first().click();
      await report
        .locator('[data-report-detail="purchases"] [data-report-record="cancel"]')
        .first()
        .click();
      await page
        .locator('.bm-dialog[open]')
        .getByRole('heading', { name: 'Anular operación' })
        .waitFor();
      assert.equal(await page.locator('.bm-dialog[open] [name="motivo"]').count(), 1);
      await page.locator('.bm-dialog[open] [data-bm="close"]').first().click();
      if (
        (name === 'desktop.html' && width === 1366) ||
        (name === 'mobile.html' && width === 390)
      ) {
        await report
          .locator(
            '[data-report-detail="purchases"] [data-report-record="payment"][data-id="comp-101"]',
          )
          .click();
        const dialog = page.locator('.bm-dialog[open]');
        await dialog.locator('[name="monto"]').fill('100000');
        await dialog.locator('[name="fecha"]').fill('2026-11-09');
        await dialog.locator('button[type="submit"]').evaluate((button) => {
          button.click();
          button.click();
        });
        await page.waitForFunction(() => !document.querySelector('.bm-dialog')?.open);
        assert.equal(
          await page.evaluate(
            () => Finanzas.state.compras.find((r) => r.id === 'comp-101').saldoPendiente,
          ),
          900000,
        );
        assert.equal(
          await page.evaluate(
            () => Finanzas.state.pagosCompra.filter((r) => r.compraId === 'comp-101').length,
          ),
          1,
        );
      }
      // Existing saved report preferences remain readable after removing the UI action.
      await page.evaluate(async () =>
        Finanzas.getBusinessService().execute('saveReportPreferences', {
          version: 1,
          period: 'MES_ACTUAL',
          section: 'purchases',
        }),
      );
      await page.reload();
      await page.evaluate(() => {
        if (typeof pcApp !== 'undefined') pcApp.switchView('negocio-informes');
        else mobileApp.switchBusinessTab('informes');
      });
      assert.equal(
        await report.locator('[data-report-tab="purchases"]').getAttribute('aria-selected'),
        'true',
      );
      assert.equal(await report.locator('[data-report-period]').inputValue(), 'MES_ACTUAL');
      const sibling = await context.newPage();
      await sibling.goto(
        `${origin}/${name === 'desktop.html' ? 'mobile.html' : 'desktop.html'}?modulo=EMPRESARIAL`,
      );
      await sibling.evaluate(() => {
        if (typeof pcApp !== 'undefined') pcApp.switchView('negocio-informes');
        else mobileApp.switchBusinessTab('informes');
      });
      assert.equal(
        await sibling.locator('[data-report-tab="purchases"]').getAttribute('aria-selected'),
        'true',
      );
      await sibling.close();
      await report.locator('[data-report-tab="overview"]').click();
      await page.evaluate(() => Finanzas._navigationTail);
      const dataBefore = await page.evaluate(() => JSON.stringify(Finanzas.state));
      await page.screenshot({ path: path.join(output, `${width}-overview.png`) });
      await report.locator('summary').click();
      assert.equal(await report.locator('.br-monthly-data tr').count(), 7);
      await report.locator('summary').click();
      await report.locator('[data-report-period]').selectOption('MES_ANTERIOR');
      assert.equal(
        await report.locator('[data-report-value="income"]').innerText(),
        '5.200.000 COP',
      );
      const csv = await page.evaluate(() =>
        BusinessReportsView.csv(
          BusinessReportsDomain.build(Finanzas.state, Finanzas.state.negocioActivoId, {
            period: 'MES_ANTERIOR',
          }),
        ),
      );
      assert.match(csv, /"Ingresos totales";"5200000.00"/);
      await report.locator('[data-report-action="print"]').click();
      const pdfDialog = page.locator('.monthly-pdf-dialog[open]');
      await pdfDialog.waitFor();
      assert.equal(await pdfDialog.locator('[name="month"]').inputValue(), '2026-10');
      await pdfDialog.locator('[name="section"]').selectOption('sales');
      const downloadPromise = page.waitForEvent('download');
      await pdfDialog.locator('[type="submit"]').click();
      const download = await downloadPromise;
      const pdfPath = path.join(output, 'monthly-sales-' + name + '-' + width + '.pdf');
      await download.saveAs(pdfPath);
      const pdfText = fs.readFileSync(pdfPath).toString('latin1');
      assert.match(pdfText, /octubre de 2026/);
      assert.match(pdfText, /2026-10-31/);
      assert.match(pdfText, /5\.200\.000/);
      assert.doesNotMatch(
        pdfText,
        /2026-11-09|Detalle de gastos y pagos al personal|Evolución mensual/,
      );
      await page.waitForFunction(() =>
        document.querySelector('[data-pdf-status]').textContent.includes('solicitada'),
      );
      assert.equal(await pdfDialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true);
      await pdfDialog.screenshot({
        path: path.join(output, 'monthly-dialog-' + name + '-' + width + '.png'),
      });
      await pdfDialog.locator('[name="month"]').fill('2026-11');
      await pdfDialog.locator('[name="section"]').selectOption('overview');
      const summaryPromise = page.waitForEvent('download');
      await pdfDialog.locator('[type="submit"]').click();
      const summaryDownload = await summaryPromise;
      const summaryPath = path.join(output, 'monthly-summary-' + name + '-' + width + '.pdf');
      await summaryDownload.saveAs(summaryPath);
      const summaryText = fs.readFileSync(summaryPath).toString('latin1');
      assert.match(summaryText, /noviembre de 2026/);
      assert.match(summaryText, /7\.000\.000/);
      assert.match(summaryText, /5\.000\.000/);
      assert.doesNotMatch(summaryText, /octubre de 2026|2026-10-31/);
      await pdfDialog.locator('[data-pdf-close]').click();
      if (width === 320) {
        await page.evaluate(() => {
          window.Capacitor = {
            isNativePlatform: () => true,
            registerPlugin: () => ({
              savePDF: async () => {
                throw new Error('Fallo nativo simulado');
              },
            }),
          };
        });
        await report.locator('[data-report-action="print"]').click();
        await pdfDialog.locator('[type="submit"]').click();
        await page.waitForFunction(
          () => document.querySelector('[data-pdf-status]').textContent === 'Fallo nativo simulado',
        );
        assert.equal(await pdfDialog.locator('[type="submit"]').isEnabled(), true);
        await pdfDialog.locator('[data-pdf-close]').click();
        await page.evaluate(() => {
          delete window.Capacitor;
        });
      }

      await report.locator('[data-report-period]').selectOption('MES_ACTUAL');
      assert.equal(await page.evaluate(() => JSON.stringify(Finanzas.state)), dataBefore);
      await report.locator('.br-detail-grid').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `${width}-breakdown.png`) });
      await report.locator('[data-report-tab="sales"]').click();
      await page.evaluate(() => Finanzas._navigationTail);
      assert.equal(
        await report
          .locator('[data-report-detail="customers"] [data-report-contact-id="cli"]')
          .count(),
        1,
      );
      await report.locator('[data-report-detail="sales"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, `${name}-${width}-sales-detail.png`) });
      for (const key of [
        'overview',
        'sales',
        'expenses',
        'purchases',
        'balances',
        'operations',
        'cash',
      ]) {
        await report.locator(`[data-report-tab="${key}"]`).click();
        await page.evaluate(() => Finanzas._navigationTail);
        await report.locator(`[data-report-panel="${key}"]`).waitFor({ state: 'visible' });
        assert.equal(await report.locator(`[data-report-panel="${key}"]`).isVisible(), true);
        assert.ok(
          await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
          `${name} ${width} ${key} overflow`,
        );
      }
      await report.locator('[data-report-tab="purchases"]').click();
      await page.evaluate(() => Finanzas._navigationTail);
      await page.screenshot({ path: path.join(output, `${name}-${width}-purchases.png`) });
      const layout = await report.evaluate((el) => ({
        width: el.clientWidth,
        scroll: el.scrollWidth,
        overflowing: [...el.querySelectorAll('*')]
          .filter(
            (child) =>
              child.getBoundingClientRect().right > el.getBoundingClientRect().right + 2 &&
              !child.closest('.br-table-wrap'),
          )
          .map((child) => ({
            tag: child.tagName,
            cls: child.className,
            width: child.getBoundingClientRect().width,
            text: child.textContent.slice(0, 50),
          }))
          .slice(0, 10),
      }));
      assert.ok(
        layout.scroll <= layout.width + 2,
        `${name} ${width}: report overflow ${JSON.stringify(layout)}`,
      );
      assert.ok(
        await report.evaluate((el) => el.getBoundingClientRect().right <= innerWidth + 2),
        `${width}: report must fit viewport`,
      );
      await page.evaluate(() => BusinessUI.navigate('management', 'payables'));
      const management = page.locator('[data-business-section="management"]');
      assert.equal(await management.locator('.bm-header,.bm-location,h1').count(), 0);
      assert.equal(await management.locator('[data-tab="business"]').isVisible(), true);
      await page.locator('[data-business-section="management"] [data-bm="report"]').click();
      await report.locator('[data-report-tab="balances"][aria-selected="true"]').waitFor();
      assert.equal(
        await report.locator('[data-report-tab="balances"]').getAttribute('aria-selected'),
        'true',
      );
      const previousPersonal = await page.evaluate(() =>
        JSON.stringify(Finanzas.state.movimientos),
      );
      await page.evaluate(() => {
        if (typeof pcApp !== 'undefined') pcApp.setModulo('PERSONAL', 'informes');
        else mobileApp.setModulo('PERSONAL', 'informes');
      });
      assert.equal(
        await page.evaluate(() => JSON.stringify(Finanzas.state.movimientos)),
        previousPersonal,
      );
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        `PASS ${name} ${width}px: indicators, offline charts, periods, internal CSV compatibility, monthly PDF, state isolation, responsive layout`,
      );
    }
    assert.ok(results.every((values) => JSON.stringify(values) === JSON.stringify(results[0])));
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
