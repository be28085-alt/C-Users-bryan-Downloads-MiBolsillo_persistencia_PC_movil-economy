/** Inicio guiado sin preferencias ni borradores persistidos y sin mezclar negocio/personal. */
(function () {
  'use strict';
  let dismissed = false;
  function render(owner, mobile) {
    const root = document.getElementById('view-inicio');
    if (!root) return;
    let guide = root.querySelector('[data-personal-guide]');
    const state = window.Finanzas.state;
    const visible =
      !dismissed && !state.movimientos.length && !state.metas.length && !state.deudas.length;
    if (!visible) {
      guide?.remove();
      return;
    }
    if (guide) return;
    guide = document.createElement('section');
    guide.dataset.personalGuide = 'true';
    guide.className = 'app-onboarding';
    guide.setAttribute('aria-label', 'Primeros pasos');
    guide.innerHTML =
      '<div class="app-onboarding-actions"><button type="button" data-start="profile">Saldo inicial</button><button type="button" data-start="movement">Registrar movimiento</button><button type="button" data-start="budget">Presupuesto</button><button type="button" data-start="dismiss" aria-label="Ocultar guía" title="Ocultar guía"><span aria-hidden="true">✕</span></button></div>';
    guide.addEventListener('click', (event) => {
      const action = event.target.closest('[data-start]')?.dataset.start;
      if (action === 'dismiss') {
        dismissed = true;
        guide.remove();
        root.querySelector('button')?.focus();
      } else if (action === 'profile') owner.openModalEditarPerfil();
      else if (action === 'movement') {
        if (mobile) owner.openModalRegistrar();
        else owner.openModalNuevoMovimiento();
      } else if (action === 'budget') {
        if (mobile) owner.openModalConfigPresupuesto();
        else owner.openModalAjustarPresupuesto();
      }
    });
    const anchor = root.querySelector(mobile ? '.hero-balance-card' : '.pc-kpi-row');
    if (anchor) anchor.before(guide);
    else root.append(guide);
  }
  window.PersonalExperience = Object.freeze({ render });
})();
