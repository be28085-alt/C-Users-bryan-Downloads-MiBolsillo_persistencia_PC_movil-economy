/**
 * ============================================================================
 * PROYECTO: MiBolsillo · Control de Finanzas Personales
 * ARCHIVO: desktop.js
 * ROL: Controlador Exclusivo para la Versión de Escritorio (PC)
 * ============================================================================
 */

/* exported pcApp */
class DesktopApp {
  constructor() {
    this.ui = window.MiBolsilloUiShared || null;
    this._pendingForms = new Set();
    for (const name of [
      'handleGuardarMovimientoForm',
      'handleQuickMovementSubmit',
      'handleNuevaMetaSubmit',
      'handleAporteMetaSubmit',
      'handleNuevaDeudaSubmit',
      'handleAbonoDeudaSubmit',
      'handlePresupuestoSubmit',
      'handlePerfilSubmit',
    ]) {
      const handler = this[name];
      if (typeof handler !== 'function') continue;
      this[name] = window.FinanzasForms.wrap(this, name, handler);
    }
    this.currentView = 'inicio';
    this.currentMovFilter = 'TODOS';
    this.formType = 'GASTO';
    this.formCategory = 'Alimentación';
    this.modalQuickType = 'GASTO';

    // Estados y filtros del módulo empresarial
    this.filtroPeriodoReportes = 'MES_ACTUAL';

    // Instancias de Chart.js
    this.chartDashboard = null;
    this.chartInformesBars = null;
    this.chartInformesDonut = null;

    // Inicializar al cargar el DOM
    document.addEventListener('DOMContentLoaded', () => this.init());
  }

