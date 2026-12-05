/** Indicador de espera compartido; no cancela, reintenta ni confirma operaciones. */
(function () {
  'use strict';
  if (typeof document.querySelectorAll !== 'function') return;
  function init() {
    const panel = document.createElement('div');
    panel.className = 'app-loading-feedback';
    panel.hidden = true;
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.innerHTML =
      '<span class="app-loading-spinner" aria-hidden="true">' +
      Array.from({ length: 12 }, (_, index) => `<i style="--spoke:${index}"></i>`).join('') +
      '</span><span>Procesando, espera un momento…</span>';
    document.body.append(panel);
    let requests = 0,
      saving = false,
      timer = null;
    function update() {
      const busy = document.querySelector('[aria-busy="true"]');
      if (!requests && !saving && !busy) {
        clearTimeout(timer);
        timer = null;
        panel.hidden = true;
        return;
      }
      // El indicador debe ser visible incluso dentro de un diálogo nativo en la capa superior.
      const host =
        busy?.closest('dialog,[role="dialog"]') ||
        document.querySelector('dialog[open]') ||
        document.body;
      if (panel.parentElement !== host) host.append(panel);
      if (timer === null && panel.hidden) {
        timer = setTimeout(() => {
          timer = null;
          panel.hidden = false;
        }, 300);
      }
    }
    window.MiBolsilloApi?.subscribe((count) => {
      requests = count;
      update();
    });
    window.FinanzasStorage?.subscribe((event) => {
      if (event.type !== 'persistence') return;
      saving = event.result.status === 'saving';
      update();
    });
    new MutationObserver(update).observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ['aria-busy'],
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
