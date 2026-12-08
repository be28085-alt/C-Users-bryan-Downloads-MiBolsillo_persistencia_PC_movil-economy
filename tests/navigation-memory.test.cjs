// Preferencias y cuentas ficticias; no abre la base de esta instalación.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('./helpers/browser-core.cjs');
const { validateFinancialState } = require('../scripts/financial-validation.cjs');
const route = (
  vista,
  modulo = vista.startsWith('negocio-') ? 'EMPRESARIAL' : 'PERSONAL',
  extra = {},
) => ({ version: 1, vista, modulo, ...extra });

for (const page of ['desktop.html', 'mobile.html']) {
  test(
    page + ': guarda módulo y sección juntos, recupera tras reabrir y conserva las finanzas',
    async () => {
      const f = app(page);
      const before = JSON.stringify(f.core.state.movimientos);
      assert.equal((await f.core.guardarNavegacion(route('negocio-inventario'))).ok, true);
      const reopened = app(page, { disk: f.disk });
      assert.equal(reopened.core.getModuloActivo(), 'EMPRESARIAL');
      assert.equal(reopened.core.state.navegacion.vista, 'negocio-inventario');
      assert.equal(JSON.stringify(reopened.core.state.movimientos), before);
      const saved = await reopened.core.guardarNavegacion(
        route('negocio-gestion', 'EMPRESARIAL', { pestana: 'production', detalle: 'costs' }),
      );
      assert.equal(saved.ok, true);
      assert.equal(app(page, { disk: f.disk }).core.state.navegacion.detalle, 'costs');
    },
  );
  test(
    page +
      ': fallo conserva destino confirmado y el reintento guarda; los clics rápidos conservan su orden',
    async () => {
      const f = app(page);
      await f.core.guardarNavegacion(route('movimientos'));
      f.setFailure(true);
      assert.ok((await f.core.guardarNavegacion(route('negocio-inventario'))).error);
      assert.equal(f.core.state.navegacion.vista, 'movimientos');
      assert.equal(f.core.getModuloActivo(), 'PERSONAL');
      f.setFailure(false);
      assert.equal((await f.core.guardarNavegacion(route('negocio-inventario'))).ok, true);
      const outcomes = await Promise.all(
        ['negocio-ventas', 'metas', 'deudas'].map((view) => f.core.guardarNavegacion(route(view))),
      );
      assert.ok(outcomes.every((result) => result.ok));
      assert.equal(app(page, { disk: f.disk }).core.state.navegacion.vista, 'deudas');
    },
  );
}

test('destinos cerrados, compatibilidad con módulo anterior y equivalencia entre PC y móvil', () => {
  const f = app();
  const domain = f.context.NavigationDomain;
  assert.equal(domain.restore({ moduloActivo: 'EMPRESARIAL' }).vista, 'negocio-dashboard');
  assert.equal(
    domain.restore({ moduloActivo: 'PERSONAL', navegacion: route('movimientos') }).vista,
    'movimientos',
  );
  assert.equal(
    domain.restore({ moduloActivo: 'PERSONAL', navegacion: route('movimientos') }, 'EMPRESARIAL')
      .vista,
    'negocio-dashboard',
  );
  assert.equal(
    domain.restore({ moduloActivo: 'PERSONAL', navegacion: { vista: 'inexistente' } }).vista,
    'inicio',
  );
  assert.equal(domain.views.metas.mobile, 'plan');
  assert.equal(domain.views.metas.plan, 'metas');
  for (const invalid of [
    route('inexistente'),
    route('metas', 'EMPRESARIAL'),
    route('negocio-gestion', 'EMPRESARIAL', { pestana: 'cualquiera' }),
    { ...route('perfil'), borrador: 'no se persiste' },
  ]) {
    assert.throws(() => domain.validate(invalid));
    const before = JSON.parse(JSON.stringify(f.core.state));
    assert.throws(
      () => validateFinancialState({ ...before, navegacion: invalid }, before),
      /pantalla|pestaña|módulo/i,
    );
  }
});

test('dos pestañas actualizan bajo el bloqueo común sin sobrescribir operaciones ajenas', async () => {
  const a = app();
  await a.core.guardarNavegacion(route('negocio-inventario'));
  const b = app('mobile.html', { disk: a.disk, locks: a.locks });
  const movement = await a.core.agregarMovimiento({
    tipo: 'INGRESO',
    valor: 123.45,
    concepto: 'Dato ficticio',
    fecha: '2026-12-05',
  });
  assert.ok(movement.id);
  assert.equal((await b.core.guardarNavegacion(route('metas'))).ok, true);
  const reopened = app('desktop.html', { disk: a.disk });
  assert.equal(reopened.core.state.navegacion.vista, 'metas');
  assert.ok(
    reopened.core.state.movimientos.some(
      (item) => item.id === movement.id && item.valor === 123.45,
    ),
  );
});
