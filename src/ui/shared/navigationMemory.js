/** Traduce destinos comunes a ambas interfaces y guarda exclusivamente mediante la fachada. */
(function () {
  'use strict';
  const domain = window.NavigationDomain;
  function destination(view, module, options = {}) {
    const metadata = domain.views[view];
    if (!Object.hasOwn(domain.views, view)) throw new Error('Pantalla no disponible.');
    const root = metadata.section
      ? document.querySelector(`[data-business-section="${metadata.section}"]`)
      : null;
    const tab =
      options.pestana ??
      (view === 'negocio-informes'
        ? document.querySelector('[data-business-report]')?.dataset.reportSection
        : root?.dataset.tab);
    return domain.validate({
      version: 1,
      modulo: view === 'perfil' ? module : view.startsWith('negocio-') ? 'EMPRESARIAL' : 'PERSONAL',
      vista: view,
      pestana: metadata.tabs?.includes(tab) ? tab : (metadata.tabs?.[0] ?? ''),
      detalle:
        view === 'negocio-gestion' && tab === 'production'
          ? (options.detalle ?? root?.dataset.recipeTab ?? '')
          : '',
    });
  }
  function apply(route) {
    const metadata = domain.views[route.vista];
    const root = metadata.section
      ? document.querySelector(`[data-business-section="${metadata.section}"]`)
      : null;
    if (root && route.pestana) root.dataset.tab = route.pestana;
    if (root && route.detalle) root.dataset.recipeTab = route.detalle;
    if (route.vista === 'negocio-informes') {
      const report = document.querySelector('[data-business-report]');
      if (report) report.dataset.reportSection = route.pestana;
    }
    // El acceso directo elige el módulo una sola vez; no debe imponerse a la próxima reapertura.
    for (const surface of [window, ...(window.parent !== window ? [window.parent] : [])]) {
      try {
        const url = new URL(surface.location.href);
        if (url.searchParams.has('modulo')) {
          url.searchParams.delete('modulo');
          surface.history.replaceState(surface.history.state, '', url);
        }
      } catch {
        // La URL de un contenedor externo puede ser inaccesible; la confirmación guardada permanece válida.
      }
    }
  }
  async function save(route) {
    let result;
    try {
      result = await window.Finanzas.guardarNavegacion(route);
    } catch {
      result = {
        error: 'No se pudo guardar la pantalla. Reintenta o recarga para revisar lo confirmado.',
      };
    }
    if (result?.error) {
      const message = 'No se cambió de pantalla: ' + result.error;
      if (typeof pcApp !== 'undefined') pcApp.showToast(message);
      else window.mobileApp?.mostrarToast(message);
    }
    return result;
  }
  function initial() {
    const requested = new URLSearchParams(window.location.search).get('modulo')?.toUpperCase();
    const state = window.Finanzas.state;
    const route = domain.restore(state, requested);
    const explicit = ['PERSONAL', 'EMPRESARIAL'].includes(requested);
    return {
      route,
      restore:
        !explicit ||
        (requested === state.moduloActivo &&
          JSON.stringify(state.navegacion) === JSON.stringify(route)),
    };
  }
  /** Conserva la pestaña secundaria antes de renderizar; los errores dejan visible el destino anterior. */
  async function selectBusiness(root, tab, recipe = false) {
    const view = Object.keys(domain.views).find(
      (key) => domain.views[key].section === root.dataset.businessSection,
    );
    const route = destination(
      view,
      'EMPRESARIAL',
      recipe ? { pestana: 'production', detalle: tab } : { pestana: tab },
    );
    const result = await save(route);
    if (!result?.error) apply(route);
    return result;
  }
  window.NavigationMemory = { destination, apply, save, initial, selectBusiness };
})();
