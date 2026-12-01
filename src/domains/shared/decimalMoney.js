/**
 * Aritmética decimal sin E/S para cálculos compartidos. No almacena estado financiero.
 * Los datos siguen en su representación JSON; BigInt solo vive durante el cálculo.
 * La escala se recibe explícitamente: el uso personal actual en COP redondea a 2.
 */
(function () {
  'use strict';
  const MAX_SAFE_UNITS = BigInt(Number.MAX_SAFE_INTEGER);
  function parse(value) {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      throw new Error('El importe debe ser finito.');
    }
    const text = String(value).trim();
    const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text);
    if (!match || text.length > 128 || Math.abs(Number(match[4] || 0)) > 324) {
      throw new Error('Representación decimal inválida.');
    }
    const fraction = match[3] || '';
    const scale = fraction.length - Number(match[4] || 0);
    let amount = BigInt(match[2] + fraction) * (match[1] === '-' ? -1n : 1n);
    if (scale < 0) amount *= 10n ** BigInt(-scale);
    return { amount, scale: Math.max(0, scale) };
  }
  function checkScale(scale) {
    if (!Number.isInteger(scale) || scale < 0 || scale > 8) {
      throw new Error('Escala decimal inválida.');
    }
  }
  function rescale(amount, from, to) {
    if (from <= to) return amount * 10n ** BigInt(to - from);
    const divisor = 10n ** BigInt(from - to);
    const absolute = amount < 0n ? -amount : amount;
    return ((absolute + divisor / 2n) / divisor) * (amount < 0n ? -1n : 1n);
  }
  function asNumber(amount, scale) {
    if (amount > MAX_SAFE_UNITS || amount < -MAX_SAFE_UNITS) {
      throw new Error('El resultado supera el rango monetario exacto admitido.');
    }
    const result = Number(amount) / 10 ** scale;
    if (units(result, scale) !== amount) {
      throw new Error('El resultado no conserva la precisión monetaria requerida.');
    }
    return result;
  }
  /**
   * @param {number|string} value Decimal canónico, nunca texto localizado.
   * @param {number} scale Escala de destino; 2 por defecto para COP personal.
   * @returns {bigint} Entero escalado; aplica HALF_UP simétrico, sin persistirlo.
   */
  function units(value, scale = 2) {
    checkScale(scale);
    const parsed = parse(value);
    return rescale(parsed.amount, parsed.scale, scale);
  }
  /** @returns {number} Decimal redondeado; rechaza pérdida del entero escalado seguro. */
  function round(value, scale = 2) {
    return asNumber(units(value, scale), scale);
  }
  /**
   * Suma antes de redondear para no truncar por registro la precisión histórica.
   * @param {Array<number|string>} values Importes con signo; no modifica sus fuentes.
   * @param {number} scale Escala del resultado, independiente de la moneda futura.
   * @param {Array<number|string>} subtract Importes a restar sin convertirlos a Number.
   * @returns {number} Suma HALF_UP; valores JSON de entrada permanecen intactos.
   * @throws {Error} Si un decimal o el rango del resultado no permiten exactitud.
   */
  function sum(values, scale = 2, subtract = []) {
    checkScale(scale);
    const parsed = [
      ...values.map(parse),
      ...subtract.map((value) => {
        const parsedValue = parse(value);
        return { ...parsedValue, amount: -parsedValue.amount };
      }),
    ];
    const common = parsed.reduce((maximum, value) => Math.max(maximum, value.scale), scale);
    const total = parsed.reduce(
      (result, value) => result + rescale(value.amount, value.scale, common),
      0n,
    );
    return asNumber(rescale(total, common, scale), scale);
  }
  /** Compara sin redondear ni convertir a Number; útil para límites y reconciliación. */
  function compare(left, right) {
    const a = parse(left),
      b = parse(right);
    const scale = Math.max(a.scale, b.scale);
    const delta = rescale(a.amount, a.scale, scale) - rescale(b.amount, b.scale, scale);
    return delta < 0n ? -1 : delta > 0n ? 1 : 0;
  }
  window.FinanzasDecimal = Object.freeze({ units, round, sum, compare });
})();
