/** Editor de categorías y consultas personales compartidas por PC/móvil. */
(function () {
  'use strict';
  const filters = {},
    D = () => window.PersonalPlanningDomain;
  const E = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const core = () => window.Finanzas;
  function movements(section) {
    return D().query(core().state, filters[section]);
  }
  function label(section) {
    const f = filters[section];
    if (!f || f.mode === 'ACTUAL') return core().getNombrePeriodo();
    if (f.mode === 'TODOS') return 'todo el historial';
    const r = D().range(f, core().state);
    return `${r.from} a ${r.to}`;
  }
  function report(section = 'reports') {
    const rows = movements(section),
      s = window.PersonalMovementsDomain.calcularResumenPeriodo(rows);
    return {
      ...s,
      rows,
      categories: rows
        .filter((m) => m.tipo === 'GASTO')
        .reduce((map, m) => {
          map[m.categoria] = window.FinanzasDecimal.sum([map[m.categoria] || 0, m.valor]);
          return map;
        }, Object.create(null)),
    };
  }
  function refresh() {
    if (window.mobileApp) window.mobileApp.renderAll();
    else if (typeof pcApp !== 'undefined') {
      pcApp.renderAll();
      if (
        !core()
          .getCategorias()
          .gasto.some((c) => c.id === pcApp.formCategory)
      ) {
        pcApp.formCategory = core().getCategorias().gasto[0].id;
      }
      pcApp.renderCategoryGrid();
    }
  }
  function row(c) {
    return `<div data-plan-row data-id="${E(c.id)}" class="bm-form-grid"><label>Categoría<input data-name required maxlength="100" value="${E(c.nombre)}"></label><label>Gasto mensual previsto COP<input data-limit type="text" inputmode="decimal" data-money-scale="2" min="0" step="0.01" required value="${E(window.FinanzasMoneyInputs.format(c.limite || 0))}"></label><button type="button" data-plan-remove>Quitar categoría</button></div>`;
  }
  let dialog,
    key,
    busy = false;
  function open() {
    if (busy) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'bm-dialog';
      document.body.append(dialog);
      dialog.addEventListener('submit', save);
    }
    if (core()._unconfirmedPersonal?.key === key && dialog.querySelector('form')) {
      dialog.showModal();
      return;
    }
    key = crypto.randomUUID();
    dialog.dataset.period = core().clavePeriodo();
    const limits = core().getLimitesCategorias(),
      plan = D().effective(core().state);
    dialog.innerHTML = `<header><h2>Categorías y presupuesto mensual</h2><button type="button" data-plan-close>Cerrar</button></header><form class="bm-dialog-body"><p>Plan de ${E(core().getNombrePeriodo())}. Se reutiliza en los meses siguientes; cada mes suma únicamente sus gastos reales. Editar este plan no crea gastos.</p><div data-plan-rows>${core()
      .getCategorias()
      .gasto.map((c) => row({ ...c, limite: limits[c.id] }))
      .join(
        '',
      )}</div><button type="button" data-plan-add>Añadir categoría</button><label><input data-plan-sum type="checkbox" ${plan?.sumar !== false ? 'checked' : ''}> Usar la suma de categorías como presupuesto mensual</label><p data-plan-feedback role="alert"></p><footer><button type="button" data-plan-close>Cancelar</button><button type="submit">Guardar plan mensual</button></footer></form>`;
    dialog.showModal();
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const feedback = dialog.querySelector('[data-plan-feedback]');
    try {
      if (dialog.dataset.period !== core().clavePeriodo()) {
        throw new Error('Cambió el mes. Abre otra vez el editor.');
      }
      const categories = [...dialog.querySelectorAll('[data-plan-row]')].map((r) => ({
        id: r.dataset.id,
        nombre: r.querySelector('[data-name]').value,
        limite: window.FinanzasMoneyInputs.number(r.querySelector('[data-limit]').value),
      }));
      D().validate({
        [dialog.dataset.period]: {
          categorias: categories,
          sumar: dialog.querySelector('[data-plan-sum]').checked,
        },
      });
      const signature =
        JSON.stringify(categories) + String(dialog.querySelector('[data-plan-sum]').checked);
      if (core()._unconfirmedPersonal?.key === key && dialog.dataset.signature !== signature) {
        throw new Error(
          'Conserva los valores originales de la operación pendiente o recarga para revisar lo guardado.',
        );
      }
      dialog.dataset.signature = signature;
      busy = true;
      dialog.querySelectorAll('button').forEach((b) => (b.disabled = true));
      feedback.textContent = 'Guardando…';
      const before = core()._personalOperationKey;
      let task;
      try {
        core()._personalOperationKey = key;
        task = core().guardarPlanCategorias(
          categories,
          dialog.querySelector('[data-plan-sum]').checked,
          { expectedPeriod: dialog.dataset.period },
        );
      } finally {
        core()._personalOperationKey = before;
      }
      const result = await task;
      if (result.error) throw new Error(result.error);
      dialog.close();
      refresh();
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      busy = false;
      dialog.querySelectorAll('button').forEach((b) => (b.disabled = false));
    }
  }
  function controls(section) {
    const month = core().clavePeriodo();
    return `<form data-personal-range="${section}" class="personal-range-toolbar" aria-label="Filtrar ${section === 'movements' ? 'movimientos' : 'informes'}"><div class="personal-range-fields"><label>Período<select name="mode"><option value="ACTUAL">Mes seleccionado</option><option value="MES">Otro mes</option><option value="SEMANA">Semana</option><option value="FECHAS">Intervalo de fechas</option><option value="TODOS">Todo el historial</option></select></label><label data-range-for="MES" hidden>Mes<input name="month" type="month" value="${month}"></label><label data-range-for="SEMANA" hidden>Semana<input name="week" type="week"></label><label data-range-for="FECHAS" hidden>Desde<input name="from" type="date"></label><label data-range-for="FECHAS" hidden>Hasta<input name="to" type="date"></label></div><div class="personal-range-actions"><button type="submit">Aplicar filtro</button><button type="button" data-range-export aria-label="Exportar consulta CSV">Exportar CSV</button></div><p role="status" data-range-status></p></form>`;
  }
  function syncCategories() {
    for (const id of ['selectMovCategory', 'mobileSelectCategory']) {
      const input = document.getElementById(id);
      if (!input) continue;
      const current = input.value;
      input.innerHTML =
        '<option value="TODAS">Todas las categorías</option>' +
        core()
          .getCategorias(true)
          .gasto.map((c) => `<option value="${E(c.id)}">${E(c.nombre)}</option>`)
          .join('');
      input.value = [...input.options].some((o) => o.value === current) ? current : 'TODAS';
    }
  }
  function init() {
    syncCategories();
    core().subscribe(syncCategories);
    for (const id of ['planDetailedCategoriesList', 'mobileListCategoriesBudget']) {
      const container = document.getElementById(id);
      if (container) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Editar categorías y valores mensuales';
        button.dataset.planOpen = '';
        container.before(button);
      }
    }
    for (const [id, section] of [
      ['view-movimientos', 'movements'],
      ['view-informes', 'reports'],
    ]) {
      const root = document.getElementById(id);
      if (!root) continue;
      const heading = root.querySelector('.view-top-banner, .view-header');
      if (heading) heading.insertAdjacentHTML('afterend', controls(section));
      else root.insertAdjacentHTML('afterbegin', controls(section));
      const form = root.querySelector('[data-personal-range]');
      form.addEventListener('change', () =>
        form
          .querySelectorAll('[data-range-for]')
          .forEach((label) => (label.hidden = label.dataset.rangeFor !== form.elements.mode.value)),
      );
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        try {
          const f = Object.fromEntries(new FormData(form));
          D().range(f, core().state);
          filters[section] = f;
          refresh();
          form.querySelector('[data-range-status]').textContent =
            movements(section).length + ' movimientos: ' + label(section);
        } catch (error) {
          form.querySelector('[data-range-status]').textContent = error.message;
        }
      });
    }
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-plan-open]')) open();
      if (event.target.closest('[data-plan-close]') && !busy) dialog.close();
      if (event.target.closest('[data-plan-add]') && !busy) {
        dialog
          .querySelector('[data-plan-rows]')
          .insertAdjacentHTML('beforeend', row({ id: crypto.randomUUID(), nombre: '', limite: 0 }));
      }
      if (event.target.closest('[data-plan-remove]') && !busy) {
        event.target.closest('[data-plan-row]').remove();
      }
      const exportButton = event.target.closest('[data-range-export]');
      if (exportButton) {
        const section = exportButton.closest('form').dataset.personalRange;
        const escape = (v) =>
          '"' +
          String(v ?? '')
            .replace(/^[=+@-]/, "' $&")
            .replace(/"/g, '""') +
          '"';
        const csv = [
          ['Fecha', 'Tipo', 'Categoría', 'Concepto', 'Valor COP'],
          ...movements(section).map((m) => [
            m.fecha,
            m.tipo,
            core()
              .getCategorias(true)
              .gasto.find((c) => c.id === m.categoria)?.nombre || m.categoria,
            m.concepto,
            m.valor,
          ]),
        ]
          .map((row) => row.map(escape).join(';'))
          .join('\r\n');
        window.FinanzasExportService.descargarCSV('consulta_personal.csv', csv);
      }
    });
  }
  function resetMovements() {
    delete filters.movements;
    const form = document.querySelector('[data-personal-range="movements"]');
    if (form) {
      form.elements.mode.value = 'ACTUAL';
      form.querySelector('[data-range-status]').textContent = '';
      form.querySelectorAll('[data-range-for]').forEach((el) => (el.hidden = true));
    }
    if (window.mobileApp) {
      mobileApp.filtroTipo = 'TODOS';
      for (const [id, value] of [
        ['mobileInputSearch', ''],
        ['mobileSelectCategory', 'TODAS'],
      ]) {
        const el = document.getElementById(id);
        if (el) el.value = value;
      }
    }
    if (typeof pcApp !== 'undefined') {
      pcApp.currentMovFilter = 'TODOS';
      for (const [id, value] of [
        ['inputMovSearchTable', ''],
        ['selectMovCategory', 'TODAS'],
      ]) {
        const el = document.getElementById(id);
        if (el) el.value = value;
      }
    }
  }
  window.PersonalPlanner = { movements, report, open, resetMovements, label };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
