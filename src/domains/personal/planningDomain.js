/** Planes mensuales versionados y consultas temporales, sin DOM ni almacenamiento. */
(function () {
  'use strict';
  function effective(state, year = state.periodoAnio, month = state.periodoMes) {
    const key = window.PersonalBudgetDomain.clavePeriodo(year, month);
    const snapshot = state.presupuestosPorPeriodo?.[key]?.planCategorias;
    if (snapshot) return snapshot;
    const latest = Object.keys(state.planesCategorias || {})
      .filter((k) => k <= key)
      .sort()
      .at(-1);
    return latest ? state.planesCategorias[latest] : null;
  }
  function validate(plans = {}) {
    if (!plans || typeof plans !== 'object' || Array.isArray(plans)) {
      throw new Error('Planes de categorías inválidos.');
    }
    for (const [month, plan] of Object.entries(plans)) {
      if (
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
        Number(month.slice(0, 4)) < 100 ||
        !Array.isArray(plan.categorias) ||
        !plan.categorias.length ||
        plan.categorias.length > 100 ||
        typeof plan.sumar !== 'boolean'
      ) {
        throw new Error('Plan mensual inválido.');
      }
      const ids = new Set(),
        names = new Set();
      if (plan.retiradas !== undefined) {
        if (!Array.isArray(plan.retiradas) || plan.retiradas.length > 1000) {
          throw new Error('Historial inválido.');
        }
        for (const c of plan.retiradas) {
          if (
            typeof c.id !== 'string' ||
            typeof c.nombre !== 'string' ||
            c.id.length > 100 ||
            c.nombre.length > 100
          ) {
            throw new Error('Categoría histórica inválida.');
          }
        }
      }
      for (const c of plan.categorias) {
        if (
          typeof c.id !== 'string' ||
          !c.id.trim() ||
          c.id.length > 100 ||
          ['__proto__', 'constructor', 'prototype'].includes(c.id) ||
          ids.has(c.id) ||
          typeof c.nombre !== 'string' ||
          !c.nombre.trim() ||
          c.nombre.length > 100
        ) {
          throw new Error('Nombre o identificador de categoría inválido.');
        }
        ids.add(c.id);
        const name = c.nombre.trim().toLocaleLowerCase('es');
        if (names.has(name)) throw new Error('No repitas categorías.');
        names.add(name);
        if (
          typeof c.limite !== 'number' ||
          !Number.isFinite(c.limite) ||
          c.limite < 0 ||
          c.limite > 1e12 ||
          window.FinanzasDecimal.round(c.limite) !== c.limite
        ) {
          throw new Error('Límite mensual inválido.');
        }
      }
      if (window.FinanzasDecimal.sum(plan.categorias.map((c) => c.limite)) > 1e12) {
        throw new Error('El total supera el límite permitido.');
      }
    }
  }
  function categories(state, defaults, history = false) {
    const result = (effective(state)?.categorias || defaults).map((c) => ({
      ...defaults.find((original) => original.id === c.id),
      ...c,
      icon: c.icon || defaults.find((original) => original.id === c.id)?.icon || '·',
    }));
    if (history) {
      for (const m of state.movimientos || []) {
        if (m.tipo === 'GASTO' && !result.some((c) => c.id === m.categoria)) {
          result.push({
            id: m.categoria,
            nombre:
              Object.values(state.planesCategorias || {})
                .flatMap((p) => [...p.categorias, ...(p.retiradas || [])])
                .find((c) => c.id === m.categoria)?.nombre || m.categoria,
            icon: '·',
          });
        }
      }
    }
    return result;
  }
  function limits(state, year, month) {
    return Object.fromEntries(
      (effective(state, year, month)?.categorias || []).map((c) => [c.id, c.limite]),
    );
  }
  function save(state, categorias, sumar) {
    const key = window.PersonalBudgetDomain.clavePeriodo(state.periodoAnio, state.periodoMes);
    const plan = {
      categorias: categorias.map((c) => ({ id: c.id, nombre: c.nombre.trim(), limite: c.limite })),
      sumar: Boolean(sumar),
    };
    const previousPlan = effective(state);
    plan.retiradas = [
      ...(previousPlan?.retiradas || []),
      ...(previousPlan?.categorias || []),
    ].filter(
      (c, i, all) =>
        !plan.categorias.some((active) => active.id === c.id) &&
        all.findIndex((row) => row.id === c.id) === i,
    );
    validate({ [key]: plan });
    state.planesCategorias ||= {};
    state.planesCategorias[key] = plan;
    const previous = state.presupuestosPorPeriodo[key] || { limite: 0 };
    state.presupuestosPorPeriodo[key] = {
      ...previous,
      planCategorias: plan,
      limitesCategorias: Object.fromEntries(plan.categorias.map((c) => [c.id, c.limite])),
      limite: plan.sumar
        ? window.FinanzasDecimal.sum(plan.categorias.map((c) => c.limite))
        : previous.limite,
    };
    return { ok: true };
  }
  /** Fija el plan del nuevo mes en la misma transacción de navegación/registro. */
  function materialize(state) {
    const key = window.PersonalBudgetDomain.clavePeriodo(state.periodoAnio, state.periodoMes);
    if (state.presupuestosPorPeriodo?.[key]) return;
    const plan = effective(state);
    if (!plan) return;
    state.presupuestosPorPeriodo ||= {};
    state.presupuestosPorPeriodo[key] = {
      limite: plan.sumar ? window.FinanzasDecimal.sum(plan.categorias.map((c) => c.limite)) : 0,
      limitesCategorias: Object.fromEntries(plan.categorias.map((c) => [c.id, c.limite])),
      planCategorias: JSON.parse(JSON.stringify(plan)),
    };
  }
  function monthRange(key) {
    const [y, m] = key.split('-').map(Number);
    return { from: key + '-01', to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
  }
  function range(filter, state) {
    if (!filter || filter.mode === 'ACTUAL') {
      const m = window.PersonalBudgetDomain.clavePeriodo(state.periodoAnio, state.periodoMes);
      return monthRange(m);
    }
    if (filter.mode === 'TODOS') return { from: '', to: '' };
    if (filter.mode === 'MES') {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(filter.month || '')) {
        throw new Error('Selecciona un mes válido.');
      }
      return monthRange(filter.month);
    }
    if (filter.mode === 'SEMANA') {
      const match = /^(\d{4})-W(\d{2})$/.exec(filter.week || '');
      if (!match) throw new Error('Selecciona una semana.');
      const year = Number(match[1]),
        week = Number(match[2]),
        first = new Date(Date.UTC(year, 0, 4));
      const start = new Date(
          first.getTime() + ((week - 1) * 7 - ((first.getUTCDay() + 6) % 7)) * 86400000,
        ),
        end = new Date(start.getTime() + 6 * 86400000);
      if (
        week < 1 ||
        week > 53 ||
        new Date(start.getTime() + 3 * 86400000).getUTCFullYear() !== year
      ) {
        throw new Error('Semana inválida.');
      }
      return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
    }
    if (
      filter.mode !== 'FECHAS' ||
      !window.esFechaISOValida(filter.from) ||
      !window.esFechaISOValida(filter.to) ||
      filter.from > filter.to
    ) {
      throw new Error('Revisa las fechas del intervalo.');
    }
    return { from: filter.from, to: filter.to };
  }
  function query(state, filter) {
    const r = range(filter, state);
    return window.PersonalMovementsDomain.getMovimientos(state.movimientos).filter(
      (m) => (!r.from || m.fecha >= r.from) && (!r.to || m.fecha <= r.to),
    );
  }
  window.PersonalPlanningDomain = {
    materialize,
    effective,
    validate,
    categories,
    limits,
    save,
    range,
    query,
  };
})();
