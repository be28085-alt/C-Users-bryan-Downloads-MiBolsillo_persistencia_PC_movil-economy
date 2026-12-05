/** Transporte de cuentas y persistencia. La URL pública no contiene credenciales. */
(function () {
  'use strict';
  const configured = window.MiBolsilloApiOrigin || '';
  let origin = '';
  let pending = 0;
  const observers = new Set();
  function notify(observer) {
    try {
      observer(pending);
    } catch {
      // Un indicador opcional nunca puede cambiar el resultado del transporte o del COMMIT.
      console.warn('request-status-observer-failed');
    }
  }
  function publish() {
    for (const observer of observers) notify(observer);
  }
  if (configured) {
    const parsed = new URL(configured);
    if (
      parsed.protocol !== 'https:' ||
      parsed.origin !== configured ||
      parsed.username ||
      parsed.password
    ) {
      throw new Error('La API debe ser un origen HTTPS sin rutas ni credenciales.');
    }
    origin = parsed.origin;
  }
  function url(path) {
    if (typeof path !== 'string' || !path.startsWith('/api/') || path.includes('\\')) {
      throw new Error('Ruta API no permitida.');
    }
    const resolved = new URL(path, origin || window.location.origin);
    if (
      resolved.origin !== (origin || window.location.origin) ||
      !resolved.pathname.startsWith('/api/')
    ) {
      throw new Error('Ruta API no permitida.');
    }
    return origin ? resolved.href : path;
  }
  /** No reintenta escrituras: la identidad y recuperación pertenecen al repositorio. */
  async function request(path, options = {}) {
    const endpoint = url(path);
    pending++;
    publish();
    try {
      return await window.fetch(endpoint, {
        ...options,
        credentials: origin ? 'include' : 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal: options.signal || AbortSignal.timeout(30000),
      });
    } finally {
      pending--;
      publish();
    }
  }
  window.MiBolsilloApi = Object.freeze({
    url,
    fetch: request,
    remote: Boolean(origin),
    subscribe(observer) {
      if (typeof observer !== 'function') {
        throw new TypeError('Se requiere una función observadora.');
      }
      observers.add(observer);
      notify(observer);
      return () => observers.delete(observer);
    },
  });
})();
