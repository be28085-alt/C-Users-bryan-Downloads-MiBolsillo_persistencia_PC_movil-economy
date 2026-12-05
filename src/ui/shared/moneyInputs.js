/**
 * Edición numérica colombiana compartida. El texto visible no es otro almacén:
 * cada formulario convierte su entrada antes de invocar el caso de uso existente.
 */
(function () {
  'use strict';
  const moneySelector = 'input[data-money-scale],input[data-bm-number="money"]';
  const selector = `${moneySelector},input[data-number-scale],input[data-bm-number="quantity"],input[data-prod-number]`;
  const scaleOf = (input) => Number(input.dataset.moneyScale || input.dataset.numberScale || 4);
  const isMoney = (input) => Boolean(input?.matches?.(moneySelector));
  const isNumeric = (input) => Boolean(input?.matches?.(selector));

  /** Lee texto localizado sin redondear ni descartar decimales sobrantes. */
  function canonical(value, scale = 2) {
    const source = String(value ?? '').trim();
    const text = /^-?[\d.]+,$/.test(source) ? source.slice(0, -1) : source;
    if (!text) return '';
    const negative = text.startsWith('-');
    return (
      (negative ? '-' : '') +
      window.BusinessNumbers.parseMoneyInput(negative ? text.slice(1) : text, { scale })
    );
  }
  /** Adaptador personal compatible con las validaciones numéricas de los controladores. */
  function number(value) {
    try {
      const parsed = canonical(value);
      return parsed === '' ? 0 : window.FinanzasDecimal.round(parsed, 2);
    } catch {
      // NaN conserva el rechazo del formulario; nunca se guarda como cero un texto inválido.
      return NaN;
    }
  }
  /** Cantidades localizadas de formulario; el lector canónico histórico sigue independiente. */
  function parseNumber(value, { scale = 4, allowEmpty = false } = {}) {
    const parsed = canonical(value, scale);
    if ((!parsed && !allowEmpty) || parsed.startsWith('-')) {
      throw new Error('Escribe un número válido y no negativo.');
    }
    return parsed;
  }
  const format = (value, scale = 2) =>
    window.BusinessNumbers.moneyInput(value, scale, ',').replace(/,00$/, '');
  const formatQuantity = (value, scale = 4) =>
    value === '' || value == null
      ? ''
      : window.BusinessNumbers.formatQuantity(value, { maximumFractionDigits: scale });
  function caretAt(text, logical) {
    let index = 0;
    for (let count = 0; index < text.length && count < logical; index++) {
      if (text[index] !== '.') count++;
    }
    return index;
  }
  function display(raw, caret, scale) {
    if (!raw || raw === '-') return { value: raw, caret: raw.length };
    const match = /^(-?)(\d*)(?:,(\d*))?$/.exec(raw);
    if (!match || (match[3] || '').length > scale) throw new Error('Revisa los decimales.');
    const whole = (match[2] || '0').replace(/^0+(?=\d)/, '');
    const removed = match[2].length - whole.length;
    const fraction = match[3];
    const value = `${match[1]}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${fraction === undefined ? '' : ',' + fraction}`;
    return { value, caret: caretAt(value, Math.max(0, caret - Math.max(removed, 0))) };
  }
  /** Agrupa enteros durante la edición y conserva los decimales introducidos expresamente. */
  function edit(value, start, end, inputType, data, scale = 2) {
    const raw = value.replace(/\./g, '');
    let from = value.slice(0, start).replace(/\./g, '').length;
    let to = value.slice(0, end).replace(/\./g, '').length;
    if (inputType.startsWith('insert')) {
      if (/^[.,]$/.test(data)) {
        const current = value || '0';
        const next = current.includes(',') ? current : current + ',';
        return { value: next, caret: next.indexOf(',') + 1 };
      }
      if (inputType === 'insertFromPaste' && from === 0 && to === raw.length) {
        const next = formatQuantity(canonical(data, scale), scale);
        return { value: next, caret: next.length };
      }
      let inserted = data;
      if (!/^-?\d*$/.test(data)) inserted = canonical(data, scale).replace('.', ',');
      return display(raw.slice(0, from) + inserted + raw.slice(to), from + inserted.length, scale);
    }
    if (from === 0 && to === raw.length) return { value: '', caret: 0 };
    if (from === to) {
      if (inputType === 'deleteContentBackward') {
        if (raw[from - 1] === ',' && from !== raw.length) {
          return { value, caret: value.indexOf(',') };
        }
        from = Math.max(0, from - 1);
      } else if (inputType === 'deleteContentForward') {
        if (raw[to] === ',') return { value, caret: value.indexOf(',') + 1 };
        to++;
      } else return { value, caret: start };
    }
    const next = raw.slice(0, from) + raw.slice(to);
    if (/^-?,0*$/.test(next)) return { value: '', caret: 0 };
    return display(next, from, scale);
  }

  window.FinanzasMoneyInputs = {
    canonical,
    number,
    parseNumber,
    format,
    formatQuantity,
    edit,
    isMoney,
    isNumeric,
  };
  if (typeof document.querySelectorAll !== 'function') return;
  const pendingEdits = new WeakSet();
  const replaceZeros = new WeakSet();

  function validate(input) {
    try {
      const parsed = canonical(input.value, scaleOf(input));
      if (parsed) {
        for (const bound of ['min', 'max']) {
          const value = input.getAttribute(bound);
          if (value !== null) {
            const comparison = window.FinanzasDecimal.compare(parsed, value);
            if ((bound === 'min' && comparison < 0) || (bound === 'max' && comparison > 0)) {
              throw new Error(
                `El importe debe ser ${bound === 'min' ? 'como mínimo' : 'como máximo'} ${format(value, scaleOf(input))}.`,
              );
            }
          }
        }
      }
      input.setCustomValidity('');
      return parsed;
    } catch (error) {
      input.setCustomValidity(error.message);
      return null;
    }
  }
  function normalize(input) {
    const parsed = validate(input);
    if (parsed !== null) {
      const value = parsed
        ? (isMoney(input) ? format : formatQuantity)(parsed, scaleOf(input))
        : '';
      if (input.value !== value) input.value = value;
    }
  }
  function decorate(root) {
    const inputs = root.matches?.(selector) ? [root] : root.querySelectorAll(selector);
    for (const input of inputs) {
      if (input.dataset.moneyReady) continue;
      input.type = 'text';
      input.inputMode = 'decimal';
      input.dataset.moneyReady = 'true';
      input.placeholder = '0';
      normalize(input);
    }
  }
  function applyEdit(input, type, data = '') {
    try {
      const result = edit(
        input.value,
        input.selectionStart ?? 0,
        input.selectionEnd ?? input.value.length,
        type,
        data,
        scaleOf(input),
      );
      input.value = result.value;
      input.setSelectionRange(result.caret, result.caret);
      pendingEdits.add(input);
      try {
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } finally {
        pendingEdits.delete(input);
      }
    } catch (error) {
      input.setCustomValidity(error.message);
    }
  }
  function init() {
    decorate(document);
    document.addEventListener('focusin', (event) => {
      if (!isNumeric(event.target)) return;
      normalize(event.target);
      // Un cero propuesto se sustituye con la primera cifra, sin añadirla a sus centavos.
      if (/^-?0(?:,0+)?$/.test(event.target.value)) {
        replaceZeros.add(event.target);
        event.target.select();
      } else replaceZeros.delete(event.target);
    });
    document.addEventListener(
      'beforeinput',
      (event) => {
        const input = event.target;
        if (!isNumeric(input) || input.readOnly || event.isComposing) return;
        if (
          event.inputType.startsWith('delete') ||
          (event.inputType.startsWith('insert') && event.data !== null)
        ) {
          event.preventDefault();
          if (replaceZeros.has(input) && event.inputType.startsWith('insert')) input.select();
          replaceZeros.delete(input);
          applyEdit(input, event.inputType, event.data || '');
        }
      },
      true,
    );
    document.addEventListener(
      'paste',
      (event) => {
        if (!isNumeric(event.target) || event.target.readOnly) return;
        event.preventDefault();
        if (replaceZeros.has(event.target)) event.target.select();
        replaceZeros.delete(event.target);
        applyEdit(event.target, 'insertFromPaste', event.clipboardData.getData('text'));
      },
      true,
    );
    document.addEventListener(
      'input',
      (event) => {
        const input = event.target;
        if (!isNumeric(input) || event.isComposing) return;
        replaceZeros.delete(input);
        // La edición propia conserva el cursor; pegado, autocompletado y otros eventos se normalizan.
        if (!pendingEdits.has(input)) normalize(input);
        else validate(input);
      },
      true,
    );
    document.addEventListener('compositionend', (event) => {
      if (isNumeric(event.target)) normalize(event.target);
    });
    document.addEventListener('focusout', (event) => {
      if (isNumeric(event.target)) normalize(event.target);
    });
    document.addEventListener(
      'submit',
      (event) => {
        for (const input of event.target.querySelectorAll(selector)) validate(input);
        if (!event.target.checkValidity()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          event.target.reportValidity();
        }
      },
      true,
    );
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node.nodeType === 1) decorate(node);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
