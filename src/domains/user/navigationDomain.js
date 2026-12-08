/** Destinos persistibles de la aplicación; no almacena formularios, filtros ni datos financieros. */
(function () {
  'use strict';
  const views = {
    inicio: { mobile: 'inicio' },
    movimientos: { mobile: 'movimientos' },
    registrar: { mobile: 'inicio' },
    plan: { mobile: 'plan', plan: 'presupuestos' },
    metas: { mobile: 'plan', plan: 'metas' },
    deudas: { mobile: 'plan', plan: 'deudas' },
    informes: { mobile: 'informes' },
    perfil: { mobile: 'perfil' },
    'negocio-dashboard': { business: 'negocio', section: 'dashboard' },
    'negocio-inventario': { business: 'inventario', section: 'inventory' },
    'negocio-ventas': { business: 'ventas', section: 'sales' },
    'negocio-productos': {
      business: 'productos',
      section: 'products',
      tabs: ['products', 'recipes', 'costs', 'profit', 'production-history'],
    },
    'negocio-caja': { business: 'caja', section: 'cash' },
    'negocio-gastos': {
      business: 'gastos',
      section: 'expenses',
      tabs: ['all', 'expenses', 'incomes'],
    },
    'negocio-gestion': {
      business: 'gestion',
      section: 'management',
      tabs: ['payables', 'receivables', 'employees', 'production', 'business'],
    },
    'negocio-papelera': { business: 'papelera', section: 'trash' },
    'negocio-informes': {
      business: 'informes',
      tabs: ['overview', 'sales', 'expenses', 'purchases', 'balances', 'operations', 'cash'],
    },
  };
  const recipeTabs = ['recipes', 'costs', 'production-history'];
  /** Valida una preferencia pequeña y cerrada; devuelve una copia JSON compatible. */
  function validate(value) {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value.version !== 1 ||
      Object.keys(value).some(
        (key) => !['version', 'modulo', 'vista', 'pestana', 'detalle'].includes(key),
      ) ||
      !['PERSONAL', 'EMPRESARIAL'].includes(value.modulo) ||
      typeof value.vista !== 'string' ||
      !Object.hasOwn(views, value.vista)
    ) {
      throw new Error('La pantalla guardada no es válida.');
    }
    const expected = value.vista.startsWith('negocio-') ? 'EMPRESARIAL' : 'PERSONAL';
    if (value.vista !== 'perfil' && value.modulo !== expected) {
      throw new Error('El módulo de la pantalla no coincide.');
    }
    const metadata = views[value.vista];
    const tab = value.pestana ?? metadata.tabs?.[0] ?? '';
    const detail = value.detalle ?? '';
    if (
      (metadata.tabs ? !metadata.tabs.includes(tab) : tab !== '') ||
      (detail !== '' &&
        !(value.vista === 'negocio-gestion' && tab === 'production' && recipeTabs.includes(detail)))
    ) {
      throw new Error('La pestaña guardada no es válida.');
    }
    return { version: 1, modulo: value.modulo, vista: value.vista, pestana: tab, detalle: detail };
  }
  function home(module) {
    return validate({
      version: 1,
      modulo: module,
      vista: module === 'EMPRESARIAL' ? 'negocio-dashboard' : 'inicio',
    });
  }
  /** Compatibilidad con cuentas anteriores: la ausencia de navegación conserva su módulo guardado. */
  function restore(state, requestedModule = null) {
    const module = ['PERSONAL', 'EMPRESARIAL'].includes(requestedModule)
      ? requestedModule
      : state.moduloActivo === 'EMPRESARIAL'
        ? 'EMPRESARIAL'
        : 'PERSONAL';
    try {
      const saved = validate(state.navegacion);
      if (saved.modulo === module) return saved;
    } catch {
      // Una preferencia antigua o ausente abre un destino seguro; nunca altera las finanzas.
    }
    return home(module);
  }
  window.NavigationDomain = { views, validate, restore };
})();
