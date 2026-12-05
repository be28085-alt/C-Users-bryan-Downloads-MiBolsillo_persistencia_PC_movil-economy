/** Diálogos personales compartidos: foco, teclado y fondo inactivo sin tocar datos. */
(function () {
  'use strict';
  let current = null;
  let trigger = null;
  let background = [];
  let outsidePress = null;
  const focusable = 'button,input:not([type="hidden"]),select,textarea,a[href],[tabindex="0"]';
  function controls(root) {
    return [...root.querySelectorAll(focusable)].filter(
      (element) =>
        !element.disabled && !element.closest('[inert]') && element.getClientRects().length,
    );
  }
  function restoreBackground() {
    for (const [element, inert] of background) element.inert = inert;
    background = [];
  }
  /** El controlador decide si descartar el borrador; cerrar nunca publica una escritura. */
  function close(id) {
    const root = document.getElementById(id);
    if (!root) return;
    root.classList.add('hidden');
    if (current !== root) return;
    current = null;
    restoreBackground();
    document.body.classList.remove('app-dialog-open');
    if (trigger?.isConnected) trigger.focus();
    trigger = null;
  }
  function open(id) {
    const root = document.getElementById(id);
    if (!root || current === root) return;
    if (current) {
      close(current.id);
      if (current) return;
    }
    trigger = document.activeElement;
    current = root;
    const panel = root.firstElementChild;
    const heading = panel.querySelector('h1,h2,h3');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.tabIndex = -1;
    if (heading) {
      if (!heading.id) heading.id = id + '-title';
      panel.setAttribute('aria-labelledby', heading.id);
    }
    for (const button of panel.querySelectorAll('.btn-close-modal,.btn-close-circle')) {
      button.setAttribute('aria-label', 'Cerrar formulario');
    }
    root.classList.remove('hidden');
    // Inactiva hermanos en cada nivel, respetando los que ya estaban inactivos.
    for (let node = root; node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (
          sibling === node ||
          ['SCRIPT', 'STYLE', 'LINK'].includes(sibling.tagName) ||
          sibling.classList.contains('app-loading-feedback')
        ) {
          continue;
        }
        background.push([sibling, sibling.inert]);
        sibling.inert = true;
      }
      if (node.parentElement === document.body) break;
    }
    document.body.classList.add('app-dialog-open');
    (
      controls(panel).find((element) => element.matches('input,select,textarea')) ||
      controls(panel)[0] ||
      panel
    ).focus();
  }
  /** Solo cierra si el gesto empieza y termina en el fondo, nunca al arrastrar un campo. */
  function outsideRoot(event) {
    const target = event.target;
    if (current && target === current) return current;
    if (target?.matches?.('#mobileBusinessOptions:not(.hidden)')) return target;
    if (!target?.matches?.('dialog[open]')) return null;
    const rect = target.getBoundingClientRect();
    return event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
      ? target
      : null;
  }
  function dismiss(root) {
    if (root.matches('[aria-busy="true"]') || root.querySelector('[aria-busy="true"]')) return;
    if (window.Finanzas?._unconfirmedPersonal || window.Finanzas?._unconfirmedBusiness) return;
    if (root.tagName === 'DIALOG') {
      // Reutiliza la cancelación existente: formularios anidados vuelven al formulario padre.
      if (root.dispatchEvent(new Event('cancel', { cancelable: true }))) root.close();
    } else {
      const button = root.querySelector(
        '.btn-close-modal,.btn-close-circle,[onclick*="closeQuickActionMenu"]',
      );
      if (button) button.click();
      else close(root.id);
    }
  }
  if (typeof document.querySelectorAll === 'function') {
    document.addEventListener('pointerdown', (event) => {
      outsidePress = outsideRoot(event);
    });
    document.addEventListener('pointercancel', () => {
      outsidePress = null;
    });
    document.addEventListener('click', (event) => {
      const root = outsideRoot(event);
      if (root && root === outsidePress) dismiss(root);
      outsidePress = null;
    });
    document.addEventListener('keydown', (event) => {
      if (!current) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (current.querySelector('form[aria-busy="true"]')) return;
        const dismiss = current.querySelector('.btn-close-modal,.btn-close-circle');
        if (dismiss) dismiss.click();
        else close(current.id);
      } else if (event.key === 'Tab') {
        const items = controls(current);
        const first = items[0],
          last = items[items.length - 1];
        if (!items.length) {
          event.preventDefault();
          current.firstElementChild.focus();
        } else if (
          event.shiftKey &&
          (document.activeElement === first || !items.includes(document.activeElement))
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last || !items.includes(document.activeElement))
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }
  window.FinanzasDialogs = Object.freeze({ open, close });
})();