  async init() {
    if (this.ui && typeof this.ui.subscribeToStore === 'function') {
      this.ui.subscribeToStore(() => this.renderAll());
    } else {
      Finanzas.subscribe(() => this.renderAll());
    }

    if (this.ui && typeof this.ui.bindDocumentAction === 'function') {
      this.ui.bindDocumentAction(document, '[data-pc-action]', (event, button) =>
        this.handleDynamicAction(event, button),
      );
    } else {
      document.addEventListener('click', (event) => this.handleDynamicAction(event));
    }
    configurarEntradasMonetarias();

    // Configurar fechas por defecto en inputs
    const hoyStr = obtenerFechaHoyISO();
    if (this.ui && typeof this.ui.applyDateDefaults === 'function') {
      this.ui.applyDateDefaults(
        [
          'regInputFecha',
          'modalQuickFecha',
          'modalCompraFecha',
          'modalVentaFecha',
          'modalProdFecha',
          'modalAbonoFecha',
          'modalEmpFecha',
          'modalPagoNomFecha',
          'modalGastoNegFecha',
        ],
        hoyStr,
      );
    } else {
      const inputFecha = document.getElementById('regInputFecha');
      if (inputFecha) inputFecha.value = hoyStr;
      const inputQuickFecha = document.getElementById('modalQuickFecha');
      if (inputQuickFecha) inputQuickFecha.value = hoyStr;

      [
        'modalCompraFecha',
        'modalVentaFecha',
        'modalProdFecha',
        'modalAbonoFecha',
        'modalEmpFecha',
        'modalPagoNomFecha',
        'modalGastoNegFecha',
      ].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = hoyStr;
      });
    }

    // Renderizar categorías del formulario de registro
    this.renderCategoryGrid();
    this.updateLiveImpact();

    // Leer la preferencia confirmada sin reescribirla al abrir o desde otra pestaña.
    const { route: initial, restore } = window.NavigationMemory.initial();

    // Renderizar toda la interfaz
    this.renderAll();
    await this.switchView(initial.vista, { ...initial, restore });

    // Atajo de teclado: Ctrl + K para enfocar búsqueda
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        const searchInput = document.getElementById('pcGlobalSearch');
        if (searchInput) searchInput.focus();
      }
    });
  }

  handleDynamicAction(event, resolvedButton = null) {
    const button =
      resolvedButton || (event && event.target ? event.target.closest('[data-pc-action]') : null);
    if (!button) return;

    if (
      this.ui &&
      typeof this.ui.dispatchCommonAction === 'function' &&
      this.ui.dispatchCommonAction(this, button)
    ) {
      return;
    }

    const { pcAction, recordId, recordName, categoryId } = button.dataset;
    switch (pcAction) {
      case 'delete-movement':
        this.eliminarMovimiento(recordId);
        break;
      case 'select-category':
        this.selectCategory(categoryId);
        break;
      case 'contribute-goal':
        this.openModalAportarMeta(recordId, recordName);
        break;
      case 'delete-goal':
        this.eliminarMeta(recordId);
        break;
      case 'pay-debt':
        this.openModalAbonarDeuda(recordId, recordName);
        break;
      case 'delete-debt':
        this.eliminarDeuda(recordId);
        break;
      default:
        break;
    }
  }

  // ==========================================================================
  // NAVEGACIÓN Y CAMBIO DE PANTALLA
  // ==========================================================================
  // ==========================================================================
  // NAVEGACIÓN Y CONMUTACIÓN DE MÓDULOS
  // ==========================================================================

  async setModulo(modulo, targetView = null) {
    return this.switchView(
      targetView || (modulo === 'EMPRESARIAL' ? 'negocio-dashboard' : 'inicio'),
      { modulo },
    );
  }

  actualizarModuloVisual(modulo) {
    this.currentModule = modulo;
    const isEmpresarial = modulo === 'EMPRESARIAL';
    document.body.classList.toggle('bm-business-mode', isEmpresarial);
    document.querySelectorAll('a[href*="mobile.html"]').forEach((a) => {
      a.href = `mobile.html${isEmpresarial ? '?modulo=EMPRESARIAL' : ''}`;
    });
    const navPersonal = document.getElementById('navPersonal');
    const navEmpresarial = document.getElementById('navEmpresarial');
    const pillPersonal = document.getElementById('pillModoPersonal');
    const pillEmpresarial = document.getElementById('pillModoEmpresarial');
    const brandTitle = document.getElementById('sidebarBrandTitle');
    const brandSub = document.getElementById('sidebarBrandSubtitle');
    const brandIcon = document.getElementById('sidebarBrandIcon');
    const businessQuickAction = document.getElementById('btnPcBusinessQuick');

    if (businessQuickAction) businessQuickAction.style.display = isEmpresarial ? '' : 'none';

    if (navPersonal && navEmpresarial) {
      navPersonal.style.display = isEmpresarial ? 'none' : 'block';
      navEmpresarial.style.display = isEmpresarial ? 'block' : 'none';
    }

    if (pillPersonal && pillEmpresarial) {
      if (isEmpresarial) {
        pillPersonal.classList.remove('active');
        pillEmpresarial.classList.add('active');
      } else {
        pillPersonal.classList.add('active');
        pillEmpresarial.classList.remove('active');
      }
    }

    if (brandTitle && brandSub && brandIcon) {
      if (isEmpresarial) {
        brandTitle.textContent = 'Mi Negocio';
        brandSub.textContent = 'Gestión empresarial';
        brandIcon.textContent = '🏢';
      } else {
        brandTitle.textContent = 'mi dinero';
        brandSub.textContent = 'Finanzas personales';
        brandIcon.textContent = '❖';
      }
    }
  }

  async switchView(viewId, options = {}) {
    if (viewId === 'negocio-movimientos') viewId = 'negocio-gastos';
    // Old links keep working after purchases and suppliers move into the
    // inventory workflow and the reports directory.
    if (viewId === 'negocio-proveedores' && window.BusinessReportsView) {
      return window.BusinessReportsView.openSection('purchases');
    }
    if (viewId === 'negocio-compras') viewId = 'negocio-inventario';
    const route = window.NavigationMemory.destination(
      viewId,
      options.modulo || this.currentModule || Finanzas.getModuloActivo(),
      options,
    );
    if (!options.restore) {
      const result = await window.NavigationMemory.save(route);
      if (result?.error) return result;
    }
    window.NavigationMemory.apply(route);
    this.currentView = viewId;

    const esEmpresarial =
      viewId.startsWith('negocio-') || (viewId === 'perfil' && route.modulo === 'EMPRESARIAL');
    this.actualizarModuloVisual(esEmpresarial ? 'EMPRESARIAL' : 'PERSONAL');

    // Actualizar botones de navegación en sidebar
    document.querySelectorAll('.nav-item-btn').forEach((btn) => {
      if (btn.getAttribute('data-view') === viewId) {
        btn.classList.add('active');
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.classList.remove('active');
        btn.removeAttribute('aria-current');
      }
    });

    // Actualizar secciones de vista
    document.querySelectorAll('.pc-view').forEach((view) => {
      view.classList.remove('active');
    });

    const target = document.getElementById(`view-${viewId}`);
    if (target) {
      target.classList.add('active');
    }

    // Actualizar breadcrumb superior
    const breadcrumbMap = {
      inicio: 'Balance general',
      movimientos: 'Historial de movimientos',
      registrar: 'Registrar nuevo movimiento',
      plan: 'Mi plan · Control presupuestal',
      metas: 'Metas de ahorro',
      deudas: 'Deudas y obligaciones',
      informes: 'Informes y analítica',
      perfil: 'Tu espacio · Perfil y ajustes',
      'negocio-dashboard': 'Inicio',
      'negocio-inventario': 'Inventario del negocio',
      'negocio-movimientos': 'Movimientos del negocio',
      'negocio-ventas': 'Ventas & Facturación',
      'negocio-informes': 'Informes del negocio',
      'negocio-productos': 'Productos y utilidad',
      'negocio-caja': 'Caja / flujo de efectivo',
      'negocio-gastos': 'Gastos del negocio',
      'negocio-gestion': 'Gestión del negocio',
      'negocio-papelera': 'Papelera de Mi Negocio',
    };
    const spaceLabel = document.querySelector('.page-breadcrumb > span:first-child');
    if (spaceLabel) spaceLabel.textContent = esEmpresarial ? 'Mi Negocio' : 'Finanzas personales';
    const titleEl = document.getElementById('lblBreadcrumbTitle');
    if (titleEl) titleEl.textContent = breadcrumbMap[viewId] || 'Gestor Financiero';

    // Si entra a inicio o informes, actualizar gráficos correspondientes
    if (viewId === 'inicio') {
      setTimeout(() => this.renderDashboardChart(), 50);
    } else if (viewId === 'informes') {
      setTimeout(() => this.renderInformesCharts(), 50);
    } else if (viewId === 'registrar') {
      this.updateLiveImpact();
    } else if (esEmpresarial) {
      this.renderBusinessModule();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    return { ok: true };
  }

  // ==========================================================================
  // RENDERIZADO GLOBAL
  // ==========================================================================
  renderAll() {
    window.PersonalExperience?.render(this, false);
    this.renderUserMeta();
    this.renderKPIs();
    this.renderDashboardAlerts();
    this.renderDashboardMovements();
    this.renderDashboardMetas();
    this.renderDashboardBudgetBreakdown();
    this.renderMovimientos();
    this.renderPlanView();
    this.renderMetasView();
    this.renderDeudasView();
    this.renderInformesView();
    this.renderPerfilView();

    // Renderizar módulo empresarial (siempre actualizado)
    this.renderBusinessModule();

    // Actualizar gráficos si están visibles
    if (this.currentView === 'inicio') {
      this.renderDashboardChart();
    } else if (this.currentView === 'informes') {
      this.renderInformesCharts();
    }
  }

  // Metadatos de usuario
  renderUserMeta() {
    const u = Finanzas.state.usuario;
    const nameEl = document.getElementById('lblDashboardUser');
    if (nameEl) nameEl.textContent = u.nombre.split(' ')[0] || 'Usuario';
    const sideName = document.getElementById('sidebarUserName');
    const sideEmail = document.getElementById('sidebarUserEmail');
    if (sideEmail) sideEmail.textContent = u.email || '';
    if (sideName) sideName.textContent = u.nombre;
    const sideAvatar = document.getElementById('sidebarAvatar');
    if (sideAvatar) sideAvatar.textContent = u.iniciales;
  }

  // ==========================================================================
  // TARJETAS KPI SUPERIORES (DISTINCIÓN MENSUAL VS GLOBAL)
  // ==========================================================================
  renderKPIs() {
    const isHidden = Finanzas.state.saldoOculto;

    // Saldo Total Disponible: GLOBAL (saldoInicial + Σ ingresos - Σ gastos)
    const saldoTotal = Finanzas.calcSaldoTotal();

    // Ingresos y Gastos: DEL PERÍODO SELECCIONADO
    const ingresos = Finanzas.calcTotalIngresos();
    const gastos = Finanzas.calcTotalGastos();
    const balance = Finanzas.calcBalanceNeto();
    const budgetStatus = Finanzas.calcPresupuestoStatus();

    // Etiqueta del período actual en Inicio
    const elMonth = document.getElementById('lblDashboardMonth');
    if (elMonth) {
      elMonth.textContent = Finanzas.getNombrePeriodo();
    }

    // Saldo Total (Global)
    const elSaldo = document.getElementById('kpiSaldoTotal');
    if (elSaldo) {
      elSaldo.textContent = isHidden ? '•••••••• COP' : formatCOP(saldoTotal);
    }

    // Ingresos (Período)
    const elIngresos = document.getElementById('kpiIngresos');
    if (elIngresos) {
      elIngresos.textContent = isHidden ? '•••••••• COP' : `+${formatCOP(ingresos)}`;
    }

    // Gastos (Período)
    const elGastos = document.getElementById('kpiGastos');
    if (elGastos) {
      elGastos.textContent = isHidden ? '•••••••• COP' : `-${formatCOP(gastos)}`;
    }

    // Badge porcentaje de presupuesto en Inicio
    const elPresBadge = document.getElementById('kpiPorcentajePresupuestoBadge');
    if (elPresBadge) {
      elPresBadge.textContent = `${budgetStatus.porcentajeReal}% del presupuesto`;
    }

    // Badge balance neto en tarjeta de gráfico
    const elBadgeBal = document.getElementById('badgeBalanceNeto');
    if (elBadgeBal) {
      elBadgeBal.textContent = `Balance del período: ${formatCOP(balance, true)}`;
      elBadgeBal.className = balance >= 0 ? 'kpi-sub-badge green' : 'kpi-sub-badge red';
    }

    // Presupuesto card en Inicio
    const lblSub = document.getElementById('lblBudgetSubtitle');
    if (lblSub) lblSub.textContent = `${formatCOP(gastos)} / ${formatCOP(budgetStatus.limite)}`;
    const lblPercent = document.getElementById('lblBudgetPercentLarge');
    if (lblPercent) lblPercent.textContent = `${budgetStatus.porcentajeReal} %`;
    const barLarge = document.getElementById('barBudgetLarge');
    if (barLarge) {
      barLarge.style.width = `${budgetStatus.porcentaje}%`;
      barLarge.className =
        'progress-fill ' +
        (budgetStatus.porcentajeReal > 90
          ? 'red'
          : budgetStatus.porcentajeReal > 75
            ? 'yellow'
            : 'green');
    }
    const lblAvail = document.getElementById('lblBudgetAvailableText');
    if (lblAvail) lblAvail.textContent = Finanzas.getMensajePresupuesto(budgetStatus);
  }

  // ==========================================================================
  // ALERTAS DE LÓGICA PROPOSICIONAL
  // ==========================================================================
  renderDashboardAlerts() {
    const container = document.getElementById('pcDashboardAlerts');
    if (!container) return;

    const alertas = Finanzas.evaluarAlertas();
    if (alertas.length === 0) {
      container.innerHTML = '';
      return;
    }

    let html = '';
    alertas.forEach((a) => {
      html += `
        <div class="alert-notice-box ${escapeHTML(a.tipo)}">
          <span style="font-size: 1.25rem;">${escapeHTML(a.icono)}</span>
          <div>
            <strong>${escapeHTML(a.titulo)}</strong>
            <p>${escapeHTML(a.mensaje)}</p>
          </div>
        </div>
      `;
    });
    container.innerHTML = html;
  }

  // ==========================================================================
  // ÚLTIMOS MOVIMIENTOS EN INICIO (DASHBOARD)
  // ==========================================================================
  renderDashboardMovements() {
    const tbody = document.getElementById('tableRecentMovements');
    if (!tbody) return;

    const recents = Finanzas.getMovimientosPeriodo()
      .slice()
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(0, 5);
    if (recents.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" style="text-align: center; color: var(--pc-text-muted);">Aún no hay movimientos en este período. Usa Registrar movimiento para añadir un ingreso o gasto.</td></tr>';
      return;
    }

    let html = '';
    recents.forEach((m) => {
      const isIncome = m.tipo === 'INGRESO';
      const sign = isIncome ? '+' : '-';
      const colorClass = isIncome ? 'income' : 'expense';
      const cat = (isIncome ? CATEGORIAS_INGRESO : Finanzas.getCategorias(true).gasto).find(
        (c) => c.id === m.categoria,
      ) || { icon: '🏷️' };

      html += `
        <tr>
          <td>
            <strong>${escapeHTML(m.concepto)}</strong>
          </td>
          <td>
            <span class="table-category-badge">
              <span>${cat.icon}</span> ${escapeHTML(cat.nombre || m.categoria)}
            </span>
          </td>
          <td>${escapeHTML(m.fecha)}</td>
          <td><span style="font-size: 0.8rem; color: var(--pc-text-muted);">${escapeHTML(m.cuenta || 'Principal')}</span></td>
          <td class="table-amount-cell ${colorClass}">${sign}${formatCOP(m.valor)}</td>
          <td>
            <button class="btn-table-action" data-pc-action="delete-movement" data-record-id="${escapeHTMLAttribute(m.id)}" title="Eliminar">🗑️</button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = html;
  }

  // ==========================================================================
  // METAS EN DASHBOARD
  // ==========================================================================
  renderDashboardMetas() {
    const container = document.getElementById('dashboardMetasList');
    if (!container) return;

    const metas = Finanzas.state.metas.slice(0, 3);
    let html = '';
    metas.forEach((m) => {
      const pct = m.objetivo > 0 ? Math.min(100, Math.round((m.ahorrado / m.objetivo) * 100)) : 0;
      html += `
        <div style="background: var(--pc-bg); padding: 0.75rem 1rem; border-radius: var(--radius-md);">
          <div style="display: flex; justify-content: space-between; font-size: 0.85rem; font-weight: 700; margin-bottom: 0.25rem;">
            <span>${escapeHTML(m.nombre)}</span>
            <span>${pct}%</span>
          </div>
          <div class="progress-container">
            <div class="progress-fill green" style="width: ${pct}%;"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--pc-text-muted);">
            <span>${formatCOP(m.ahorrado)}</span>
            <span>Meta: ${formatCOP(m.objetivo)}</span>
          </div>
        </div>
      `;
    });
    container.innerHTML = html;

    const totalMetasHeader = document.getElementById('lblTotalMetasHeader');
    if (totalMetasHeader) {
      totalMetasHeader.textContent = `${formatCOP(Finanzas.calcTotalAhorradoMetas())} ahorrados`;
    }
  }

  // ==========================================================================
  // CATEGORÍAS EN PRESUPUESTO DE DASHBOARD
  // ==========================================================================
  renderDashboardBudgetBreakdown() {
    const container = document.getElementById('dashboardCategoryBudgetsList');
    if (!container) return;

    let html = '';

    Finanzas.getCategoriasPresupuesto().forEach((category) => {
      const { gastado, limite } = category;
      const pct = Math.round(category.porcentajeReal);
      const colorClass = category.excedido || pct > 90 ? 'red' : pct > 75 ? 'yellow' : 'green';

      html += `
        <div class="category-budget-item">
          <div class="category-item-meta">
            <span>${escapeHTML(category.nombre)}</span>
            <span>${limite > 0 ? `${pct}%` : 'Sin asignar'}</span>
          </div>
          <div class="progress-container">
            <div class="progress-fill ${colorClass}" style="width: ${category.porcentaje}%;"></div>
          </div>
          <div class="category-item-values">
            <span>${formatCOP(gastado)} de ${formatCOP(limite)}</span>
          </div>
        </div>
      `;
    });
    container.innerHTML = html;
  }

  // ==========================================================================
  // PANTALLA 2: HISTORIAL DE MOVIMIENTOS CON FILTROS (DEL PERÍODO SELECCIONADO)
  // ==========================================================================
  setMovFilter(filter) {
    this.currentMovFilter = filter;
    ['btnFilterTodos', 'btnFilterIngresos', 'btnFilterGastos'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.classList.remove('active');
    });

    if (filter === 'TODOS') document.getElementById('btnFilterTodos')?.classList.add('active');
    if (filter === 'INGRESO') document.getElementById('btnFilterIngresos')?.classList.add('active');
    if (filter === 'GASTO') document.getElementById('btnFilterGastos')?.classList.add('active');

    this.renderMovimientos();
  }

  renderizarMovimientos() {
    return this.renderMovimientos();
  }

  renderMovimientos() {
    const tbody = document.getElementById('tableFullMovements');
    if (!tbody) return;

    // Actualizar KPIs de Movimientos (del período seleccionado)
    const kpiIng = document.getElementById('movKpiIngresos');
    if (kpiIng) {
      kpiIng.textContent = `+${formatCOP(window.PersonalPlanner.report('movements').ingresos)}`;
    }
    const kpiGas = document.getElementById('movKpiGastos');
    if (kpiGas) {
      kpiGas.textContent = `-${formatCOP(window.PersonalPlanner.report('movements').gastos)}`;
    }
    const kpiBal = document.getElementById('movKpiBalance');
    if (kpiBal) {
      kpiBal.textContent = formatCOP(window.PersonalPlanner.report('movements').balance, true);
    }

    const filterType = this.currentMovFilter;
    const catSelect = document.getElementById('selectMovCategory')?.value || 'TODAS';
    const textSearch = document.getElementById('inputMovSearchTable')?.value || '';

    // Filtra por el período seleccionado
    const items = window.PersonalMovementsDomain.filtrarMovimientos(
      window.PersonalPlanner.movements('movements'),
      {
        tipo: filterType,
        categoria: catSelect,
        busqueda: textSearch,
        campos: ['concepto', 'categoria', 'cuenta'],
      },
    );

    const countLabel = document.getElementById('lblTableTotalCount');
    if (countLabel) {
      countLabel.textContent = `Mostrando ${items.length} movimientos de ${window.PersonalPlanner.label('movements')} (${Finanzas.state.movimientos.length} históricos)`;
    }

    if (items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 2rem; color: var(--pc-text-muted);">No hay movimientos registrados en ${window.PersonalPlanner.label('movements')} con los filtros aplicados.</td></tr>`;
      return;
    }

    let html = '';
    items.forEach((m) => {
      const isIncome = m.tipo === 'INGRESO';
      const sign = isIncome ? '+' : '-';
      const colorClass = isIncome ? 'income' : 'expense';
      const icon = isIncome ? '↙' : '↗';
      const catObj = (isIncome ? CATEGORIAS_INGRESO : Finanzas.getCategorias(true).gasto).find(
        (c) => c.id === m.categoria,
      ) || { icon: '🏷️' };

      html += `
        <tr>
          <td><span style="font-weight: 700; color: ${isIncome ? 'var(--pc-green)' : 'var(--pc-red)'}">${icon} ${escapeHTML(m.tipo)}</span></td>
          <td><strong>${escapeHTML(m.concepto)}</strong></td>
          <td><span class="table-category-badge">${catObj.icon} ${escapeHTML(catObj.nombre || m.categoria)}</span></td>
          <td>${escapeHTML(m.fecha)}</td>
          <td><span style="font-size: 0.8rem; color: var(--pc-text-muted);">${escapeHTML(m.cuenta || 'Principal')}</span></td>
          <td class="table-amount-cell ${colorClass}">${sign}${formatCOP(m.valor)}</td>
          <td>
            <button class="btn-table-action" data-pc-action="delete-movement" data-record-id="${escapeHTMLAttribute(m.id)}" title="Eliminar registro">🗑️</button>
          </td>
        </tr>
      `;
    });
    tbody.innerHTML = html;
  }

  // ==========================================================================
  // PANTALLA 3: FORMULARIO DEDICADO DE REGISTRAR MOVIMIENTO
  // ==========================================================================
  setFormType(tipo) {
    this.formType = tipo;
    const btnGasto = document.getElementById('regTypeGasto');
    const btnIngreso = document.getElementById('regTypeIngreso');

    if (tipo === 'GASTO') {
      btnGasto?.classList.add('active', 'expense');
      btnIngreso?.classList.remove('active', 'income');
      this.formCategory = 'Alimentación';
    } else {
      btnIngreso?.classList.add('active', 'income');
      btnGasto?.classList.remove('active', 'expense');
      this.formCategory = 'Salario';
    }

    this.renderCategoryGrid();
    this.updateLiveImpact();
  }

  renderCategoryGrid() {
    const grid = document.getElementById('regCategoryGrid');
    if (!grid) return;

    const cats = this.formType === 'GASTO' ? Finanzas.getCategorias().gasto : CATEGORIAS_INGRESO;
    let html = '';
    cats.forEach((c) => {
      const isSelected = c.id === this.formCategory;
      html += `
        <button type="button" class="btn-category-card ${isSelected ? 'selected' : ''}" data-pc-action="select-category" data-category-id="${escapeHTMLAttribute(c.id)}">
          <span class="cat-icon">${c.icon}</span>
          <span class="cat-name">${escapeHTML(c.nombre)}</span>
        </button>
      `;
    });
    grid.innerHTML = html;
  }

  selectCategory(catId) {
    this.formCategory = catId;
    this.renderCategoryGrid();
    this.updateLiveImpact();
  }

  updateLiveImpact() {
    const inputVal = document.getElementById('regInputMonto');
    const preview = window.PersonalBudgetDomain.proyectarMovimiento({
      tipo: this.formType,
      valor: window.FinanzasMoneyInputs.number(inputVal?.value),
      saldoActual: Finanzas.calcSaldoTotal(),
      presupuesto: Finanzas.calcPresupuestoStatus(),
    });
    const { monto: valor, esIngreso: isIncome, saldoActual, saldoProyectado } = preview;

    const lblAmount = document.getElementById('lblLiveImpactAmount');
    if (lblAmount) {
      lblAmount.textContent = isIncome ? `+${formatCOP(valor)}` : `-${formatCOP(valor)}`;
      lblAmount.className = 'impact-amount-preview ' + (isIncome ? 'income' : 'expense');
    }

    const lblCat = document.getElementById('lblLiveImpactCategory');
    if (lblCat) {
      lblCat.textContent =
        [...Finanzas.getCategorias().gasto, ...Finanzas.getCategorias().ingreso].find(
          (c) => c.id === this.formCategory,
        )?.nombre || this.formCategory;
    }

    const lblCurBal = document.getElementById('lblLiveCurrentBalance');
    if (lblCurBal) lblCurBal.textContent = formatCOP(saldoActual);

    const lblProjBal = document.getElementById('lblLiveProjectedBalance');
    if (lblProjBal) lblProjBal.textContent = formatCOP(saldoProyectado);

    const impactPct = preview.impactoPresupuesto.toFixed(1);
    const lblImp = document.getElementById('lblLiveBudgetImpact');
    if (lblImp) {
      lblImp.textContent = isIncome ? 'Aporte a liquidez' : `+${impactPct}% del presupuesto`;
    }

    // Notificación lógica si excede
    const logicNotice = document.getElementById('liveLogicNoticeArea');
    if (logicNotice) {
      if (preview.excedePresupuesto) {
        logicNotice.innerHTML = `
          <div class="alert-notice-box advertencia" style="padding: 0.6rem; margin: 0;">
            <span style="font-size: 1rem;">⚠️</span>
            <p style="font-size: 0.78rem;">Este desembolso superará el presupuesto mensual disponible.</p>
          </div>
        `;
      } else {
        logicNotice.innerHTML = '';
      }
    }
  }

  async handleGuardarMovimientoForm(e) {
    e?.preventDefault();
    const inputMonto = document.getElementById('regInputMonto');
    const inputConcepto = document.getElementById('regInputConcepto');
    const inputFecha = document.getElementById('regInputFecha');
    const selectCuenta = document.getElementById('regSelectCuenta');

    const valor = window.FinanzasMoneyInputs.number(inputMonto?.value);
    const concepto = inputConcepto?.value ? inputConcepto.value.trim() : '';
    const fecha = inputFecha?.value || obtenerFechaHoyISO();
    const cuenta = selectCuenta?.value || 'Principal';

    if (!isFinite(valor) || valor <= 0) {
      window.FinanzasForms.showError(
        'Por favor ingrese un valor numérico válido mayor a cero.',
        'regInputMonto',
      );
      return;
    }
    if (!concepto) {
      window.FinanzasForms.showError(
        'Por favor ingrese una descripción para el movimiento.',
        'regInputConcepto',
      );
      return;
    }

    const res = await Finanzas.agregarMovimiento({
      tipo: this.formType,
      concepto,
      categoria: this.formCategory,
      cuenta,
      valor,
      fecha,
    });

    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    if (inputMonto) inputMonto.value = '';
    if (inputConcepto) inputConcepto.value = '';
    this.currentMovFilter = 'TODOS';
    for (const id of ['inputMovSearchTable', 'selectMovCategory']) {
      const input = document.getElementById(id);
      if (input) input.value = id === 'selectMovCategory' ? 'TODAS' : '';
    }
    window.PersonalPlanner.resetMovements();
    this.renderAll();
    this.showToast('✔ Movimiento registrado con éxito.');
    await this.switchView('movimientos');
  }

  // ==========================================================================
  // PANTALLA 4: MI PLAN (PRESUPUESTO DETALLADO)
  // ==========================================================================
  renderPlanView() {
    const presStatus = Finanzas.calcPresupuestoStatus();
    const planKpiLim = document.getElementById('planKpiLimite');
    if (planKpiLim) planKpiLim.textContent = formatCOP(presStatus.limite);
    const planKpiGas = document.getElementById('planKpiGastado');
    if (planKpiGas) planKpiGas.textContent = formatCOP(presStatus.gastado);
    const planKpiPct = document.getElementById('planKpiPorcentaje');
    if (planKpiPct) planKpiPct.textContent = `${presStatus.porcentajeReal}% consumido`;
    const planKpiDisp = document.getElementById('planKpiDisponible');
    if (planKpiDisp) planKpiDisp.textContent = formatCOP(presStatus.disponible);

    const gaugePct = document.getElementById('lblPlanGaugePercent');
    if (gaugePct) gaugePct.textContent = `${presStatus.porcentajeReal}%`;

    // Sincronizar checkbox de alerta en view-plan
    const chkPlanPres = document.getElementById('chkAlertasPresupuestoPlan');
    if (chkPlanPres) chkPlanPres.checked = Finanzas.state.usuario.alertasPresupuesto !== false;
    const chkPlanRec = document.getElementById('chkRecordatoriosPlan');
    if (chkPlanRec) chkPlanRec.checked = Finanzas.state.usuario.recordatoriosDeudas !== false;

    // Renderizar categorías detalladas
    const container = document.getElementById('planDetailedCategoriesList');
    if (!container) return;

    let html = '';

    Finanzas.getCategoriasPresupuesto().forEach((c) => {
      const { gastado, limite } = c;
      const pct = Math.round(c.porcentajeReal);
      const colorClass = c.excedido || pct > 90 ? 'red' : pct > 75 ? 'yellow' : 'green';

      html += `
        <div style="background: var(--pc-bg); padding: 1rem; border-radius: var(--radius-md); margin-bottom: 0.85rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
            <div style="display: flex; align-items: center; gap: 0.5rem; font-weight: 700; color: var(--pc-text-title);">
              <span style="font-size: 1.25rem;">${c.icon}</span>
              <span>${escapeHTML(c.nombre)}</span>
            </div>
            <strong style="color: ${c.excedido || pct > 90 ? 'var(--pc-red)' : 'var(--pc-teal-dark)'};">${limite > 0 ? `${pct}%` : 'Sin asignar'}</strong>
          </div>
          <div class="progress-container big">
            <div class="progress-fill ${colorClass}" style="width: ${c.porcentaje}%;"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.82rem; color: var(--pc-text-muted); margin-top: 0.25rem;">
            <span>Gastado: ${formatCOP(gastado)}</span>
            <span>Límite: ${formatCOP(limite)}</span>
          </div>
        </div>
      `;
    });
    container.innerHTML = html;

    // Alertas en el plan
    const alertsCont = document.getElementById('planAlertsContainer');
    if (alertsCont) {
      const alerts = Finanzas.evaluarAlertas();
      let aHtml = '';
      alerts.forEach((a) => {
        aHtml += `
          <div class="alert-notice-box ${escapeHTML(a.tipo)}" style="margin-bottom: 0.75rem; padding: 0.75rem;">
            <span style="font-size: 1.1rem;">${escapeHTML(a.icono)}</span>
            <div>
              <strong style="font-size: 0.82rem;">${escapeHTML(a.titulo)}</strong>
              <p style="font-size: 0.76rem;">${escapeHTML(a.mensaje)}</p>
            </div>
          </div>
        `;
      });
      alertsCont.innerHTML = aHtml;
    }
  }

  // ==========================================================================
  // PANTALLA 5: METAS DE AHORRO
  // ==========================================================================
  renderMetasView() {
    const totAhorrado = Finanzas.calcTotalAhorradoMetas();
    const totObjetivo = Finanzas.calcTotalObjetivoMetas();
    const restante = Finanzas.calcTotalRestanteMetas();

    const kpiTot = document.getElementById('metasKpiTotalAhorrado');
    if (kpiTot) kpiTot.textContent = formatCOP(totAhorrado);
    const kpiObj = document.getElementById('metasKpiObjetivoTotal');
    if (kpiObj) kpiObj.textContent = formatCOP(totObjetivo);
    const kpiRes = document.getElementById('metasKpiRestante');
    if (kpiRes) kpiRes.textContent = formatCOP(restante);
    const enProgreso = Finanzas.getMetas().filter((meta) => !meta.completada).length;
    const count = document.getElementById('metasKpiEnProgreso');
    if (count) {
      count.textContent = `${enProgreso} ${enProgreso === 1 ? 'meta' : 'metas'} en progreso`;
    }
    const progress = document.getElementById('metasKpiAvance');
    if (progress) {
      progress.textContent = `${totObjetivo ? (((totObjetivo - restante) / totObjetivo) * 100).toFixed(1) : 0} % de avance global`;
    }

    // Grid de Metas
    const grid = document.getElementById('metasCardsGrid');
    if (!grid) return;

    let html = '';
    Finanzas.state.metas.forEach((m) => {
      // El porcentaje de avance visual se limita al 100%, pero el monto real ahorrado se conserva íntegro
      const pct = m.objetivo > 0 ? Math.min(100, Math.round((m.ahorrado / m.objetivo) * 100)) : 0;
      html += `
        <div class="goal-card">
          <div>
            <div class="goal-card-header">
              <div>
                <h4 class="goal-card-title">${escapeHTML(m.nombre)}</h4>
                <span class="goal-card-deadline">${escapeHTML(m.plazo)}</span>
              </div>
              <span class="top-notice-badge">${pct}%</span>
            </div>

            <div class="goal-card-amounts">
              <span class="goal-current-amount">${formatCOP(m.ahorrado)}</span>
              <span class="goal-target-amount">de ${formatCOP(m.objetivo)}</span>
            </div>

            <div class="progress-container big" style="margin: 0.75rem 0;">
              <div class="progress-fill green" style="width: ${pct}%;"></div>
            </div>
          </div>

          <div style="display: flex; gap: 0.5rem;">
            <button class="btn-card-action" data-pc-action="contribute-goal" data-record-id="${escapeHTMLAttribute(m.id)}" data-record-name="${escapeHTMLAttribute(m.nombre)}">
              + Aportar
            </button>
            <button class="btn-table-action" style="margin-top: 1rem; border: 1px solid var(--pc-border);" data-pc-action="delete-goal" data-record-id="${escapeHTMLAttribute(m.id)}" title="Eliminar meta">
              🗑️
            </button>
          </div>
        </div>
      `;
    });
    grid.innerHTML = html;

    // Tabla de Aportes
    const tbody = document.getElementById('tableAportesMetas');
    if (tbody) {
      if (Finanzas.state.aportesMetas.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="4" style="text-align: center; color: var(--pc-text-muted);">Sin aportes registrados aún.</td></tr>';
      } else {
        let tHtml = '';
        Finanzas.state.aportesMetas.forEach((ap) => {
          tHtml += `
            <tr>
              <td>${escapeHTML(ap.fecha)}</td>
              <td><strong>${escapeHTML(ap.metaNombre)}</strong></td>
              <td class="table-amount-cell income">+${formatCOP(ap.valor)}</td>
              <td><span class="kpi-sub-badge green">Acreditado</span></td>
            </tr>
          `;
        });
        tbody.innerHTML = tHtml;
      }
    }
  }

  // ==========================================================================
  // PANTALLA 6: DEUDAS Y OBLIGACIONES
  // ==========================================================================
  renderDeudasView() {
    const totPendiente = Finanzas.calcTotalDeudasPendientes();
    const totPagado = Finanzas.calcTotalDeudasPagado();

    const kpiPend = document.getElementById('deudasKpiPendiente');
    if (kpiPend) kpiPend.textContent = formatCOP(totPendiente);
    const kpiPag = document.getElementById('deudasKpiPagado');
    if (kpiPag) kpiPag.textContent = formatCOP(totPagado);
    const activas = Finanzas.getDeudas().activas.length;
    const count = document.getElementById('deudasKpiActivas');
    if (count) {
      count.textContent = `${activas} ${activas === 1 ? 'obligación activa' : 'obligaciones activas'}`;
    }
    const monthly = document.getElementById('deudasKpiCuotas');
    if (monthly) monthly.textContent = `${formatCOP(Finanzas.getDeudas().cuotaMensualTotal)}/mes`;

    const grid = document.getElementById('deudasCardsGrid');
    if (!grid) return;

    let html = '';
    Finanzas.getDeudas().deudasEnriquecidas.forEach((d) => {
      const pagado = Math.max(0, d.valorInicial - d.saldoPendiente);
      const pct =
        d.valorInicial > 0 ? Math.min(100, Math.round((pagado / d.valorInicial) * 100)) : 0;

      html += `
        <div class="debt-card">
          <div>
            <div class="debt-card-header">
              <div>
                <h4 class="debt-card-title">${escapeHTML(d.nombre)}</h4>
                <span class="debt-card-sub">${escapeHTML(d.condiciones)}</span>
              </div>
              <span class="kpi-sub-badge red">Vence: ${escapeHTML(d.proximoPago)}</span>
            </div>

            <div class="debt-card-amounts">
              <div>
                <span style="font-size: 0.78rem; color: var(--pc-text-muted);">Saldo pendiente:</span>
                <div class="debt-pending-amount">${formatCOP(d.saldoPendiente)}</div>
              </div>
              <div style="text-align: right;">
                <span style="font-size: 0.78rem; color: var(--pc-text-muted);">Cuota mensual:</span>
                <strong style="display: block; font-size: 1rem;">${formatCOP(d.cuotaMensual)}</strong>
              </div>
            </div>

            <div class="progress-container big" style="margin: 0.75rem 0;">
              <div class="progress-fill yellow" style="width: ${pct}%;"></div>
            </div>
            <div style="font-size: 0.75rem; color: var(--pc-text-muted); display: flex; justify-content: space-between;">
              <span>Amortizado: ${pct}%</span>
              <span>Inicial: ${formatCOP(d.valorInicial)}</span>
            </div>
          </div>

          <div style="display: flex; gap: 0.5rem;">
            <button class="btn-card-action" data-pc-action="pay-debt" data-record-id="${escapeHTMLAttribute(d.id)}" data-record-name="${escapeHTMLAttribute(d.nombre)}">
              + Registrar abono
            </button>
            <button class="btn-table-action" style="margin-top: 1rem; border: 1px solid var(--pc-border);" data-pc-action="delete-debt" data-record-id="${escapeHTMLAttribute(d.id)}" title="Eliminar deuda">
              🗑️
            </button>
          </div>
        </div>
      `;
    });
    grid.innerHTML = html;

    // Tabla de abonos
    const tbody = document.getElementById('tableAbonosDeudas');
    if (tbody) {
      if (Finanzas.state.abonosDeudas.length === 0) {
        tbody.innerHTML =
          '<tr><td colspan="4" style="text-align: center; color: var(--pc-text-muted);">Sin abonos registrados aún.</td></tr>';
      } else {
        let tHtml = '';
        Finanzas.state.abonosDeudas.forEach((ab) => {
          tHtml += `
            <tr>
              <td>${escapeHTML(ab.fecha)}</td>
              <td><strong>${escapeHTML(ab.deudaNombre)}</strong></td>
              <td class="table-amount-cell expense">-${formatCOP(ab.valor)}</td>
              <td><span class="kpi-sub-badge green">${ab.estadoVinculacion === 'vinculado' ? 'Egreso vinculado · ' + escapeHTML(ab.cuenta || 'Cuenta') : 'Histórico: revisar egreso'}</span></td>
            </tr>
          `;
        });
        tbody.innerHTML = tHtml;
      }
    }
  }

  // ==========================================================================
  // PANTALLA 7: INFORMES Y ANALÍTICA
  // ==========================================================================
  renderInformesView() {
    const report = window.PersonalPlanner.report();
    const balNeto = report.balance;
    const tasaAhorro = Finanzas.calcTasaAhorro();
    const ing = report.ingresos;
    const gas = report.gastos;

    const elBal = document.getElementById('infKpiBalanceNeto');
    if (elBal) elBal.textContent = formatCOP(balNeto, true);
    const elTasa = document.getElementById('infKpiTasaAhorro');
    if (elTasa) elTasa.textContent = `Tasa de ahorro (metas): ${tasaAhorro} %`;
    const elIng = document.getElementById('infKpiIngresos');
    if (elIng) elIng.textContent = `+${formatCOP(ing)}`;
    const elGas = document.getElementById('infKpiGastos');
    if (elGas) elGas.textContent = `-${formatCOP(gas)}`;

    // Tabla de desglose por categoría
    const tbody = document.getElementById('tableCategoryBreakdown');
    if (tbody) {
      const gastosCat = report.categories;
      let html = '';
      Finanzas.getCategorias(true).gasto.forEach((c) => {
        const gastado = gastosCat[c.id] || 0;
        const pctDelTotal = gas > 0 ? ((gastado / gas) * 100).toFixed(1) : '0.0';
        const limite = Finanzas.getLimitesCategorias()[c.id] ?? 0;
        const estadoBadge =
          gastado >= limite
            ? '<span class="kpi-sub-badge red">Límite alcanzado</span>'
            : '<span class="kpi-sub-badge green">En rango</span>';

        html += `
          <tr>
            <td><strong>${c.icon} ${escapeHTML(c.nombre)}</strong></td>
            <td class="table-amount-cell expense">${formatCOP(gastado)}</td>
            <td><strong>${pctDelTotal}%</strong></td>
            <td>${formatCOP(limite)}</td>
            <td>${estadoBadge}</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }
  }

  // ==========================================================================
  // PANTALLA 8: PERFIL Y AJUSTES
  // ==========================================================================
  renderPerfilView() {
    const u = Finanzas.state.usuario;
    const nameBig = document.getElementById('profileNameBig');
    if (nameBig) nameBig.textContent = u.nombre;
    const emailBig = document.getElementById('profileEmailBig');
    if (emailBig) emailBig.textContent = u.email;
    const avatarBig = document.getElementById('profileAvatarBig');
    if (avatarBig) avatarBig.textContent = u.iniciales;
    const chkOculto = document.getElementById('chkOcultarSaldo');
    if (chkOculto) chkOculto.checked = !!Finanzas.state.saldoOculto;

    // Checkboxes de alertas en Perfil
    const chkPres = document.getElementById('chkAlertasPresupuestoPerfil');
    if (chkPres) chkPres.checked = u.alertasPresupuesto !== false;
    const chkDeudas = document.getElementById('chkRecordatoriosDeudasPerfil');
    if (chkDeudas) chkDeudas.checked = u.recordatoriosDeudas !== false;

    // Saldo inicial configurable
    const inpSaldoIni = document.getElementById('inputPerfilSaldoInicial');
    if (inpSaldoIni) {
      inpSaldoIni.value = window.FinanzasMoneyInputs.format(Finanzas.state.saldoInicial || 0);
    }

    document.querySelectorAll('.pc-space-option[data-space]').forEach((button) => {
      const active = button.dataset.space === (Finanzas.state.moduloActivo || 'PERSONAL');
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  // ==========================================================================
  // GRÁFICOS CHART.JS PARA ESCRITORIO CON DEGRADACIÓN ELEGANTE
  // ==========================================================================
  renderDashboardChart() {
    const canvas = document.getElementById('chartDashboardPerspective');
    if (!canvas) return;

    if (typeof Chart === 'undefined') {
      const parent = canvas.parentElement;
      if (parent && !parent.querySelector('.chart-fallback-notice')) {
        canvas.style.display = 'none';
        const notice = document.createElement('div');
        notice.className = 'chart-fallback-notice';
        notice.style.padding = '2rem';
        notice.style.textAlign = 'center';
        notice.style.color = 'var(--pc-text-muted)';
        notice.textContent =
          'Gráficos desactivados (librería Chart.js no disponible sin conexión a CDN).';
        parent.appendChild(notice);
      }
      return;
    }

    if (this.chartDashboard) {
      this.chartDashboard.destroy();
    }

    // Datos reales agrupados por mes
    const realData = obtenerHistorialMensualReal(Finanzas.state.movimientos);

    let labels = realData.labels;
    let ingresosData = realData.ingresos;
    let gastosData = realData.gastos;

    if (!realData.tieneDatos) {
      // Período actual con valores reales (0)
      labels = [Finanzas.getNombrePeriodo()];
      ingresosData = [Finanzas.calcTotalIngresos()];
      gastosData = [Finanzas.calcTotalGastos()];
    }

    this.chartDashboard = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Ingresos (COP)',
            data: ingresosData,
            backgroundColor: window.FinanzasVisualPalette.color('chart-income'),
            borderRadius: 6,
          },
          {
            label: 'Gastos (COP)',
            data: gastosData,
            backgroundColor: window.FinanzasVisualPalette.color('chart-expense'),
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'top', align: 'end' },
        },
        scales: {
          y: {
            ticks: {
              callback: (val) => '$' + (val / 1000000).toFixed(1) + 'M',
            },
            grid: { color: window.FinanzasVisualPalette.color('border') },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });
  }

  renderInformesCharts() {
    if (typeof Chart === 'undefined') return;

    // 1. Gráfico de Barras Comparativo
    const canvasBars = document.getElementById('chartInformesBars');
    if (canvasBars) {
      if (this.chartInformesBars) this.chartInformesBars.destroy();

      const realData = obtenerHistorialMensualReal(window.PersonalPlanner.movements('reports'));
      let labels = realData.labels;
      let dataIng = realData.ingresos;
      let dataGas = realData.gastos;

      if (!realData.tieneDatos) {
        labels = [Finanzas.getNombrePeriodo()];
        dataIng = [Finanzas.calcTotalIngresos()];
        dataGas = [Finanzas.calcTotalGastos()];
      }

      this.chartInformesBars = new Chart(canvasBars, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Ingresos',
              data: dataIng,
              backgroundColor: window.FinanzasVisualPalette.color('chart-income'),
              borderRadius: 6,
            },
            {
              label: 'Gastos',
              data: dataGas,
              backgroundColor: window.FinanzasVisualPalette.color('chart-expense'),
              borderRadius: 6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'top' } },
        },
      });
    }

    // 2. Gráfico Donut de Categorías
    const canvasDonut = document.getElementById('chartInformesDonut');
    if (canvasDonut) {
      if (this.chartInformesDonut) this.chartInformesDonut.destroy();

      const gastosCat = window.PersonalPlanner.report().categories;
      const labels = [];
      const data = [];
      const colors = [];

      Finanzas.getCategorias(true).gasto.forEach((c, index) => {
        const val = gastosCat[c.id] || 0;
        if (val > 0) {
          labels.push(c.nombre);
          data.push(val);
          colors.push(window.FinanzasVisualPalette.category(index));
        }
      });

      // Si no hay gastos en el período, mostrar marcador vacío
      if (data.length === 0) {
        labels.push('Sin gastos en el período');
        data.push(1);
        colors.push(window.FinanzasVisualPalette.color('border'));
      }

      this.chartInformesDonut = new Chart(canvasDonut, {
        type: 'doughnut',
        data: {
          labels,
          datasets: [
            {
              data,
              backgroundColor: colors,
              borderWidth: 2,
              borderColor: '#ffffff',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'right' },
          },
          cutout: '65%',
        },
      });
    }
  }

  // ==========================================================================
  // GESTIÓN DE MODALES
  // ==========================================================================
  openModalNuevoMovimiento() {
    this.setModalQuickType(this.modalQuickType);
    const date = document.getElementById('modalQuickFecha');
    if (date && !date.value) date.value = obtenerFechaHoyISO();
    window.FinanzasDialogs.open('modalPcNuevoMovimiento');
  }
  closeModalNuevoMovimiento() {
    window.FinanzasDialogs.close('modalPcNuevoMovimiento');
  }

  setModalQuickType(tipo) {
    this.modalQuickType = tipo;
    const btnGasto = document.getElementById('modalQuickTypeGasto');
    const btnIngreso = document.getElementById('modalQuickTypeIngreso');
    const selectCat = document.getElementById('modalQuickCategoria');

    if (tipo === 'GASTO') {
      btnGasto?.classList.add('active', 'expense');
      btnIngreso?.classList.remove('active', 'income');
      if (selectCat) {
        selectCat.innerHTML = Finanzas.getCategorias()
          .gasto.map((c) => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.nombre)}</option>`)
          .join('');
      }
    } else {
      btnIngreso?.classList.add('active', 'income');
      btnGasto?.classList.remove('active', 'expense');
      if (selectCat) {
        selectCat.innerHTML = `
          <option value="Salario">💼 Salario</option>
          <option value="Freelance">💻 Freelance</option>
          <option value="Ventas">🏷️ Ventas</option>
          <option value="Inversiones">📈 Inversiones</option>
          <option value="Mesada">🤝 Apoyo</option>
          <option value="Otros">✨ Otros</option>
        `;
      }
    }
  }

  async handleQuickMovementSubmit(e) {
    e.preventDefault();
    const valor = window.FinanzasMoneyInputs.number(
      document.getElementById('modalQuickValor')?.value,
    );
    const concepto = document.getElementById('modalQuickConcepto')?.value
      ? document.getElementById('modalQuickConcepto').value.trim()
      : '';
    const categoria = document.getElementById('modalQuickCategoria')?.value || 'Alimentación';
    const fecha = document.getElementById('modalQuickFecha')?.value || obtenerFechaHoyISO();

    if (!isFinite(valor) || valor <= 0) {
      window.FinanzasForms.showError('Por favor ingrese un valor mayor a cero.', 'modalQuickValor');
      return;
    }
    if (!concepto) {
      window.FinanzasForms.showError('Por favor ingrese una descripción.', 'modalQuickConcepto');
      return;
    }

    const res = await Finanzas.agregarMovimiento({
      tipo: this.modalQuickType,
      concepto,
      categoria,
      cuenta: 'Principal',
      valor,
      fecha,
    });

    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    this.closeModalNuevoMovimiento();
    window.PersonalPlanner.resetMovements();
    this.renderAll();
    this.showToast('✔ Movimiento registrado.');
  }

  // Modal Metas
  openModalNuevaMeta() {
    window.FinanzasDialogs.open('modalPcNuevaMeta');
  }
  closeModalNuevaMeta() {
    window.FinanzasDialogs.close('modalPcNuevaMeta');
  }
  async handleNuevaMetaSubmit(e) {
    e.preventDefault();
    const nombre = document.getElementById('inputMetaNombre')?.value || '';
    const objetivo = window.FinanzasMoneyInputs.number(
      document.getElementById('inputMetaObjetivo')?.value,
    );
    const ahorrado = window.FinanzasMoneyInputs.number(
      document.getElementById('inputMetaAhorrado')?.value || 0,
    );
    const plazo = document.getElementById('inputMetaPlazo')?.value || '';

    if (!isFinite(objetivo) || objetivo <= 0) {
      window.FinanzasForms.showError(
        'El valor objetivo debe ser mayor a cero.',
        'inputMetaObjetivo',
      );
      return;
    }

    const res = await Finanzas.agregarMeta({ nombre, objetivo, ahorrado, plazo });
    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    this.closeModalNuevaMeta();
    this.showToast('✔ Meta creada correctamente.');
  }

  openModalAportarMeta(metaId, metaNombre) {
    document.getElementById('aporteMetaId').value = metaId;
    document.getElementById('lblAporteMetaTitle').textContent = `Aportar a: ${metaNombre}`;
    window.FinanzasDialogs.open('modalPcAportarMeta');
  }
  closeModalAportarMeta() {
    window.FinanzasDialogs.close('modalPcAportarMeta');
  }
  async handleAporteMetaSubmit(e) {
    e.preventDefault();
    const metaId = document.getElementById('aporteMetaId')?.value;
    const monto = window.FinanzasMoneyInputs.number(
      document.getElementById('inputAporteMetaValor')?.value,
    );

    if (!isFinite(monto) || monto <= 0) {
      window.FinanzasForms.showError(
        'Por favor ingrese un monto positivo para aportar.',
        'inputAporteMetaValor',
      );
      return;
    }

    const res = await Finanzas.aportarMeta(metaId, monto);
    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    this.closeModalAportarMeta();
    this.showToast('✔ ' + res.mensaje);
  }

  // Modal Deudas
  openModalNuevaDeuda() {
    window.FinanzasDialogs.open('modalPcNuevaDeuda');
  }
  closeModalNuevaDeuda() {
    window.FinanzasDialogs.close('modalPcNuevaDeuda');
  }
  async handleNuevaDeudaSubmit(e) {
    e.preventDefault();
    const nombre = document.getElementById('inputDeudaNombre')?.value || '';
    const valorInicial = window.FinanzasMoneyInputs.number(
      document.getElementById('inputDeudaMontoInicial')?.value,
    );
    const saldoPendienteRaw = document.getElementById('inputDeudaSaldoPendiente')?.value;
    const saldoPendiente = saldoPendienteRaw
      ? window.FinanzasMoneyInputs.number(saldoPendienteRaw)
      : valorInicial;
    const cuotaMensual = window.FinanzasMoneyInputs.number(
      document.getElementById('inputDeudaCuota')?.value || 0,
    );
    const condiciones = document.getElementById('inputDeudaCondiciones')?.value || '';

    if (!isFinite(valorInicial) || valorInicial <= 0) {
      window.FinanzasForms.showError(
        'El valor inicial debe ser un número positivo.',
        'inputDeudaMontoInicial',
      );
      return;
    }
    if (saldoPendiente > valorInicial) {
      window.FinanzasForms.showError(
        'El saldo pendiente no puede superar el valor inicial de la deuda.',
        'inputDeudaSaldoPendiente',
      );
      return;
    }

    const proximoPago = document.getElementById('inputDeudaProximoPago')?.value || '';
    const res = await Finanzas.agregarDeuda({
      nombre,
      valorInicial,
      saldoPendiente,
      cuotaMensual,
      condiciones,
      proximoPago,
    });
    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    this.closeModalNuevaDeuda();
    this.showToast('✔ Deuda registrada.');
  }

  openModalAbonarDeuda(deudaId, deudaNombre) {
    document.getElementById('abonoDeudaId').value = deudaId;
    const modal = document.getElementById('modalPcAbonarDeuda');
    modal.dataset.operationKey = crypto.randomUUID();
    const accounts = document.getElementById('inputAbonoDeudaCuenta');
    accounts.replaceChildren(...Finanzas.getCuentas().map((c) => new Option(c.nombre, c.id)));
    document.getElementById('inputAbonoDeudaFecha').value = obtenerFechaHoyISO();
    document.getElementById('lblAbonoDeudaTitle').textContent = `Abonar a: ${deudaNombre}`;
    window.FinanzasDialogs.open('modalPcAbonarDeuda');
  }
  closeModalAbonarDeuda() {
    window.FinanzasDialogs.close('modalPcAbonarDeuda');
  }
  async handleAbonoDeudaSubmit(e) {
    e.preventDefault();
    const deudaId = document.getElementById('abonoDeudaId')?.value;
    const monto = window.FinanzasMoneyInputs.number(
      document.getElementById('inputAbonoDeudaValor')?.value,
    );

    if (!isFinite(monto) || monto <= 0) {
      window.FinanzasForms.showError(
        'Por favor ingrese un monto positivo para abonar.',
        'inputAbonoDeudaValor',
      );
      return;
    }

    const res = await Finanzas.abonarDeuda(deudaId, monto, 'Transferencia', {
      cuenta: document.getElementById('inputAbonoDeudaCuenta').value,
      fecha: document.getElementById('inputAbonoDeudaFecha').value,
      operationKey: document.getElementById('modalPcAbonarDeuda').dataset.operationKey,
    });
    if (res.error) {
      window.FinanzasForms.showError(res.error);
      return;
    }

    this.closeModalAbonarDeuda();
    this.showToast('✔ ' + res.mensaje);
  }

  // Modal Presupuesto
  openModalAjustarPresupuesto() {
    const modal = document.getElementById('modalPcAjustarPresupuesto');
    modal.dataset.period = Finanzas.clavePeriodo();
    modal.querySelector('h3').textContent = `Presupuesto de ${Finanzas.getNombrePeriodo()}`;
    const input = document.getElementById('inputPresupuestoGlobal');
    if (input) input.value = window.FinanzasMoneyInputs.format(Finanzas.getPresupuestoPeriodo());
    window.FinanzasDialogs.open('modalPcAjustarPresupuesto');
  }
  closeModalAjustarPresupuesto() {
    window.FinanzasDialogs.close('modalPcAjustarPresupuesto');
  }
  async handlePresupuestoSubmit(e) {
    e.preventDefault();
    const monto = window.FinanzasMoneyInputs.number(
      document.getElementById('inputPresupuestoGlobal')?.value,
    );
    if (isFinite(monto) && monto >= 0) {
      const result = await Finanzas.actualizarPresupuesto(monto, {
        expectedPeriod: document.getElementById('modalPcAjustarPresupuesto').dataset.period,
      });
      if (result.error) {
        window.FinanzasForms.showError(result.error);
        return;
      }
      this.closeModalAjustarPresupuesto();
      this.showToast(`✔ Presupuesto de ${Finanzas.getNombrePeriodo()} actualizado.`);
    } else {
      window.FinanzasForms.showError(
        'Por favor ingrese un monto válido para el presupuesto.',
        'inputPresupuestoGlobal',
      );
    }
  }

  // Modal Perfil
  openModalEditarPerfil() {
    const u = Finanzas.state.usuario;
    const inpNom = document.getElementById('inputPerfilNombre');
    if (inpNom) inpNom.value = u.nombre;
    const inpMail = document.getElementById('inputPerfilEmail');
    if (inpMail) inpMail.value = u.email;
    const inpSaldo = document.getElementById('inputPerfilSaldoInicial');
    if (inpSaldo) {
      inpSaldo.value = window.FinanzasMoneyInputs.format(Finanzas.state.saldoInicial || 0);
    }
    window.FinanzasDialogs.open('modalPcEditarPerfil');
  }
  closeModalEditarPerfil() {
    window.FinanzasDialogs.close('modalPcEditarPerfil');
  }
  async handlePerfilSubmit(e) {
    e.preventDefault();
    const nombre = document.getElementById('inputPerfilNombre')?.value || '';
    const email = document.getElementById('inputPerfilEmail')?.value || '';
    const saldoInicialInput = document.getElementById('inputPerfilSaldoInicial');
    const saldoInicial =
      saldoInicialInput && saldoInicialInput.value.trim() !== ''
        ? window.FinanzasMoneyInputs.number(saldoInicialInput.value)
        : null;

    const result = await Finanzas.actualizarPerfil({ nombre, email, saldoInicial });
    if (result.error) {
      window.FinanzasForms.showError(result.error);
      return;
    }
    this.closeModalEditarPerfil();
    this.showToast('✔ Perfil y capital inicial actualizados.');
  }

  // Modal Académico
  openAcademicModal() {
    window.FinanzasDialogs.open('modalPcAcademic');
  }
  closeAcademicModal() {
    window.FinanzasDialogs.close('modalPcAcademic');
  }

  // ==========================================================================
  // OPERACIONES GENERALES
  // ==========================================================================
  async eliminarMovimiento(id) {
    if (confirm('¿Desea eliminar este movimiento del registro?')) {
      if (await Finanzas.eliminarMovimiento(id)) this.showToast('Movimiento eliminado.');
      else this.showToast('No se pudo confirmar la eliminación. Revisa el aviso de guardado.');
    }
  }

  async eliminarMeta(id) {
    if (confirm('¿Desea eliminar esta meta de ahorro?')) {
      if (!(await Finanzas.eliminarMeta(id))) {
        this.showToast('No se confirmó la eliminación. Revisa el aviso de persistencia.');
        return;
      }
      this.showToast('Meta eliminada.');
    }
  }

  async eliminarDeuda(id) {
    if (
      confirm(
        '¿Eliminar esta deuda? Los pagos y el historial se conservarán si corresponde archivarla.',
      )
    ) {
      if (!(await Finanzas.eliminarDeuda(id))) {
        this.showToast('No se confirmó la eliminación. Revisa el aviso de persistencia.');
        return;
      }
      this.showToast(
        Finanzas.state.deudas.some((d) => d.id === id && d.archivada)
          ? 'Deuda archivada; pagos e historial conservados.'
          : 'Deuda eliminada.',
      );
    }
  }

  async toggleOcultarSaldo() {
    const result = await Finanzas.toggleSaldoOculto();
    if (result.error) {
      this.showToast(result.error);
      return;
    }
    this.renderKPIs();
    this.renderPerfilView();
  }

  async cambiarMes(delta) {
    const result = await Finanzas.cambiarPeriodo(delta);
    if (result.error) {
      this.showToast(result.error);
      return;
    }
    this.renderAll();
    this.showToast(`Visualizando período: ${Finanzas.getNombrePeriodo()}`);
  }

  async toggleAlertaPresupuesto(checked) {
    const result = await Finanzas.actualizarPreferencia('alertasPresupuesto', checked);
    if (result.error) {
      this.renderAll();
      this.showToast(result.error);
      return;
    }
    this.showToast(
      checked ? 'Alertas de presupuesto activadas.' : 'Alertas de presupuesto pausadas.',
    );
  }

  async toggleRecordatoriosDeudas(checked) {
    const result = await Finanzas.actualizarPreferencia('recordatoriosDeudas', checked);
    if (result.error) {
      this.renderAll();
      this.showToast(result.error);
      return;
    }
    this.showToast(
      checked
        ? 'Avisos de vencimiento dentro de la app activados.'
        : 'Avisos de vencimiento pausados.',
    );
  }

  toggleAlerta(chk) {
    this.toggleAlertaPresupuesto(chk.checked);
  }

  toggleAlertsSummary() {
    if (Finanzas.state.moduloActivo === 'EMPRESARIAL') {
      window.BusinessUI.alerts();
      return;
    }
    return this.switchView('plan');
  }

  async handleGlobalSearch() {
    const q = (document.getElementById('pcGlobalSearch')?.value || '').toLowerCase();
    if (q.length > 1) {
      if (Finanzas.state.moduloActivo === 'EMPRESARIAL') {
        return window.BusinessUI.search('movements', q);
      }
      const result = await this.switchView('movimientos');
      if (result?.error) return result;
      const tableInput = document.getElementById('inputMovSearchTable');
      if (tableInput) {
        tableInput.value = q;
        this.renderMovimientos();
      }
    }
  }

  // ==========================================================================
  // EXPORTACIONES Y COPIAS
  // ==========================================================================
  exportarCSV() {
    window.FinanzasExportService.descargarMovimientosPeriodoCSV(
      Finanzas.getMovimientosPeriodo(),
      Finanzas.state.periodoAnio,
      Finanzas.state.periodoMes,
    );
    this.showToast('📥 Archivo CSV descargado con éxito.');
  }

  exportarJSON() {
    window.FinanzasExportService.descargarCopiaSeguridadJSON(Finanzas.state);
    this.showToast('Copia JSON descargada.');
  }

  imprimirPDF() {
    this.showToast('Abriendo diálogo para imprimir o guardar como PDF...');
    setTimeout(() => window.print(), 350);
  }

  async restablecerDatos() {
    if (
      confirm(
        '¿Restablecer los datos? Se reemplazará la información actual. Descarga primero una copia desde Perfil y ajustes.',
      )
    ) {
      try {
        await Finanzas.resetState();
        this.showToast('🔄 Datos iniciales restablecidos.');
      } catch (error) {
        this.showToast(error.message);
      }
    }
  }

  showToast(mensaje) {
    if (window.FinanzasStorage?.hasPendingChanges()) {
      mensaje = mensaje
        .replace(/guardada/g, 'registrada en memoria')
        .replace(/guardado/g, 'registrado en memoria');
      mensaje += ' ⚠ Hay cambios sin guardar. Revisa el aviso de almacenamiento.';
    }
    const existing = document.querySelector('.toast-notice');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-notice';
    toast.setAttribute('role', 'status');
    toast.textContent = mensaje;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  // ==========================================================================
  // MÓDULO DE GESTIÓN EMPRESARIAL: RENDERIZADO Y CONTROLADORES
  // ==========================================================================

  renderBusinessModule() {
    window.BusinessUI?.renderAll();
    const negocio = Finanzas.getNegocioActivo();
    if (negocio) {
      window.BusinessReportsView?.render(
        Finanzas,
        negocio,
        this.filtroPeriodoReportes || 'MES_ACTUAL',
      );
    }
  }
  renderBusinessReportes(negocio) {
    window.BusinessReportsView?.render(
      Finanzas,
      negocio,
      this.filtroPeriodoReportes || 'MES_ACTUAL',
    );
  }
  cambiarFiltroReportesPeriodo(periodo) {
    this.filtroPeriodoReportes = periodo;
    const root = document.querySelector('[data-business-report]');
    if (root) root.dataset.reportPeriod = periodo;
    this.renderBusinessReportes(Finanzas.getNegocioActivo());
  }
  cambiarNegocioActivo(id) {
    return window.BusinessUI.selectBusiness(id).catch((e) => this.showToast(e.message));
  }
  openQuickBusinessActions() {
    window.BusinessUI.actions();
  }
  openModalNuevaVenta() {
    window.BusinessUI.form('sale');
  }
  openModalNuevaCompra() {
    window.BusinessUI.form('purchase');
  }
  openModalNuevoProducto(tipo = 'PRODUCTO') {
    window.BusinessUI.form('product', '', '', { tipo });
  }
  openModalNuevoGasto() {
    window.BusinessUI.form('expense');
  }
  openModalNuevoIngresoNegocio() {
    window.BusinessUI.form('income');
  }
  openModalAjusteInventario() {
    window.BusinessUI.form('stock');
  }
  openModalNuevoProveedor() {
    window.BusinessUI.form('supplier');
  }
  openModalNuevoEmpleado() {
    window.BusinessUI.form('employee');
  }
  openModalPagoNomina() {
    window.BusinessUI.form('payroll');
  }
  openModalNuevaFormula() {
    window.BusinessUI.form('formula');
  }
  openModalRegistrarProduccion() {
    window.BusinessUI.form('production');
  }
  openModalNuevoNegocio() {
    window.BusinessUI.form('business');
  }
  openModalAbonoCredito(ventaId) {
    window.BusinessUI.form('payment', ventaId, 'ventas');
  }
}

// Inicialización global de la aplicación de escritorio
const pcApp = new DesktopApp();
