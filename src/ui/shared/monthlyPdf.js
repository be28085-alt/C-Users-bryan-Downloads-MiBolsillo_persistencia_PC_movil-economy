/** Informes mensuales compartidos. Solo consulta datos; nunca publica escrituras. */
(function () {
  'use strict';
  const personalSections = {
    summary: 'Resumen y movimientos',
    income: 'Ingresos',
    expenses: 'Gastos',
  };
  const escape = (value) => window.FinanzasSecurity.escapeHTML(String(value));
  let dialog,
    context,
    busy = false;
  function monthRange(month) {
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      Number(month.slice(0, 4)) < 1900 ||
      Number(month.slice(0, 4)) > 9998
    ) {
      throw new Error('Selecciona un mes válido.');
    }
    const [year, number] = month.split('-').map(Number);
    const days = new Date(year, number, 0).getDate();
    return {
      from: month + '-01',
      to: month + '-' + days,
      label: new Date(year, number - 1, 1).toLocaleDateString('es-CO', {
        month: 'long',
        year: 'numeric',
      }),
    };
  }
  function personalReport(state, month, section) {
    if (!Object.hasOwn(personalSections, section)) {
      throw new Error('Selecciona el contenido del informe.');
    }
    const rows = window.PersonalMovementsDomain.getMovimientos(
      state.movimientos,
      Number(month.slice(0, 4)),
      Number(month.slice(5)) - 1,
    ).filter(
      (row) => section === 'summary' || row.tipo === (section === 'income' ? 'INGRESO' : 'GASTO'),
    );
    const totals = window.PersonalMovementsDomain.calcularResumenPeriodo(rows);
    const money = (value) => window.FinanzasFormatters.formatCOP(value);
    return [
      { text: 'Finanzas Personales · ' + personalSections[section], bold: true },
      {
        text: `Ingresos: ${money(totals.ingresos)} | Gastos: ${money(totals.gastos)} | Balance del mes: ${money(totals.balance)}`,
      },
      { text: 'Fecha | Tipo | Categoría | Concepto | Valor COP', bold: true },
      ...rows.map((row) => ({
        text: `${row.fecha} | ${row.tipo} | ${row.categoria} | ${row.concepto || ''} | ${money(row.valor)}`,
      })),
      ...(!rows.length ? [{ text: 'Sin movimientos en este mes.' }] : []),
    ];
  }
  function businessReport(state, businessId, month, section) {
    const range = monthRange(month);
    const sections = window.BusinessReportPreferences.sections;
    if (!Object.hasOwn(sections, section)) throw new Error('Selecciona el contenido del informe.');
    const model = window.BusinessReportsDomain.build(state, businessId, {
      period: 'PERSONALIZADO',
      ...range,
    });
    const documentCopy = new DOMParser().parseFromString(
      window.BusinessReportsView.printDocument(model),
      'text/html',
    );
    const panel = documentCopy.querySelector(`#br-panel-${section}`);
    if (!panel) throw new Error('El contenido del informe no está disponible.');
    // El gráfico de seis meses sirve en pantalla; el archivo respeta un único mes.
    panel
      .querySelectorAll('svg,button,script,style,.br-chart-grid')
      .forEach((element) => element.remove());
    const lines = [
      { text: `${model.business.name} · ${sections[section]}`, bold: true },
      {
        text: 'Operaciones del mes elegido. Las cuentas pendientes, inventario y saldos actuales se consultan a la fecha de emisión; no son un cierre histórico.',
      },
    ];
    for (const element of panel.querySelectorAll(
      'h2,h3,h4,p,tr,li,.br-kpi,.br-summary-grid > div,.br-summary-grid > article',
    )) {
      const text = element.matches('tr,.br-kpi,.br-summary-grid > div,.br-summary-grid > article')
        ? [...element.children].map((cell) => cell.textContent.trim()).join(' | ')
        : element.textContent.trim();
      if (text) lines.push({ text, bold: /^H[234]$/.test(element.tagName) });
    }
    return lines;
  }
  /** Conserva el detalle de la tabla consultada, filtrando sus registros fechados. */
  function tableReport(state, options) {
    const table = options.table;
    if (!table) throw new Error('Vuelve a abrir el informe desde la tabla que quieres descargar.');
    const range = monthRange(options.month);
    let items = table.items;
    if (table.kind === 'profit') {
      const rows = window.BusinessProductionUI.profits({
        products: state.productos.filter(
          (row) => row.negocioId === options.businessId && table.ids.includes(row.id),
        ),
        sales: state.ventas.filter((row) => row.negocioId === options.businessId),
        report: { range },
      });
      items = rows.map((row) => ({
        cells: [
          row.nombre,
          row.stock,
          row.sold,
          window.BusinessNumbers.formatMoney(row.revenue),
          window.BusinessNumbers.formatMoney(row.cost),
          window.BusinessNumbers.formatMoney(row.gain),
          row.margin === null ? '—' : row.margin + '%',
          Number(row.gain) < 0 ? 'Pérdida' : Number(row.revenue) > 0 ? 'Rentable' : 'Sin ventas',
        ],
      }));
    } else
      items = items.filter((row) => !row.date || (row.date >= range.from && row.date <= range.to));
    return [
      { text: table.title, bold: true },
      {
        text: 'Los registros con fecha corresponden al mes elegido. El catálogo, recetas, costos estimados, existencias y saldos sin fecha son una consulta actual al abrir el formulario, no un cierre histórico.',
      },
      { text: table.columns.join(' | '), bold: true },
      ...items.map((row) => ({ text: row.cells.join(' | ') })),
      ...(!items.length ? [{ text: 'Sin registros en este mes.' }] : []),
    ];
  }
  /** Crea bytes del mes y contenido pedidos, con el negocio capturado al abrir. */
  function create(state, options) {
    const range = monthRange(options.month);
    const lines =
      options.scope === 'business' && options.section === 'table'
        ? tableReport(state, options)
        : options.scope === 'business'
          ? businessReport(state, options.businessId, options.month, options.section)
          : personalReport(state, options.month, options.section);
    const title = options.scope === 'business' ? 'Informe de Mi Negocio' : 'Informe personal';
    return window.InvoiceExports.pdf({}, { report: { title, subtitle: range.label, lines } });
  }
  function ensureDialog() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.className = 'monthly-pdf-dialog';
    dialog.setAttribute('aria-labelledby', 'monthly-pdf-title');
    dialog.innerHTML = `<form><h2 id="monthly-pdf-title">Descargar informe PDF</h2><p data-pdf-scope></p><label>Mes del informe<input name="month" type="month" min="1900-01" max="9998-12" required></label><label>Contenido<select name="section" required></select></label><p>El PDF incluye únicamente el mes y contenido elegidos. Es un informe de consulta, no una copia para restaurar datos.</p><p data-pdf-status role="status" aria-live="polite"></p><div class="monthly-pdf-actions"><button type="button" data-pdf-close>Cerrar</button><button type="submit">Descargar PDF</button></div></form>`;
    document.body.appendChild(dialog);
    dialog.querySelector('[data-pdf-close]').onclick = () => {
      if (!busy) dialog.close();
    };
    dialog.addEventListener('cancel', (event) => {
      if (busy) event.preventDefault();
    });
    dialog.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      const controls = [...dialog.querySelectorAll('button,input,select')];
      const status = dialog.querySelector('[data-pdf-status]');
      busy = true;
      controls.forEach((control) => {
        control.disabled = true;
      });
      dialog.setAttribute('aria-busy', 'true');
      status.textContent = 'Generando y guardando PDF…';
      try {
        if (
          context.scope === 'business' &&
          context.businessId !== window.Finanzas.state.negocioActivoId
        ) {
          throw new Error('Cambió el negocio activo. Cierra este formulario y vuelve a abrirlo.');
        }
        const options = {
          ...context,
          month: dialog.querySelector('[name="month"]').value,
          section: dialog.querySelector('[name="section"]').value,
        };
        const bytes = create(window.Finanzas.state, options);
        const result = await window.PdfDownload.save(
          bytes,
          `MiBolsillo-${options.businessId || 'personal'}-${options.section}-${options.month}.pdf`,
        );
        status.textContent = result.message;
      } catch (error) {
        status.textContent = error.message || 'No se guardó el PDF. Puedes reintentar.';
      } finally {
        busy = false;
        controls.forEach((control) => {
          control.disabled = false;
        });
        dialog.removeAttribute('aria-busy');
      }
    });
  }
  function open(options = {}) {
    ensureDialog();
    if (busy) return;
    const state = window.Finanzas.state;
    const scope = options.scope || (state.moduloActivo === 'EMPRESARIAL' ? 'business' : 'personal');
    context = {
      scope,
      businessId: scope === 'business' ? state.negocioActivoId : null,
      table: options.table,
    };
    const sections =
      scope === 'business'
        ? {
            ...(options.table ? { table: options.table.title } : {}),
            ...window.BusinessReportPreferences.sections,
          }
        : personalSections;
    dialog.querySelector('[name="section"]').innerHTML = Object.entries(sections)
      .map(([id, label]) => `<option value="${id}">${escape(label)}</option>`)
      .join('');
    dialog.querySelector('[name="section"]').value = Object.hasOwn(sections, options.section)
      ? options.section
      : Object.keys(sections)[0];
    dialog.querySelector('[name="month"]').value =
      options.month || `${state.periodoAnio}-${String(state.periodoMes + 1).padStart(2, '0')}`;
    dialog.querySelector('[data-pdf-scope]').textContent =
      scope === 'business'
        ? `Mi Negocio · ${window.Finanzas.getNegocioActivo()?.nombre || 'Selecciona un negocio'}`
        : 'Finanzas Personales';
    dialog.querySelector('[data-pdf-status]').textContent = '';
    if (!dialog.open) dialog.showModal();
  }
  window.MonthlyPdf = { open, create, monthRange };
})();
