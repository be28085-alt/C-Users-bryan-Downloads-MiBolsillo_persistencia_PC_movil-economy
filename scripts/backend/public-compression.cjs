'use strict';
const { gzipSync, constants } = require('node:zlib');
const { createHash } = require('node:crypto');
/** Compresión acotada de archivos públicos; nunca HTML, API ni bootstrap privado. */
function createPublicCompression() {
  const cache = new Map();
  let bytes = 0;
  return {
    encode(body, accept = '') {
      const allowed = String(accept)
        .split(',')
        .some((item) => {
          const [name, ...options] = item.trim().split(';');
          const quality = options
            .map((option) => option.trim())
            .find((option) => /^q=/i.test(option));
          return (
            name.toLowerCase() === 'gzip' &&
            (!quality || (Number(quality.slice(2)) > 0 && Number(quality.slice(2)) <= 1))
          );
        });
      if (!allowed || body.length < 1024 || body.length > 2 * 1024 * 1024) {
        return { body, gzip: false };
      }
      // La clave depende de los bytes: cambiar contenido invalida incluso conservando tamaño/mtime.
      const key = createHash('sha256').update(body).digest('hex');
      let encoded = cache.get(key);
      if (encoded) cache.delete(key);
      else encoded = gzipSync(body, { level: constants.Z_BEST_SPEED });
      if (encoded.length >= body.length) return { body, gzip: false };
      // Se contabilizan como máximo 128 entradas públicas, sin resultados de usuario.
      cache.set(key, encoded);
      bytes = [...cache.values()].reduce((total, value) => total + value.length, 0);
      while (cache.size > 128 || bytes > 2 * 1024 * 1024) {
        const first = cache.keys().next().value;
        bytes -= cache.get(first).length;
        cache.delete(first);
      }
      return { body: encoded, gzip: true };
    },
    clear() {
      cache.clear();
      bytes = 0;
    },
    stats() {
      return { entries: cache.size, bytes };
    },
  };
}
module.exports = { createPublicCompression };
