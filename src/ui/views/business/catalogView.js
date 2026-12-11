/** Edición del catálogo común a PC y móvil; no confirma ni guarda operaciones. */
(function () {
  'use strict';
  function fields(api, item) {
    const { field, select, amountField, productUnitFields, entityOptions } = api;
    return `<div class="bm-form-grid">${field('Nombre', 'nombre', item.nombre, 'required maxlength="200"')}${field('SKU / código', 'sku', item.sku)}${select(
      'Tipo',
      'tipo',
      [
        ['PRODUCTO', 'Producto físico'],
        ['SERVICIO', 'Servicio'],
        ['FABRICADO', 'Producto fabricado'],
        ['MATERIA_PRIMA', 'Materia prima'],
      ],
      item.tipo || 'PRODUCTO',
    )}${field('Categoría', 'categoria', item.categoria)}${productUnitFields(item)}${amountField('Precio de venta COP', 'precioVenta', item.precioVenta || 0)}${field('Descripción', 'descripcion', item.descripcion)}${select(
      'Estado',
      'estado',
      [
        ['DISPONIBLE', 'Disponible'],
        ['ARCHIVADO', 'Archivado'],
      ],
      item.estado || 'DISPONIBLE',
    )}</div>
    <fieldset data-catalog-service><legend>Servicio</legend><div class="bm-form-grid">${select(
      'Precio',
      'modalidadPrecio',
      [
        ['FIJO', 'Fijo'],
        ['VARIABLE', 'Variable por venta'],
      ],
      item.modalidadPrecio || 'FIJO',
    )}${amountField('Costo operativo por unidad COP', 'costoOperativo', item.costoOperativo || 0)}${amountField('Mano de obra por unidad COP', 'costoManoObra', item.costoManoObra || 0)}${field('Duración estimada (opcional)', 'duracionEstimada', item.duracionEstimada, 'maxlength="200"')}</div><p class="bm-note">La unidad puede ser hora, día, sesión, trabajo u otra medida personalizada. Los costos se conservan en la venta y crean una obligación en Por pagar. Registra allí el desembolso; no crees otro gasto por el mismo costo. No generan existencias.</p></fieldset>
    <fieldset data-catalog-physical><legend>Inventario y costo</legend><div class="bm-form-grid">${amountField('Costo unitario COP', 'costoUnitario', item.costoUnitario || 0)}${select(
      'Control de inventario',
      'controlInventario',
      [
        ['true', 'Controlar existencias'],
        ['false', 'Sin control de existencias'],
      ],
      String(item.controlInventario !== false),
    )}<div data-catalog-stock>${!item.id ? amountField('Existencia inicial', 'stock', 0) : ''}${amountField('Existencia mínima', 'stockMinimo', item.stockMinimo || 0)}</div>${select('Proveedor asociado', 'proveedorId', entityOptions('proveedores', 'Sin proveedor'), item.proveedorId)}</div><p class="bm-note">El producto fabricado conserva sus recetas y costos de lote. Cambiar de tipo o control con historial requiere crear otro elemento.</p></fieldset><p class="bm-note">Margen sobre venta = (precio − costo) / precio. Ganancia sobre costo = (precio − costo) / costo.</p>`;
  }
  function toggle(group, visible) {
    if (!group) return;
    group.hidden = !visible;
    for (const input of group.querySelectorAll('input,select')) input.disabled = !visible;
  }
  function update(root) {
    const type = root.querySelector('[name="tipo"]');
    if (!root.querySelector('[data-catalog-service]')) return;
    const service = type.value === 'SERVICIO';
    toggle(root.querySelector('[data-catalog-service]'), service);
    toggle(root.querySelector('[data-catalog-physical]'), !service);
    toggle(
      root.querySelector('[data-catalog-stock]'),
      !service && root.querySelector('[name="controlInventario"]').value !== 'false',
    );
  }
  window.BusinessCatalogView = { fields, update };
})();
