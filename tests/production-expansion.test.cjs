// Datos ilustrativos aislados: nunca se abre la base financiera del usuario.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { app } = require('./helpers/browser-core.cjs');
const { validateFinancialState } = require('../scripts/financial-validation.cjs');
const { authorizeState } = require('../scripts/state-authorization.cjs');
const date = '2026-11-30';
const clone = (value) => JSON.parse(JSON.stringify(value));
async function fixture(page) {
  const a = app(page);
  await a.core.setModuloActivo('EMPRESARIAL');
  a.service = a.core.getBusinessService();
  a.run = async (command, data, key) => (await a.service.execute(command, data, key)).record;
  a.products = [];
  for (const [nombre, cost, unit] of [
    ['Fibra', 40000, 'und'],
    ['Resina', 15000, 'kg'],
    ['Gelcoat', 25000, 'kg'],
    ['Accesorios', 150000, 'kit'],
    ['Piscina', 0, 'und'],
  ]) {
    a.products.push(
      await a.run('saveProduct', {
        nombre,
        costoUnitario: String(cost),
        precioVenta: '1',
        unidadMedida: unit,
        stock: cost ? '1000' : '0',
      }),
    );
  }
  a.employee = await a.run('saveEmployee', { nombre: 'Colaborador ficticio', fechaIngreso: date });
  a.recipe = await a.run('saveFormula', {
    nombre: 'Piscina ilustrativa',
    productoId: a.products[4].id,
    cantidadBase: '1',
    ingredientes: [25, 40, 10, 1].map((q, index) => ({
      materiaPrimaId: a.products[index].id,
      cantidadRequerida: String(q),
    })),
    manoObra: [
      {
        actividad: 'Fabricación',
        empleadoId: a.employee.id,
        modalidad: 'PRODUCTO',
        cantidad: 1,
        tarifa: 350000,
        estadoPago: 'PARCIAL',
        pagoInicial: 100000,
      },
      {
        actividad: 'Acabados',
        trabajador: 'Ocasional',
        modalidad: 'HORA',
        cantidad: 3,
        tarifa: 50000,
      },
    ],
    costosAdicionales: [
      {
        concepto: 'Servicios',
        cantidad: 1,
        tarifa: 100000,
        alcance: 'UNIDAD',
        estadoPago: 'PAGADA',
      },
    ],
    precio: { modalidad: 'COSTO', porcentaje: 40 },
  });
  a.estimate = (r = a.recipe, q = 1, overrides = {}) =>
    a.context.BusinessProductionDomain.estimate(a.core.state, r, q, overrides);
  return a;
}
for (const page of ['desktop.html', 'mobile.html']) {
  test(`${page}: piscina, pagos parciales, venta y nómina no duplican costos ni caja`, async () => {
    const a = await fixture(page),
      personal = JSON.stringify(a.core.state.movimientos),
      costs = a.estimate();
    assert.deepEqual(
      [
        costs.costoMateriales,
        costs.costoManoObra,
        costs.costoAdicional,
        costs.costoTotal,
        costs.precioSugerido,
        costs.gananciaUnitaria,
      ],
      [2000000, 500000, 100000, 2600000, 3640000, 1040000],
    );
    assert.equal(a.core.state.productos[0].stock, 1000, 'la receta no consume');
    const order = await a.run('saveProductionOrder', {
      formulaId: a.recipe.id,
      cantidad: 1,
      fecha: date,
    });
    const key = randomUUID();
    await a.run('finalizeProductionOrder', { id: order.id }, key);
    await a.run('finalizeProductionOrder', { id: order.id }, key);
    await a.run('finalizeProductionOrder', { id: order.id }, randomUUID());
    assert.equal(a.core.state.producciones.length, 1);
    assert.equal(a.core.state.gastosNegocio.length, 3);
    assert.equal(a.core.getProductoById(a.products[4].id).costoUnitario, 2600000);
    assert.equal(a.core.getCajaYFlujo().flujoNeto, -200000);
    const obligation = a.core.state.gastosNegocio.find((g) => g.empleadoId === a.employee.id);
    await a.run('payroll', {
      empleadoId: a.employee.id,
      gastoProduccionId: obligation.id,
      monto: '250000',
      fecha: date,
      concepto: 'Liquidar fabricación',
    });
    assert.equal(a.core.state.pagosEmpleado.length, 0);
    assert.equal(a.core.getCajaYFlujo().flujoNeto, -450000);
    const customer = await a.run('saveCustomer', { nombre: 'Comprador ficticio', cedula: '1234' });
    const sale = await a.run('sale', {
      clienteId: customer.id,
      fecha: date,
      tipoPago: 'CREDITO',
      detalles: [
        {
          productoId: a.products[4].id,
          cantidad: '1',
          precioUnitario: '3640000',
          descuentoPorcentaje: '10',
          tarifaImpuesto: '19',
        },
      ],
    });
    assert.equal(sale.subtotal, 3276000);
    assert.equal(sale.costoTotalVenta, 2600000);
    const report = a.context.BusinessReportsDomain.build(
      a.core.state,
      a.core.state.negocioActivoId,
      { period: 'TODOS' },
    );
    assert.equal(report.totals.businessExpenses, '0.00');
    assert.equal(report.totals.employeePayments, '0.00');
    assert.equal(report.operations.employees[0].productionPaid, '350000.00');
    assert.equal(report.operations.employees[0].productionPending, '0.00');
    assert.equal(report.totals.grossProfit, '676000.00');
    assert.equal(report.totals.netProfit, '676000.00');
    assert.equal(JSON.stringify(a.core.state.movimientos), personal);
    const historical = JSON.stringify(a.core.state.producciones[0]);
    const raw = a.core.getProductoById(a.products[0].id);
    await a.run('saveProduct', { ...raw, costoUnitario: '50000' });
    assert.equal(a.estimate().costoTotal, 2850000);
    assert.equal(JSON.stringify(a.core.state.producciones[0]), historical);
    assert.equal(a.core.state.ventas[0].costoTotalVenta, 2600000);
    const reloaded = app(page, { disk: a.disk, locks: a.locks });
    assert.equal(reloaded.core.state.ordenesProduccion[0].estado, 'FINALIZADA');
    assert.equal(reloaded.core.state.producciones[0].costoTotal, 2600000);
    const next = clone(a.core.state);
    next.producciones[0].costSnapshot.costoTotal = 1;
    assert.throws(() => validateFinancialState(next, clone(a.core.state)), /históricos|concilia/);
  });
  test(`${page}: camisa, 20 unidades, modalidades, desperdicio y precios`, async () => {
    const a = app(page);
    await a.core.setModuloActivo('EMPRESARIAL');
    const s = a.core.getBusinessService();
    const make = async (c, d) => (await s.execute(c, d)).record;
    const products = [];
    for (const [nombre, cost] of [
      ['Tela', 12000],
      ['Hilo', 2000],
      ['Botones', 3000],
      ['Camisa', 0],
    ]) {
      products.push(
        await make('saveProduct', {
          nombre,
          costoUnitario: cost,
          precioVenta: 1,
          stock: cost ? 1000 : 0,
        }),
      );
    }
    const recipe = await make('saveFormula', {
      nombre: 'Camisa ilustrativa',
      productoId: products[3].id,
      cantidadBase: 1,
      ingredientes: [1.5, 1, 1].map((q, i) => ({
        materiaPrimaId: products[i].id,
        cantidadRequerida: q,
      })),
      manoObra: [
        { actividad: 'Corte', modalidad: 'DIA', cantidad: 0.5, tarifa: 8000 },
        { actividad: 'Confección', modalidad: 'UNIDAD', cantidad: 1, tarifa: 8000 },
      ],
      costosAdicionales: [{ concepto: 'Empaque', cantidad: 1, tarifa: 1000 }],
      precio: { modalidad: 'COSTO', porcentaje: 30 },
    });
    const D = a.context.BusinessProductionDomain,
      c = D.estimate(a.core.state, recipe, 20);
    assert.equal(c.costoTotal, 720000);
    assert.equal(c.costoUnitario, 36000);
    assert.equal(c.precioSugerido, 46800);
    assert.equal(c.materiales[0].cantidad, 30);
    assert.equal(c.manoObra[0].cantidadReal, 10);
    const f = clone(recipe);
    f.ingredientes[0].desperdicioPorcentaje = 10;
    assert.equal(D.estimate(a.core.state, f, 20).materiales[0].cantidad, 33);
    f.precio = { modalidad: 'MARGEN', porcentaje: 40 };
    f.ingredientes[0].desperdicioPorcentaje = 0;
    assert.equal(D.estimate(a.core.state, f, 1).precioSugerido, 60000);
    f.precio = { modalidad: 'MANUAL', manual: 30000 };
    assert.equal(D.estimate(a.core.state, f, 1).bajoCosto, true);
    f.precio = { modalidad: 'MARGEN', porcentaje: 100 };
    assert.throws(() => D.estimate(a.core.state, f, 1), /margen/);
    for (const modalidad of D.modes) {
      const g = clone(recipe);
      g.manoObra = [{ actividad: 'Tarea', modalidad, cantidad: 2, tarifa: 100, alcance: 'LOTE' }];
      assert.equal(D.estimate(a.core.state, g, 20).costoManoObra, 200);
    }
    const produced = await make('production', { formulaId: recipe.id, cantidad: 20, fecha: date });
    assert.equal(produced.costoTotal, 720000);
    assert.equal(a.core.getProductoById(products[0].id).stock, 970);
    assert.equal(a.core.getProductoById(products[3].id).stock, 20);
    await make('cancelProduction', { id: produced.id, motivo: 'Ensayo de reversión', fecha: date });
    assert.equal(a.core.getProductoById(products[0].id).stock, 1000);
    assert.equal(a.core.getProductoById(products[3].id).stock, 0);
    assert.equal(
      a.core.state.gastosNegocio.every((g) => g.estado === 'ANULADA'),
      true,
    );
    assert.equal(a.core.getCajaYFlujo().flujoNeto, 0);
  });
  test(`${page}: fallos, consumos reales, costos históricos y reversión segura`, async () => {
    const a = await fixture(page);
    const order = await a.run('saveProductionOrder', {
      formulaId: a.recipe.id,
      cantidad: 2,
      fecha: date,
      estado: 'EN_PRODUCCION',
    });
    const data = {
      ...order,
      materiales: a.recipe.ingredientes.map((i) => ({ ...i, cantidadReal: i.cantidadRequerida })),
      manoObra: [
        {
          actividad: 'Horas reales',
          modalidad: 'HORA',
          cantidad: 4,
          tarifa: 50000,
          alcance: 'LOTE',
        },
      ],
      costosAdicionales: [],
    };
    await a.run('saveProductionOrder', data);
    const before = JSON.stringify(a.core.state);
    a.setFailure(true);
    await assert.rejects(
      () => a.run('finalizeProductionOrder', { id: order.id }),
      /guardar|almacenamiento|persistencia|Quota/i,
    );
    assert.equal(JSON.stringify(a.core.state), before);
    a.setFailure(false);
    await a.run('finalizeProductionOrder', { id: order.id });
    const batch = a.core.state.producciones[0];
    assert.equal(batch.costoTotal, 2200000);
    assert.equal(batch.costoUnitario, 1100000);
    assert.equal(a.core.state.ordenesProduccion[0].costoEstimado, 5200000);
    const f = clone(a.recipe);
    f.ingredientes[0].unidadMedida = 'kg';
    assert.throws(() => a.estimate(f), /unidades/);
    const after = JSON.stringify(a.core.state);
    await assert.rejects(
      () => a.run('production', { formulaId: a.recipe.id, cantidad: 1000, fecha: date }),
      /insuficientes/,
    );
    assert.equal(JSON.stringify(a.core.state), after);
    await a.run('inventoryMovement', {
      productoId: a.products[4].id,
      tipo: 'SALIDA',
      cantidad: 1,
      motivo: 'Uso posterior',
      fecha: date,
    });
    const prior = JSON.stringify(a.core.state);
    await assert.rejects(
      () => a.run('cancelProduction', { id: batch.id, motivo: 'No permitido', fecha: date }),
      /posteriores/,
    );
    assert.equal(JSON.stringify(a.core.state), prior);
  });
  test(`${page}: configurar sugerencia conserva referencia, precio vigente e historia`, async () => {
    const a = await fixture(page);
    const original = clone(a.core.state);
    const pricing = { modalidad: 'MARGEN', porcentaje: '25', manual: '0' };
    const key = randomUUID();
    const updated = await a.run(
      'saveRecipePricing',
      { id: a.recipe.id, revision: a.recipe.revision, precio: pricing },
      key,
    );
    assert.deepEqual(clone(updated.precio), pricing);
    assert.equal(updated.ultimoCostoEstimado, a.recipe.ultimoCostoEstimado);
    assert.deepEqual(updated.ingredientes, a.recipe.ingredientes);
    assert.deepEqual(clone(a.core.state.productos), original.productos);
    assert.deepEqual(clone(a.core.state.producciones), original.producciones);
    const confirmed = JSON.stringify(a.core.state);
    await a.run(
      'saveRecipePricing',
      { id: a.recipe.id, revision: a.recipe.revision, precio: pricing },
      key,
    );
    assert.equal(JSON.stringify(a.core.state), confirmed);
    await assert.rejects(
      () =>
        a.run('saveRecipePricing', {
          id: a.recipe.id,
          revision: a.recipe.revision,
          precio: pricing,
        }),
      /revisi|modific|cambi/i,
    );
    await assert.rejects(
      () =>
        a.run('saveRecipePricing', {
          id: a.recipe.id,
          precio: { modalidad: 'MARGEN', porcentaje: 100 },
        }),
      /margen/i,
    );
    assert.equal(JSON.stringify(a.core.state), confirmed);
  });
  test(`${page}: duplicación, precios y archivo conservan las relaciones de fabricación`, async () => {
    const a = await fixture(page);
    assert.equal(typeof a.context.BusinessCommands.commands.restoreArchived, 'function');
    assert.equal(typeof a.context.BusinessCommands.commands.purgeArchived, 'function');
    const copy = await a.run('duplicateFormula', { id: a.recipe.id });
    assert.notEqual(copy.id, a.recipe.id);
    assert.equal(copy.manoObra.length, 2);
    assert.equal(a.core.getProductoById(a.products[4].id).precioVenta, 1);
    await a.run('applyRecipePrice', { id: copy.id });
    assert.equal(a.core.getProductoById(a.products[4].id).precioVenta, 3640000);
    const order = await a.run('saveProductionOrder', {
      formulaId: copy.id,
      cantidad: 1,
      fecha: date,
    });
    await a.run('archive', { id: copy.id, collection: 'formulas' });
    assert.equal(a.core.state.formulas.find((f) => f.id === copy.id).estado, 'ARCHIVADO');
    assert.equal(a.core.state.ordenesProduccion[0].id, order.id);
    await a.run('archive', { id: a.employee.id, collection: 'empleados' });
    assert.equal(a.core.state.empleados[0].estado, 'ARCHIVADO');
    const unused = await a.run('saveProduct', { nombre: 'Sin uso', stock: 0, precioVenta: 1 });
    await a.run('archive', { id: unused.id, collection: 'productos' });
    assert.equal(a.core.state.productos.find((p) => p.id === unused.id).estado, 'ARCHIVADO');
  });
  test(`${page}: permisos, aislamiento, edición de recetas y confirmación de precios`, async () => {
    const a = await fixture(page),
      first = a.core.state.negocioActivoId;
    const edited = await a.run('saveFormula', {
      ...a.recipe,
      nombre: 'Receta editada',
      referencia: 'REF-2',
    });
    assert.equal(edited.nombre, 'Receta editada');
    assert.equal(edited.manoObra.length, 2);
    const original = JSON.stringify(a.core.state);
    await assert.rejects(
      () =>
        a.run('applyRecipePrice', { id: edited.id, precioConfirmado: 1, costoConfirmado: 2600000 }),
      /costo cambió/,
    );
    assert.equal(JSON.stringify(a.core.state), original);
    const cancelled = await a.run('saveProductionOrder', {
      formulaId: edited.id,
      cantidad: 1,
      fecha: date,
    });
    await a.run('cancelProductionOrder', { id: cancelled.id, motivo: 'Borrador descartado' });
    await assert.rejects(() => a.run('finalizeProductionOrder', { id: cancelled.id }), /cancelada/);
    await a.run('saveBusiness', { nombre: 'Otro negocio ficticio' });
    assert.notEqual(a.core.state.negocioActivoId, first);
    await assert.rejects(
      () => a.run('saveProductionOrder', { formulaId: edited.id, cantidad: 1, fecha: date }),
      /negocio activo/,
    );
    const next = clone(a.core.state),
      before = clone(a.core.state);
    next.usuario.facturacionRol = before.usuario.facturacionRol = 'LECTOR';
    next.ordenesProduccion.push({ id: randomUUID(), negocioId: first });
    assert.throws(() => authorizeState(next, before, 1), /lectura|permiso/i);
    const invalid = clone(a.core.state);
    invalid.formulas[0].ingredientes[0].materiaPrimaId = invalid.productos[4].id;
    assert.throws(() => validateFinancialState(invalid, clone(a.core.state)), /propio insumo/);
  });
}
