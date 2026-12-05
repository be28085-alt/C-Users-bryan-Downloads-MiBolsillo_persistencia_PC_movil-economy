/**
 * Coordina el envío de formularios PC/móvil sin persistir sus borradores.
 * WeakMap conserva solo la firma y clave del formulario vivo; las contraseñas y archivos
 * no forman parte de la firma. El plazo de recuperación de sesión pertenece a accountSession.
 */
(function () {
  'use strict';
  const drafts = new WeakMap();
  let activeForm = null;
  let retainedForm = null;
  let feedbackSequence = 0;
  /** Error visible vinculado al campo; no sustituye la validación de dominio ni del servidor. */
  function showError(message, fieldId) {
    const field = typeof fieldId === 'string' ? document.getElementById(fieldId) : fieldId;
    const form = field?.closest('form') || activeForm || retainedForm;
    if (!form) return;
    let feedback = form.querySelector('[data-form-feedback]');
    if (!feedback) {
      feedback = document.createElement('p');
      feedback.dataset.formFeedback = 'true';
      feedback.id = 'form-feedback-' + ++feedbackSequence;
      feedback.className = 'app-form-feedback';
      feedback.setAttribute('role', 'alert');
      feedback.tabIndex = -1;
    }
    const fieldGroup = field?.closest('.pc-form-group,.form-row-custom');
    if (fieldGroup) fieldGroup.append(feedback);
    else form.prepend(feedback);
    feedback.textContent = message;
    feedback.hidden = false;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      const descriptions = new Set(
        (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean),
      );
      descriptions.add(feedback.id);
      field.setAttribute('aria-describedby', [...descriptions].join(' '));
    }
    (field || feedback).focus();
  }
  function clearErrors(form) {
    const feedback = form?.querySelector('[data-form-feedback]');
    if (!feedback) return;
    feedback.hidden = true;
    for (const field of form.querySelectorAll('[aria-invalid="true"]')) {
      field.removeAttribute('aria-invalid');
      const descriptions = (field.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== feedback.id);
      if (descriptions.length) field.setAttribute('aria-describedby', descriptions.join(' '));
      else field.removeAttribute('aria-describedby');
    }
  }
  /**
   * Conserva la identidad del intento solo en memoria y mientras el formulario no cambie.
   * @param {object} owner Controlador propietario del envío.
   * @param {string} name Nombre estable del handler, no de un dato financiero.
   * @param {Function} handler Handler original; conserva su this y argumentos.
   * @param {Array<*>} args Argumentos recibidos por el controlador.
   * @returns {Promise<*>} Resultado del handler, sin convertirlo en éxito de guardado.
   * @throws {Error} Antes de crear la promesa si cambia una intención todavía incierta.
   * La clave se instala solo durante la llamada síncrona que captura la unidad de trabajo.
   */
  function invoke(owner, name, handler, args) {
    const form =
      args[0]?.currentTarget?.tagName === 'FORM'
        ? args[0].currentTarget
        : document.activeElement?.closest?.('form');
    const scope = form || document.getElementById?.('view-registrar') || owner;
    const signature = JSON.stringify([
      name,
      ...Array.from(scope.querySelectorAll?.('input,select,textarea') || [])
        .filter((input) => !['password', 'file'].includes(input.type))
        .map((input) => [input.id || input.name, input.value, input.checked]),
    ]);
    const previous = drafts.get(scope);
    if (
      previous &&
      window.Finanzas._unconfirmedPersonal?.key === previous.key &&
      previous.signature !== signature
    ) {
      throw new Error(
        'La operación anterior sigue sin confirmar. Conserva los valores originales para reintentar o recarga para revisar lo guardado.',
      );
    }
    const draft =
      previous?.signature === signature ? previous : { signature, key: crypto.randomUUID() };
    drafts.set(scope, draft);
    const core = window.Finanzas,
      before = core._personalOperationKey;
    core._personalOperationKey = draft.key;
    let task;
    try {
      task = handler.apply(owner, args);
    } finally {
      core._personalOperationKey = before;
    }
    return Promise.resolve(task).then((result) => {
      if (window.FinanzasStorage.getPersistenceStatus().ok) {
        drafts.delete(scope);
        const modal = form?.closest('[id^="modal"],dialog');
        if (
          modal &&
          (modal.classList.contains('hidden') || (modal.tagName === 'DIALOG' && !modal.open))
        ) {
          form.reset();
        }
      }
      return result;
    });
  }
  /**
   * Un único bloqueo de doble envío para ambos controladores.
   * @param {object} owner Controlador con _pendingForms y su método de avisos existente.
   * @param {string} name Handler protegido contra doble envío simultáneo.
   * @param {Function} handler Función original enlazada al controlador.
   * @returns {Function} Handler asíncrono que siempre rehabilita los controles en finally.
   */
  function wrap(owner, name, handler) {
    return async (...args) => {
      args[0]?.preventDefault?.();
      if (owner._pendingForms.has(name)) return;
      owner._pendingForms.add(name);
      const form =
        args[0]?.currentTarget?.tagName === 'FORM'
          ? args[0].currentTarget
          : document.activeElement?.closest?.('form');
      const buttons = Array.from(form?.querySelectorAll('button[type="submit"]') || []);
      const labels = buttons.map((button) => button.textContent);
      clearErrors(form);
      form?.setAttribute('aria-busy', 'true');
      buttons.forEach((button) => {
        button.disabled = true;
        button.textContent = 'Guardando…';
      });
      activeForm = form;
      try {
        return await invoke(owner, name, handler, args);
      } catch (error) {
        const message = error.message || window.MiBolsilloErrors.messages.persistence;
        if (form) showError(message);
        else (owner.showToast || owner.mostrarToast).call(owner, message);
      } finally {
        retainedForm = form && !window.FinanzasStorage.getPersistenceStatus().ok ? form : null;
        activeForm = null;
        owner._pendingForms.delete(name);
        form?.removeAttribute('aria-busy');
        buttons.forEach((button, index) => {
          button.disabled = false;
          button.textContent = labels[index];
        });
      }
    };
  }
  window.FinanzasForms = Object.freeze({
    wrap,
    invoke,
    showError,
    getActiveForm: () =>
      activeForm ||
      (retainedForm?.isConnected && !retainedForm.closest('.hidden') ? retainedForm : null),
  });
  document.addEventListener('input', (event) => {
    const form = event.target.closest?.('form');
    if (form) clearErrors(form);
  });
  document.addEventListener(
    'invalid',
    (event) => {
      if (!event.target.form) return;
      const feedback = event.target.form.querySelector('[data-form-feedback]');
      event.preventDefault();
      if (!feedback || feedback.hidden) showError(event.target.validationMessage, event.target);
    },
    true,
  );
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest?.('button[onclick*="closeModal"]');
      const form = button?.closest('[id^="modal"]')?.querySelector('form');
      if (form) {
        if (form.getAttribute('aria-busy') === 'true' || window.Finanzas?._unconfirmedPersonal) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (window.Finanzas?._unconfirmedPersonal) {
            showError(
              'La operación sigue sin confirmar. Conserva el formulario y reintenta el mismo guardado.',
              null,
            );
          }
          return;
        }
        drafts.delete(form);
        form.reset();
        clearErrors(form);
        if (retainedForm === form) retainedForm = null;
      }
    },
    true,
  );
})();
