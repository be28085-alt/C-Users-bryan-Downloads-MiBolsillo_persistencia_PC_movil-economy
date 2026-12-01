/** Formularios y consultas de fabricación compartidos por PC y móvil. No persiste por sí solo. */
(function () {
  'use strict';
  const state = () => window.Finanzas.state;
  const active = (key) =>
    (state()[key] || []).filter(
      (r) => r.negocioId === state().negocioActivoId && r.estado !== 'ARCHIVADO',
    );
  const value = (root, name) => root.querySelector(`[name="${name}"]`)?.value ?? '';
  const number = (value, money = false) =>
    money
      ? window.BusinessNumbers.parseMoneyInput(value || '0')
      : window.BusinessNumbers.parseQuantityInput(value || '0');
  function field(api, label, name, input = '', numeric = false) {
    return api.field(
      label,
      name,
      input,
      numeric
        ? 'inputmode="decimal" data-prod-number'
        : name.endsWith('.fecha')
          ? 'type="date"'
          : 'maxlength="200"',
    );
  }
  function material(api, row = {}, actual = false) {
    const p = state().productos.find((p) => p.id === row.materiaPrimaId);
    return `<fieldset data-prod-row="material"><div class="bm-form-grid">${api.select('Componente del inventario', 'material.id', [['', 'Selecciona…'], ...active('productos').map((p) => [p.id, `${p.nombre} · ${p.stock} ${window.BusinessProductUnits.get(p.unidadMedida).symbol}`])], row.materiaPrimaId, 'required data-prod-material')}${field(api, actual ? 'Cantidad real para todo el lote' : 'Cantidad para la receta base', 'material.cantidad', actual ? (row.cantidadReal ?? row.cantidad ?? row.cantidadRequerida) : row.cantidadRequerida || '1', true)}${!actual ? field(api, 'Desperdicio %', 'material.desperdicio', row.desperdicioPorcentaje || 0, true) : ''}<span data-prod-material-info>${p ? api.E(`${p.unidadMedida} · costo ${api.money(p.costoUnitario)} · disponible ${p.stock}`) : 'La unidad y el costo se toman del inventario.'}</span></div>${api.button('Quitar componente', 'production-remove')}</fieldset>`;
  }
  function work(api, row = {}, extra = false) {
    const prefix = extra ? 'extra' : 'labor';
    return `<fieldset data-prod-row="${prefix}"><div class="bm-form-grid">${
      extra
        ? field(api, 'Concepto del costo', prefix + '.concepto', row.concepto)
        : api.select(
            'Empleado (opcional)',
            prefix + '.empleadoId',
            [['', 'Sin empleado / ocasional'], ...active('empleados').map((e) => [e.id, e.nombre])],
            row.empleadoId,
          ) +
          field(api, 'Trabajador ocasional (opcional)', prefix + '.trabajador', row.trabajador) +
          field(api, 'Actividad', prefix + '.actividad', row.actividad) +
          api.select(
            'Modalidad',
            prefix + '.modalidad',
            window.BusinessProductionDomain.modes.map((m) => [
              m,
              {
                UNIDAD: 'Por unidad',
                PRODUCTO: 'Por producto',
                HORA: 'Por hora',
                DIA: 'Por jornada / día',
                LOTE: 'Fijo por lote',
                ACTIVIDAD: 'Por actividad',
                PERSONALIZADO: 'Personalizado',
              }[m],
            ]),
            row.modalidad || 'PRODUCTO',
          )
    }${field(api, 'Cantidad de unidades, horas o jornadas', prefix + '.cantidad', row.cantidad ?? 1, true)}${field(api, 'Tarifa COP', prefix + '.tarifa', row.tarifa ?? 0, true)}${api.select(
      'Aplicación del costo',
      prefix + '.alcance',
      [
        ['UNIDAD', 'Por cada unidad fabricada'],
        ['LOTE', 'Una sola vez por todo el lote'],
      ],
      row.alcance || (row.modalidad === 'LOTE' ? 'LOTE' : 'UNIDAD'),
    )}${api.select(
      'Pago al confirmar fabricación',
      prefix + '.estadoPago',
      [
        ['PENDIENTE', 'Pendiente'],
        ['PAGADA', 'Pagado'],
        ['PARCIAL', 'Parcial'],
      ],
      row.estadoPago || 'PENDIENTE',
    )}${field(api, 'Pago inicial COP (si es parcial)', prefix + '.pagoInicial', row.pagoInicial ?? 0, true)}${!extra ? field(api, 'Fecha del trabajo (opcional)', prefix + '.fecha', row.fecha, '') + field(api, 'Observaciones', prefix + '.observaciones', row.observaciones) : ''}</div>${api.button('Quitar', 'production-remove')}</fieldset>`;
  }
  function components(api, r, actual = false) {
    return `<section class="production-components" data-production-actual="${actual}"><fieldset><legend>Materias primas y componentes</legend><div data-prod-materials>${(r.ingredientes?.length ? r.ingredientes : [{}]).map((row) => material(api, row, actual)).join('')}</div>${api.button('+ Componente', 'production-add-material')}</fieldset><fieldset><legend>Mano de obra flexible</legend><p class="bm-note">Sin contrato obligatorio. Por hora/día indica la cantidad por unidad o el total del lote. Los pagos de fabricación se registran una sola vez en sus obligaciones.</p><div data-prod-labor>${(r.manoObra || []).map((row) => work(api, row)).join('')}</div>${api.button('+ Trabajador / actividad', 'production-add-labor')}</fieldset><fieldset><legend>Costos adicionales</legend><div data-prod-extras>${(r.costosAdicionales || []).map((row) => work(api, row, true)).join('')}</div>${api.button('+ Costo adicional', 'production-add-extra')}</fieldset></section>`;
  }
  function fields(api, kind, record = {}) {
    if (kind === 'applyRecipePrice') {
      const c = window.BusinessProductionDomain.estimate(state(), record, record.cantidadBase),
        p = state().productos.find((p) => p.id === record.productoId);
      return `<p>Producto: <strong>${api.E(p.nombre)}</strong></p><p>Costo estimado unitario: ${api.money(c.costoUnitario)} · Precio actual: ${api.money(p.precioVenta)} · <strong>Nuevo precio: ${api.money(c.precioSugerido)}</strong></p><p>${c.bajoCosto ? 'El precio sugerido es inferior al costo. ' : ''}Ganancia por unidad: ${api.money(c.gananciaUnitaria)}. Confirma para actualizar el precio definitivo; las ventas anteriores conservan sus valores.</p><input type="hidden" name="precioConfirmado" value="${api.E(c.precioSugerido)}"><input type="hidden" name="costoConfirmado" value="${api.E(c.costoUnitario)}">`;
    }
    if (
      [
        'finalizeOrder',
        'cancelOrder',
        'cancelProduction',
        'duplicateFormula',
        'applyRecipePrice',
      ].includes(kind)
    ) {
      return `<p>${api.E({ finalizeOrder: 'Confirma consumos reales, ingreso de productos y obligaciones del lote. Esta operación se guarda completa.', cancelOrder: 'Se cancelará la orden. Si fue fabricada se intentará una reversión segura, conservando el historial.', cancelProduction: 'Solo se revierte un lote sin movimientos posteriores en sus productos o insumos.', duplicateFormula: 'Se creará una copia independiente de esta receta.', applyRecipePrice: 'Se recalculará el costo actual y se aplicará el precio sugerido al producto. Las ventas anteriores no cambian.' }[kind])}</p><strong>${api.E(record.nombre || record.productoNombre || record.id)}</strong>${['cancelOrder', 'cancelProduction'].includes(kind) ? field(api, 'Motivo', 'motivo', '') + api.field('Fecha', 'fecha', window.BusinessUtils.today(), 'type="date" required') : ''}`;
    }
    if (kind === 'formula') {
      return `<div class="bm-form-grid">${field(api, 'Nombre de receta', 'nombre', record.nombre)}${api.select('Producto terminado', 'productoId', [['', 'Selecciona…'], ...active('productos').map((p) => [p.id, p.nombre])], record.productoId, 'required')}${field(api, 'Código / referencia', 'referencia', record.referencia)}${field(api, 'Categoría', 'categoria', record.categoria)}${field(api, 'Cantidad producida por receta base', 'cantidadBase', record.cantidadBase || 1, true)}${field(api, 'Tiempo estimado de fabricación', 'tiempoEstimado', record.tiempoEstimado)}${field(api, 'Descripción', 'descripcion', record.descripcion)}${api.select(
        'Estado de la receta',
        'estado',
        [
          ['ACTIVO', 'Activa'],
          ['ARCHIVADO', 'Archivada'],
        ],
        record.estado || 'ACTIVO',
      )}<span>Unidad del producto terminado: ${api.E(state().productos.find((p) => p.id === record.productoId)?.unidadMedida || 'Según producto seleccionado')}</span></div>${api.button('+ Crear producto terminado', 'form', 'data-kind="product"')}${components(api, record)}<fieldset><legend>Precio de venta y rentabilidad</legend><div class="bm-form-grid">${api.select(
        'Modalidad de precio',
        'modalidadPrecio',
        [
          ['COSTO', 'Ganancia sobre costo'],
          ['MARGEN', 'Margen sobre venta'],
          ['MANUAL', 'Precio manual'],
        ],
        record.precio?.modalidad || 'COSTO',
      )}${field(api, 'Porcentaje deseado', 'porcentajeGanancia', record.precio?.porcentaje || 0, true)}${field(api, 'Precio manual COP', 'precioManual', record.precio?.manual || 0, true)}</div><p class="bm-note">El precio sugerido no cambia el definitivo hasta confirmarlo desde Costos y precios.</p></fieldset><output data-production-preview aria-live="polite"></output>`;
    }
    const recipe = (state().formulas || []).find((f) => f.id === (record.formulaId || record.id));
    const actual = Boolean(record.materiales);
    const draft = {
      ...(recipe || {}),
      manoObra: record.manoObra ?? recipe?.manoObra,
      costosAdicionales: record.costosAdicionales ?? recipe?.costosAdicionales,
      ingredientes: record.materiales || recipe?.ingredientes,
    };
    return `<div class="bm-form-grid">${api.select('Receta', 'formulaId', [['', 'Selecciona…'], ...active('formulas').map((f) => [f.id, f.nombre])], recipe?.id, 'required data-production-recipe')}${field(api, 'Nombre de la orden', 'nombre', record.nombre || recipe?.nombre)}${field(api, 'Cantidad a fabricar', 'cantidad', record.cantidad || recipe?.cantidadBase || 1, true)}${api.field('Fecha', 'fecha', record.fecha || window.BusinessUtils.today(), 'type="date" required')}${api.select(
      'Estado de la orden',
      'estado',
      [
        ['BORRADOR', 'Borrador'],
        ['PENDIENTE', 'Pendiente'],
        ['EN_PRODUCCION', 'En producción'],
      ],
      ['BORRADOR', 'PENDIENTE', 'EN_PRODUCCION'].includes(record.estado)
        ? record.estado
        : 'BORRADOR',
    )}${field(api, 'Observaciones', 'notas', record.notas)}</div><label><input type="checkbox" data-production-actual-toggle ${actual ? 'checked' : ''}> Introducir consumos reales para todo el lote (sin volver a escalar cantidades)</label>${components(api, draft, actual)}<output data-production-preview aria-live="polite"></output>`;
  }
  function collect(root, kind) {
    const rows = (type) => [...root.querySelectorAll(`[data-prod-row="${type}"]`)];
    const labor = (type) =>
      rows(type).map((row) => ({
        trabajador: value(row, type + '.trabajador'),
        empleadoId: value(row, type + '.empleadoId') || null,
        actividad: value(row, type + '.actividad'),
        concepto: value(row, type + '.concepto'),
        modalidad: value(row, type + '.modalidad') || 'LOTE',
        cantidad: number(value(row, type + '.cantidad')),
        tarifa: number(value(row, type + '.tarifa'), true),
        alcance: value(row, type + '.alcance'),
        estadoPago: value(row, type + '.estadoPago'),
        pagoInicial: number(value(row, type + '.pagoInicial'), true),
        fecha: value(row, type + '.fecha'),
        observaciones: value(row, type + '.observaciones'),
      }));
    const ingredients = rows('material').map((row) => ({
      materiaPrimaId: value(row, 'material.id'),
      cantidadRequerida: number(value(row, 'material.cantidad')),
      cantidadReal: number(value(row, 'material.cantidad')),
      desperdicioPorcentaje: number(value(row, 'material.desperdicio')),
    }));
    const data = { manoObra: labor('labor'), costosAdicionales: labor('extra') };
    data[kind === 'formula' ? 'cantidadBase' : 'cantidad'] = number(
      value(root, kind === 'formula' ? 'cantidadBase' : 'cantidad'),
    );
    if (kind === 'formula') {
      Object.assign(data, {
        ingredientes: ingredients,
        precio: {
          modalidad: value(root, 'modalidadPrecio'),
          porcentaje: number(value(root, 'porcentajeGanancia')),
          manual: number(value(root, 'precioManual'), true),
        },
      });
    } else if (root.querySelector('[data-production-actual-toggle]')?.checked) {
      data.materiales = ingredients;
    } else data.materiales = null;
    return data;
  }
  function preview(api, root, kind, record) {
    const out = root.querySelector('[data-production-preview]');
    if (!out) return;
    try {
      const data = collect(root, kind, record);
      const recipe =
        kind === 'formula'
          ? {
              ...data,
              negocioId: state().negocioActivoId,
              productoId: value(root, 'productoId'),
              cantidadBase: number(value(root, 'cantidadBase')),
            }
          : state().formulas.find((r) => r.id === value(root, 'formulaId'));
      if (!recipe) {
        out.textContent = 'Selecciona una receta.';
        return;
      }
      const q = kind === 'formula' ? recipe.cantidadBase : number(value(root, 'cantidad'));
      const c = window.BusinessProductionDomain.estimate(state(), recipe, q, {
        ...data,
        materiales: data.materiales || undefined,
      });
      out.innerHTML = `<div class="bm-kpis"><p>Materiales <strong>${api.money(c.costoMateriales)}</strong></p><p>Mano de obra <strong>${api.money(c.costoManoObra)}</strong></p><p>Adicionales <strong>${api.money(c.costoAdicional)}</strong></p><p>Total <strong>${api.money(c.costoTotal)}</strong></p><p>Unitario <strong>${api.money(c.costoUnitario)}</strong></p><p>Precio sugerido <strong>${api.money(c.precioSugerido)}</strong></p></div><p ${c.bajoCosto ? 'role="alert" class="bm-note"' : ''}>${c.bajoCosto ? 'El precio está por debajo del costo. ' : ''}Ganancia unitaria: ${api.money(c.gananciaUnitaria)} · ganancia/costo: ${c.gananciaSobreCosto ?? '—'}% · margen/venta: ${c.margenVenta ?? '—'}%</p>${api.tableHtml(c.materiales, [api.col('Componente', (r) => r.nombre), api.col('Unidad', (r) => r.unidadMedida), api.col('Requerido', (r) => r.cantidad), api.col('Disponible', (r) => r.disponible), api.col('Costo', (r) => api.money(r.costo))])}`;
    } catch (error) {
      out.textContent = error.message;
    }
  }
  function handle(api, root, command, button) {
    if (command === 'production-remove') {
      button.closest('[data-prod-row]').remove();
      return;
    }
    const type = command.replace('production-add-', '');
    const target = {
      material: '[data-prod-materials]',
      labor: '[data-prod-labor]',
      extra: '[data-prod-extras]',
    }[type];
    if (target) {
      root
        .querySelector(target)
        .insertAdjacentHTML(
          'beforeend',
          type === 'material'
            ? material(
                api,
                {},
                Boolean(root.querySelector('[data-production-actual-toggle]')?.checked),
              )
            : work(api, {}, type === 'extra'),
        );
    }
  }
  function changeRecipe(api, root) {
    const recipe = state().formulas.find((f) => f.id === value(root, 'formulaId'));
    if (recipe) {
      root.querySelector('.production-components').outerHTML = components(api, recipe, false);
      const check = root.querySelector('[data-production-actual-toggle]');
      if (check) check.checked = false;
    }
  }
  /** Al pasar a consumos reales se propone el total del lote, sin escalarlo dos veces. */
  function toggleActual(api, root, actual) {
    const recipe = state().formulas.find((f) => f.id === value(root, 'formulaId'));
    if (!recipe) return;
    let ingredients = recipe.ingredientes;
    if (actual) {
      const estimate = window.BusinessProductionDomain.estimate(
        state(),
        recipe,
        number(value(root, 'cantidad')),
      );
      ingredients = estimate.materiales.map((m) => ({
        materiaPrimaId: m.materiaPrimaId,
        cantidadReal: m.cantidad,
      }));
    }
    root.querySelector('[data-prod-materials]').innerHTML = ingredients
      .map((m) => material(api, m, actual))
      .join('');
  }
  function profits(model, productId = '') {
    const M = window.InvoiceMoney;
    const rows = model.products
      .filter((p) => !productId || p.id === productId)
      .map((p) => {
        let sold = 0n,
          revenue = 0n,
          cost = 0n;
        for (const sale of model.sales) {
          if (
            sale.estado === 'ANULADA' ||
            (model.report.range.from && sale.fecha < model.report.range.from) ||
            (model.report.range.to && sale.fecha > model.report.range.to)
          ) {
            continue;
          }
          for (const line of sale.detalles || []) {
            if (line.productoId !== p.id) continue;
            sold += M.units(line.cantidad, 4);
            revenue += M.units(line.subtotal || 0);
            cost += M.round(
              M.units(line.costoUnitario || 0, 4) * M.units(line.cantidad, 4),
              1000000n,
            );
          }
        }
        const gain = revenue - cost;
        return {
          ...p,
          sold: M.decimal(sold, 4),
          revenue: M.decimal(revenue),
          cost: M.decimal(cost),
          gain: M.decimal(gain),
          margin: revenue ? Number((gain * 10000n) / revenue) / 100 : null,
        };
      });
    return rows.sort((a, b) => Number(b.gain) - Number(a.gain));
  }
  function matches(root, record, query = false) {
    if (root.dataset.productionProduct && record.productoId !== root.dataset.productionProduct) {
      return false;
    }
    if (
      root.dataset.productionRecipe &&
      (record.formulaId || record.id) !== root.dataset.productionRecipe
    ) {
      return false;
    }
    if (
      record.fecha &&
      ((root.dataset.productionFrom && record.fecha < root.dataset.productionFrom) ||
        (root.dataset.productionTo && record.fecha > root.dataset.productionTo))
    ) {
      return false;
    }
    const labor = record.costSnapshot?.manoObra || record.manoObra || [];
    if (
      root.dataset.productionWorker &&
      !labor.some((w) => (w.empleadoId || w.trabajador) === root.dataset.productionWorker)
    ) {
      return false;
    }
    return (
      !query ||
      !root.dataset.query ||
      JSON.stringify(record)
        .toLocaleLowerCase('es')
        .includes(root.dataset.query.toLocaleLowerCase('es'))
    );
  }
  /** Desglose de referencia para el catálogo; no reemplaza el costo promedio confirmado. */
  function summary(model) {
    const M = window.InvoiceMoney,
      result = new Map();
    for (const product of profits(model)) {
      const recipe = active('formulas')
        .filter((r) => r.productoId === product.id)
        .at(-1);
      let cost = null;
      if (recipe) {
        try {
          cost = window.BusinessProductionDomain.estimate(state(), recipe, recipe.cantidadBase);
        } catch {
          /* Una receta histórica inválida se identifica en su vista, sin impedir consultar el inventario. */
        }
      }
      const perUnit = (value) =>
        cost ? M.decimal(M.round(M.units(value) * 1000000n, M.units(cost.cantidad, 4)), 4) : '—';
      result.set(product.id, {
        ...product,
        materials: cost ? perUnit(cost.costoMateriales) : '—',
        labor: cost ? perUnit(cost.costoManoObra) : '—',
        extras: cost ? perUnit(cost.costoAdicional) : '—',
        suggested: cost?.precioSugerido,
        estimatedUnit: cost?.costoUnitario,
      });
    }
    return result;
  }
  function details(api, record) {
    const c =
      record.costSnapshot ||
      record.estimacionSnapshot ||
      (record.productionCostVersion && record.ingredientes
        ? window.BusinessProductionDomain.estimate(state(), record, record.cantidadBase)
        : null);
    if (!c) return '';
    return `<h3>${record.costSnapshot ? 'Costos históricos reales del lote' : record.ingredientes ? 'Estimación actual de la receta' : 'Estimación inicial de la orden'}</h3><p>Materiales: ${api.money(c.costoMateriales)} · Mano de obra: ${api.money(c.costoManoObra)} · Adicionales: ${api.money(c.costoAdicional)} · Total: ${api.money(c.costoTotal)} · Unitario: ${api.money(c.costoUnitario)}</p>${api.tableHtml(c.materiales, [api.col('Material', (l) => l.nombre), api.col('Unidad', (l) => l.unidadMedida), api.col('Consumido / requerido', (l) => l.cantidad), api.col('Costo unitario', (l) => api.money(l.costoUnitario)), api.col('Costo total', (l) => api.money(l.costo))])}${api.tableHtml([...c.manoObra, ...c.costosAdicionales], [api.col('Actividad / concepto', (l) => l.actividad || l.concepto), api.col('Trabajador', (l) => l.trabajador || state().empleados.find((e) => e.id === l.empleadoId)?.nombre || 'Sin asignar'), api.col('Modalidad', (l) => l.modalidad || 'Adicional'), api.col('Cantidad real', (l) => l.cantidadReal), api.col('Tarifa', (l) => api.money(l.tarifa)), api.col('Costo', (l) => api.money(l.costo)), api.col('Pago inicial', (l) => api.money(l.montoPagado))])}`;
  }
  function recipeTable(root, api) {
    const M = window.InvoiceMoney;
    const rows = active('formulas')
      .filter((r) => matches(root, r))
      .map((r) => {
        try {
          const estimate = window.BusinessProductionDomain.estimate(state(), r, r.cantidadBase);
          const price = M.units(
            state().productos.find((p) => p.id === r.productoId).precioVenta,
            4,
          );
          const prior = M.round(
              M.units(r.ultimoCostoEstimado ?? estimate.costoTotal) * 1000000n,
              M.units(r.cantidadBase, 4),
            ),
            current = M.units(estimate.costoUnitario, 4);
          const margin = (cost) => (price ? Number(((price - cost) * 10000n) / price) / 100 : null);
          return {
            ...r,
            estimate,
            unitGain: M.decimal(price - current, 4),
            gainDifference: M.decimal(prior - current, 4),
            priorMargin: margin(prior),
            currentMargin: margin(current),
            difference: M.decimal(
              M.units(estimate.costoTotal) - M.units(r.ultimoCostoEstimado ?? estimate.costoTotal),
            ),
          };
        } catch (error) {
          return { ...r, error: error.message };
        }
      });
    return `<section class="bm-card"><h2>Receta</h2><p>Estimación actual frente al costo al guardar la receta. Los lotes y ventas conservan su costo histórico.</p>${api.list(root, rows, [api.col('Receta / referencia', (r) => r.nombre + ' · ' + (r.referencia || '—')), api.col('Producto', (r) => r.productoNombre), api.col('Materiales', (r) => (r.estimate ? api.money(r.estimate.costoMateriales) : r.error)), api.col('Mano de obra', (r) => api.money(r.estimate?.costoManoObra)), api.col('Adicionales', (r) => api.money(r.estimate?.costoAdicional)), api.col('Costo total / unitario', (r) => (r.estimate ? api.money(r.estimate.costoTotal) + ' / ' + api.money(r.estimate.costoUnitario) : '—')), api.col('Costo anterior', (r) => api.money(r.ultimoCostoEstimado ?? r.estimate?.costoTotal)), api.col('Variación', (r) => `${Number(r.difference) > 0 ? '↑ ' : ''}${api.money(r.difference)}`), api.col('Precio actual / sugerido', (r) => api.money(state().productos.find((p) => p.id === r.productoId)?.precioVenta) + ' / ' + api.money(r.estimate?.precioSugerido)), api.col('Ganancia actual / variación por unidad', (r) => api.money(r.unitGain) + ' / ' + api.money(r.gainDifference)), api.col('Margen anterior / actual', (r) => `${r.priorMargin ?? '—'} % / ${r.currentMargin ?? '—'} %`), api.col('Ganancia sobre costo / margen sugerido', (r) => `${r.estimate?.gananciaSobreCosto ?? '—'} % / ${r.estimate?.margenVenta ?? '—'} %`), api.col('Acciones', (r) => api.catalogActions(r, 'formulas', 'formula') + api.action('Duplicar', 'form', 'formulas', r.id, 'duplicateFormula') + api.action('Producir', 'form', 'formulas', r.id, 'production') + api.action('Crear orden', 'form', 'formulas', r.id, 'order') + api.action('Aplicar precio sugerido', 'form', 'formulas', r.id, 'applyRecipePrice'), true)], api.button('+ Receta', 'form', 'data-kind="formula"', true) + api.button('Exportar CSV', 'export'))}</section>`;
  }
  function history(root, api) {
    const orders = active('ordenesProduccion').filter((r) => matches(root, r)),
      batches = active('producciones').filter((r) => matches(root, r, true));
    const obligations = active('gastosNegocio').filter(
      (g) => g.esCostoProduccion && batches.some((b) => b.id === g.produccionId),
    );
    const orderHtml = api.list(
      root,
      orders,
      [
        api.col('Orden', (r) => r.nombre),
        api.col('Fecha', (r) => r.fecha),
        api.col('Cantidad', (r) => r.cantidad),
        api.col('Estado', (r) => r.estado),
        api.col('Estimado inicial', (r) => api.money(r.costoEstimado)),
        api.col(
          'Acciones',
          (r) =>
            api.action('Consultar', 'detail', 'ordenesProduccion', r.id) +
            (r.estado === 'FINALIZADA'
              ? api.action('Cancelar y revertir', 'form', 'ordenesProduccion', r.id, 'cancelOrder')
              : '') +
            (!['FINALIZADA', 'CANCELADA'].includes(r.estado)
              ? api.action('Editar', 'form', 'ordenesProduccion', r.id, 'order') +
                api.action(
                  'Finalizar fabricación',
                  'form',
                  'ordenesProduccion',
                  r.id,
                  'finalizeOrder',
                ) +
                api.action('Cancelar orden', 'form', 'ordenesProduccion', r.id, 'cancelOrder')
              : '') +
            (['BORRADOR', 'PENDIENTE', 'CANCELADA'].includes(r.estado)
              ? api.action('Enviar a papelera', 'archive', 'ordenesProduccion', r.id)
              : ''),
          true,
        ),
      ],
      api.button('+ Orden de producción', 'form', 'data-kind="order"', true) +
        api.button('Exportar informe CSV', 'export'),
    );
    const consumed = batches.flatMap((b) =>
      (b.costSnapshot?.materiales || []).map((l) => ({
        ...l,
        fecha: b.fecha,
        lote: b.id,
        estado: b.estado,
      })),
    );
    const workers = batches.flatMap((b) =>
      [...(b.costSnapshot?.manoObra || []), ...(b.costSnapshot?.costosAdicionales || [])].map(
        (l) => ({ ...l, fecha: b.fecha, lote: b.id, estado: b.estado }),
      ),
    );
    root._exportRows = [
      ...batches.map((b) => ({
        tipo: 'Lote',
        fecha: b.fecha,
        referencia: b.id,
        nombre: b.productoNombre,
        cantidad: b.cantidadProducida,
        costo: b.costoTotal,
        estado: b.estado,
      })),
      ...consumed.map((l) => ({
        tipo: 'Material',
        fecha: l.fecha,
        referencia: l.lote,
        nombre: l.nombre,
        cantidad: l.cantidad,
        unidad: l.unidadMedida,
        costo: l.costo,
        estado: l.estado,
      })),
      ...workers.map((l) => ({
        tipo: l.actividad ? 'Mano de obra' : 'Adicional',
        fecha: l.fecha,
        referencia: l.lote,
        nombre: l.actividad || l.concepto,
        trabajador: l.trabajador || state().empleados.find((e) => e.id === l.empleadoId)?.nombre,
        cantidad: l.cantidadReal,
        costo: l.costo,
        estado: l.estado,
      })),
      ...obligations.map((g) => ({
        tipo: 'Obligación',
        fecha: g.fecha,
        referencia: g.produccionId,
        nombre: g.descripcion,
        costo: g.monto,
        pagado: g.montoPagado,
        pendiente: g.saldoPendiente,
        estado: g.estado,
      })),
    ];
    root._exportColumns = [
      'tipo',
      'fecha',
      'referencia',
      'nombre',
      'trabajador',
      'cantidad',
      'unidad',
      'costo',
      'pagado',
      'pendiente',
      'estado',
    ].map((key) => api.col(key, (r) => r[key] ?? ''));
    return `<section class="bm-card"><h2>Órdenes de producción</h2>${orderHtml}</section><section class="bm-card"><h2>Lotes y costos reales</h2>${api.tableHtml(batches, [api.col('Fecha', (r) => r.fecha), api.col('Producto', (r) => r.productoNombre), api.col('Cantidad', (r) => r.cantidadProducida), api.col('Estimado / real', (r) => api.money(state().ordenesProduccion.find((o) => o.id === r.ordenProduccionId)?.costoEstimado ?? r.costoTotal) + ' / ' + api.money(r.costoTotal)), api.col('Materiales / mano de obra / adicionales', (r) => [r.costSnapshot?.costoMateriales, r.costSnapshot?.costoManoObra, r.costSnapshot?.costoAdicional].map(api.money).join(' / ')), api.col('Estado', (r) => r.estado), api.col('Acciones', (r) => api.action('Detalles', 'detail', 'producciones', r.id) + (r.estado !== 'ANULADA' ? api.action('Revertir lote', 'form', 'producciones', r.id, 'cancelProduction') : ''), true)])}</section><section class="bm-card"><h2>Consumo de materias primas</h2>${api.tableHtml(consumed, [api.col('Fecha', (l) => l.fecha), api.col('Lote', (l) => l.lote), api.col('Material', (l) => l.nombre), api.col('Consumido', (l) => l.cantidad), api.col('Unidad', (l) => l.unidadMedida), api.col('Costo histórico', (l) => api.money(l.costo)), api.col('Estado del lote', (l) => l.estado)])}</section><section class="bm-card"><h2>Obligaciones de fabricación</h2>${api.tableHtml(obligations, [api.col('Trabajo / costo', (g) => g.descripcion), api.col('Trabajador', (g) => g.trabajador || state().empleados.find((e) => e.id === g.empleadoId)?.nombre || 'Sin asignar'), api.col('Costo', (g) => api.money(g.monto)), api.col('Pagado', (g) => api.money(g.montoPagado)), api.col('Pendiente', (g) => api.money(g.saldoPendiente)), api.col('Estado', (g) => g.estado), api.col('Acciones', (g) => (g.estado !== 'ANULADA' && Number(g.saldoPendiente) > 0 ? api.action('Registrar pago', 'form', 'gastosNegocio', g.id, 'payment') : ''), true)])}<p class="bm-note">Estos costos se incorporan al inventario. Paga la obligación aquí o selecciónala en Empleados para evitar registrarla por segunda vez.</p></section>`;
  }
  function render(root, model, api, defaultProducts, embedded = false) {
    const tab = embedded ? root.dataset.recipeTab || 'recipes' : root.dataset.tab || 'products';
    const navigation = `<nav class="bm-tabs" aria-label="Productos y fabricación">${(embedded
      ? [
          ['recipes', 'Receta'],
          ['costs', 'Costos y precios'],
          ['production-history', 'Órdenes e historial'],
        ]
      : [
          ['products', 'Productos'],
          ['recipes', 'Receta'],
          ['costs', 'Costos y precios'],
          ['profit', 'Rentabilidad'],
          ['production-history', 'Historial de producción'],
        ]
    )
      .map(([key, label]) =>
        api.button(
          label,
          embedded ? 'recipe-tab' : 'tab',
          `data-tab="${key}" aria-pressed="${tab === key}"`,
        ),
      )
      .join('')}</nav>`;
    if (tab === 'products') return navigation + defaultProducts();
    // Estas consultas muestran el contenido completo; la búsqueda de la tabla se conserva.
    for (const key of [
      'productionProduct',
      'productionRecipe',
      'productionWorker',
      'productionFrom',
      'productionTo',
    ]) {
      delete root.dataset[key];
    }
    const controls = '';
    if (['recipes', 'costs'].includes(tab)) return navigation + controls + recipeTable(root, api);
    if (tab === 'production-history') return navigation + controls + history(root, api);
    const filteredSales = model.sales.filter(
      (s) =>
        (!root.dataset.productionFrom || s.fecha >= root.dataset.productionFrom) &&
        (!root.dataset.productionTo || s.fecha <= root.dataset.productionTo),
    );
    const productIds = new Set(
      active('formulas')
        .filter((r) => matches(root, r))
        .map((r) => r.productoId),
    );
    const rows = profits(
      {
        ...model,
        sales: filteredSales,
        report: {
          ...model.report,
          range:
            root.dataset.productionFrom || root.dataset.productionTo
              ? { from: root.dataset.productionFrom, to: root.dataset.productionTo }
              : model.report.range,
        },
      },
      root.dataset.productionProduct,
    ).filter(
      (p) =>
        (!root.dataset.productionRecipe && !root.dataset.productionWorker) || productIds.has(p.id),
    );
    return (
      navigation +
      controls +
      `<section class="bm-card"><h2>Rentabilidad real por producto</h2><p>${api.E(model.report.range.label)}. Ventas netas sin impuestos, después de descuentos. El costo corresponde al promedio confirmado al vender. Ordenadas de mayor a menor ganancia; las primeras y últimas muestran los extremos del período.</p>${api.list(root, rows, [api.col('Producto', (p) => p.nombre), api.col('Existencias', (p) => p.stock), api.col('Unidades vendidas', (p) => p.sold), api.col('Ventas netas', (p) => api.money(p.revenue)), api.col('Costo histórico', (p) => api.money(p.cost)), api.col('Ganancia bruta', (p) => api.money(p.gain)), api.col('Margen', (p) => (p.margin !== null ? p.margin + '%' : '—')), api.col('Resultado', (p) => (Number(p.gain) < 0 ? 'Pérdida' : Number(p.revenue) > 0 ? 'Rentable' : 'Sin ventas'))], api.button('Exportar CSV', 'export'))}</section>`
    );
  }
  window.BusinessProductionUI = {
    fields,
    collect,
    preview,
    handle,
    changeRecipe,
    toggleActual,
    render,
    profits,
    summary,
    details,
  };
})();
