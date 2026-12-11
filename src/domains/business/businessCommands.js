/**
 * Los comandos empresariales mutan un candidato del repositorio. Venta, inventario, pagos y
 * bitácora deben confirmarse juntos; no añadir escrituras independientes desde estas reglas.
 */
(function () {
  'use strict';
  // Pure business mutators: change only the candidate passed by BusinessRepository.
  // No DOM access, notifications, persistence calls or network operations belong here.
  const M = window.InvoiceMoney;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const uuid = () => {
    if (!window.crypto?.randomUUID) throw new Error('Use localhost o HTTPS.');
    return window.crypto.randomUUID();
  };
  const today = () =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const text = (v, required = false, max = 200) => {
    const s = String(v ?? '').trim();
    if ((required && !s) || s.length > max) {
      throw new Error(`Texto obligatorio o demasiado largo (máximo ${max}).`);
    }
    return s;
  };
  const date = (v) => {
    const s = String(v || today());
    if (!window.FinanzasDates.esFechaISOValida(s)) throw new Error('Fecha inválida.');
    return s;
  };
  const units = (v, scale = 2) => M.units(v ?? '0', scale);
  const decimal = M.decimal;
  // El JSON conserva Number por compatibilidad, pero nunca se pierde una unidad
  // de la escala del campo durante esa proyección de un resultado BigInt.
  const number = (v, scale = 2) => {
    const result = Number(decimal(v, scale));
    const restored = result < 0 ? -M.units(-result, scale) : M.units(result, scale);
    if (restored !== v) {
      throw new Error('El importe o cantidad no conserva la precisión requerida.');
    }
    return result;
  };
  const quantity = (v, positive = false) => {
    const q = units(v, 4);
    if ((positive && !q) || q > 10000000000000n) {
      throw new Error(
        'Cantidad inválida: use hasta cuatro decimales y máximo mil millones de unidades.',
      );
    }
    return q;
  };
  const money = (v, positive = false) => {
    const n = units(v);
    if ((positive && !n) || n > 100000000000000n) {
      throw new Error('Importe fuera del límite permitido.');
    }
    return n;
  };
  const normalizeDoc = (v) =>
    String(v || '')
      .replace(/[.\s-]/g, '')
      .toUpperCase();
  function business(state, write = true, allowEmpty = false) {
    if (state.moduloActivo !== 'EMPRESARIAL') {
      throw new Error('Esta operación pertenece exclusivamente a Mi Negocio.');
    }
    const b = state.negocios.find((b) => b.id === state.negocioActivoId);
    const role = state.usuario?.facturacionRol || 'PROPIETARIO_LOCAL';
    if (!['PROPIETARIO_LOCAL', 'FACTURADOR', 'LECTOR'].includes(role)) {
      throw new Error('Rol empresarial inválido.');
    }
    if (write && role === 'LECTOR') throw new Error('Permiso de solo lectura.');
    if (
      !b &&
      allowEmpty &&
      state.negocios.length === 0 &&
      role === 'PROPIETARIO_LOCAL' &&
      !state.usuario?.facturacionNegocios
    ) {
      return { id: null };
    }
    if (!b) throw new Error('Seleccione un negocio.');
    if (state.usuario?.facturacionNegocios && !state.usuario.facturacionNegocios.includes(b.id)) {
      throw new Error('Sin permiso para este negocio.');
    }
    return b;
  }
  function find(state, collection, id, allowArchived = false) {
    const r = state[collection].find(
      (r) =>
        r.id === id &&
        (collection === 'negocios'
          ? r.id === state.negocioActivoId
          : r.negocioId === state.negocioActivoId),
    );
    if (!r || (!allowArchived && r.estado === 'ARCHIVADO')) {
      throw new Error(`Registro no disponible en ${collection} del negocio activo.`);
    }
    return r;
  }
  function revision(r, data) {
    if (data.revision !== undefined && data.revision !== (r.revision || 0)) {
      throw new Error('El registro cambió en otra pestaña. Vuelva a abrirlo.');
    }
  }
  function result(collection, record, message = '') {
    return { collection, record, message };
  }
  function record(state, data = {}) {
    return {
      id: uuid(),
      negocioId: state.negocioActivoId,
      businessVersion: 1,
      revision: 1,
      createdAt: new Date().toISOString(),
      ...data,
    };
  }
  function stock(state, p, delta, type, reason, referenceId, fecha = today()) {
    window.BusinessCatalogDomain.assertInventory(p);
    const before = quantity(p.stock),
      next = before + delta;
    if (next < 0n) throw new Error(`Stock insuficiente para ${p.nombre}.`);
    quantity(decimal(next, 4));
    p.stock = number(next, 4);
    p.revision = (p.revision || 0) + 1;
    state.movimientosInventario.push(
      record(state, {
        productoId: p.id,
        productoNombre: p.nombre,
        tipo: type,
        cantidad: number(delta < 0n ? -delta : delta, 4),
        stockAnterior: number(before, 4),
        stockPosterior: p.stock,
        motivo: reason,
        referenciaId: referenceId,
        fecha,
      }),
    );
  }
  function recalcBalances(state) {
    for (const c of state.clientes.filter((c) => c.negocioId === state.negocioActivoId)) {
      c.saldoPendiente = number(
        state.ventas
          .filter(
            (v) => v.negocioId === c.negocioId && v.clienteId === c.id && v.estado !== 'ANULADA',
          )
          .reduce((s, v) => s + money(v.saldoPendiente), 0n),
      );
    }
    for (const p of state.proveedores.filter((p) => p.negocioId === state.negocioActivoId)) {
      p.saldoPendiente = number(
        [...state.compras, ...state.gastosNegocio]
          .filter(
            (v) => v.negocioId === p.negocioId && v.proveedorId === p.id && v.estado !== 'ANULADA',
          )
          .reduce((s, v) => s + money(v.saldoPendiente), 0n),
      );
    }
  }
  function contact(state, data, collection) {
    const existing = data.id ? find(state, collection, data.id, true) : null;
    if (existing) revision(existing, data);
    const nombre = text(data.nombre, true),
      cedula = text(data.cedula || data.documento),
      email = text(data.email),
      tipoDocumento = text(data.tipoDocumento || 'CC');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Correo inválido.');
    if (collection === 'clientes' && !/^[a-zA-Z0-9-]{3,20}$/.test(cedula)) {
      throw new Error('Identificación del cliente inválida.');
    }
    if (
      state[collection].some(
        (c) =>
          c.negocioId === state.negocioActivoId &&
          c.id !== existing?.id &&
          ((cedula && normalizeDoc(c.cedula || c.documento) === normalizeDoc(cedula)) ||
            (!cedula && c.nombre.toLowerCase() === nombre.toLowerCase())),
      )
    ) {
      throw new Error('Ya existe este contacto en el negocio.');
    }
    const values = {
      nombre,
      cedula,
      documento: cedula,
      tipoDocumento,
      email,
      telefono: text(data.telefono),
      direccion: text(data.direccion),
      estado: ['ACTIVO', 'ARCHIVADO'].includes(data.estado)
        ? data.estado
        : existing?.estado || 'ACTIVO',
    };
    if (existing) {
      Object.assign(existing, values, { revision: (existing.revision || 0) + 1 });
      return result(collection, existing);
    }
    const c = record(state, { ...values, saldoPendiente: 0 });
    state[collection].push(c);
    return result(collection, c);
  }
  function product(state, data) {
    const old = data.id ? find(state, 'productos', data.id, true) : null;
    if (old) revision(old, data);
    const nombre = text(data.nombre, true),
      sku = text(data.sku),
      proveedorId = data.proveedorId || null;
    if (proveedorId) find(state, 'proveedores', proveedorId);
    if (
      sku &&
      state.productos.some(
        (p) =>
          p.negocioId === state.negocioActivoId &&
          p.id !== old?.id &&
          p.sku?.toLowerCase() === sku.toLowerCase(),
      )
    ) {
      throw new Error('El código SKU ya existe.');
    }
    if (old && data.stock !== undefined && quantity(data.stock) !== quantity(old.stock)) {
      throw new Error('Use Movimiento de inventario para cambiar existencias.');
    }
    const values = {
      nombre,
      sku,
      proveedorId,
      descripcion: text(data.descripcion),
      unidadMedida: window.BusinessProductUnits.normalize(data.unidadMedida ?? old?.unidadMedida),
      precioVenta: number(units(data.precioVenta, 4), 4),
      costoUnitario: number(units(data.costoUnitario ?? data.precioCompra, 4), 4),
      stockMinimo: number(quantity(data.stockMinimo), 4),
      estado: data.estado === 'ARCHIVADO' ? 'ARCHIVADO' : 'DISPONIBLE',
      ...window.BusinessCatalogDomain.normalize(data, old),
    };
    window.BusinessCatalogDomain.assertChange(state, old, values);
    if (old) {
      Object.assign(old, values, { revision: (old.revision || 0) + 1 });
      return result('productos', old);
    }
    const p = record(state, { ...values, precioCompra: values.costoUnitario, stock: 0 });
    state.productos.push(p);
    if (quantity(data.stock)) {
      stock(state, p, quantity(data.stock), 'ENTRADA', 'Existencia inicial', p.id);
    }
    return result('productos', p);
  }
  const trashCollections = [
    'productos',
    'clientes',
    'proveedores',
    'empleados',
    'formulas',
    'ordenesProduccion',
  ];
  /** Referencias vivas e históricas: la bitácora se conserva incluso al purgar un catálogo. */
  function hasReferences(state, collection, record) {
    const fields =
      {
        productos: ['productoId', 'materiaPrimaId', 'productId'],
        clientes: ['clienteId', 'customerId'],
        proveedores: ['proveedorId', 'supplierId'],
        empleados: ['empleadoId'],
        formulas: ['formulaId'],
        ordenesProduccion: ['ordenProduccionId'],
      }[collection] || [];
    const contains = (value) =>
      value &&
      typeof value === 'object' &&
      Object.entries(value).some(
        ([key, child]) => (fields.includes(key) && child === record.id) || contains(child),
      );
    return (
      (collection === 'productos' && Number(record.stock) !== 0) ||
      window.BusinessSchema.collections.some((key) =>
        (state[key] || []).some((row) => row !== record && contains(row)),
      ) ||
      (state.facturacion?.documents || []).some(contains)
    );
  }
  function archive(state, data) {
    if (!trashCollections.includes(data.collection)) {
      throw new Error('Esta colección no admite papelera.');
    }
    const r = find(state, data.collection, data.id, true);
    revision(r, data);
    if (
      data.collection === 'ordenesProduccion' &&
      !['BORRADOR', 'PENDIENTE', 'CANCELADA', 'ARCHIVADO'].includes(r.estado)
    ) {
      throw new Error('Cancela la orden antes de enviarla a la papelera.');
    }
    if (r.estado !== 'ARCHIVADO') r.estadoAnterior = r.estado;
    r.estado = 'ARCHIVADO';
    r.archivadoEn = new Date().toISOString();
    r.revision = (r.revision || 0) + 1;
    return result(data.collection, r, 'Enviado a la papelera. Su información se conserva.');
  }
  function restoreArchived(state, data) {
    if (!trashCollections.includes(data.collection)) throw new Error('Colección no restaurable.');
    const r = find(state, data.collection, data.id, true);
    revision(r, data);
    if (r.estado !== 'ARCHIVADO') throw new Error('El registro no está en la papelera.');
    const fallback =
      data.collection === 'productos'
        ? 'DISPONIBLE'
        : data.collection === 'ordenesProduccion'
          ? 'BORRADOR'
          : 'ACTIVO';
    r.estado = r.estadoAnterior && r.estadoAnterior !== 'ARCHIVADO' ? r.estadoAnterior : fallback;
    if (
      data.collection === 'ordenesProduccion' &&
      !['BORRADOR', 'PENDIENTE', 'CANCELADA'].includes(r.estado)
    ) {
      r.estado = 'BORRADOR';
    }
    delete r.estadoAnterior;
    delete r.archivadoEn;
    r.revision = (r.revision || 0) + 1;
    return result(data.collection, r, 'Registro restaurado.');
  }
  function purgeArchived(state, data) {
    if (!trashCollections.includes(data.collection) || data.confirmar !== true) {
      throw new Error('Confirma la eliminación definitiva.');
    }
    const r = find(state, data.collection, data.id, true);
    revision(r, data);
    if (r.estado !== 'ARCHIVADO') throw new Error('Primero envía el registro a la papelera.');
    if (hasReferences(state, data.collection, r)) {
      throw new Error(
        'No se puede eliminar definitivamente: tiene existencias o relaciones con el historial. Puedes conservarlo en la papelera o restaurarlo.',
      );
    }
    state[data.collection] = state[data.collection].filter((row) => row.id !== r.id);
    return result(
      data.collection,
      { id: r.id, deleted: true },
      'Eliminado definitivamente del catálogo. La auditoría se conserva.',
    );
  }
  function calculateLines(state, data, purchase = false) {
    return M.calculate(
      (data.detalles || []).map((l) => {
        const p = find(state, 'productos', l.productoId);
        if (purchase) window.BusinessCatalogDomain.assertInventory(p);
        return {
          ...window.BusinessCatalogDomain.snapshot(p),
          productId: p.id,
          description: p.nombre,
          sku: p.sku || '',
          unit: p.unidadMedida,
          quantity: l.cantidad,
          unitPrice: purchase
            ? l.precioUnitario === undefined
              ? p.precioVenta
              : l.precioUnitario
            : window.BusinessCatalogDomain.saleUnitPrice(p, l.precioUnitario),
          unitCost: purchase ? '0' : String(p.costoUnitario || 0),
          discountPercent: l.descuentoPorcentaje || '0',
          taxKind: l.tipoImpuesto || 'IVA',
          taxRate: l.tarifaImpuesto || '0',
        };
      }),
    );
  }
  function payment(state, collection, parent, value, method, notes = '', fecha = today()) {
    const amount = money(value, true),
      balance = money(parent.saldoPendiente);
    if (amount > balance) throw new Error('El pago no puede superar el saldo pendiente.');
    if (date(fecha) < parent.fecha) {
      throw new Error('La fecha del pago no puede ser anterior al documento.');
    }
    parent.saldoPendiente = number(balance - amount);
    parent.montoPagado = number(
      money(parent.montoPagado ?? number(money(parent.total ?? parent.monto) - balance)) + amount,
    );
    if (collection === 'pagosVenta') parent.estado = parent.saldoPendiente ? 'PENDIENTE' : 'PAGADA';
    const link =
      collection === 'pagosVenta'
        ? { ventaId: parent.id, clienteId: parent.clienteId, clienteNombre: parent.clienteNombre }
        : collection === 'pagosCompra'
          ? {
              compraId: parent.id,
              proveedorId: parent.proveedorId,
              proveedorNombre: parent.proveedorNombre,
            }
          : { gastoId: parent.id, proveedorId: parent.proveedorId };
    const p = record(state, {
      ...link,
      monto: number(amount),
      fecha: date(fecha),
      metodoPago: text(method || 'Efectivo', true),
      notas: text(notes),
    });
    state[collection].push(p);
    recalcBalances(state);
    return result(collection, p);
  }
  function purchase(state, data) {
    const provider = find(state, 'proveedores', data.proveedorId),
      totals = calculateLines(state, data, true),
      total = money(totals.total);
    const paid = money(data.montoPagado ?? totals.total);
    if (paid > total) throw new Error('El pago supera el total de compra.');
    const fecha = date(data.fecha),
      due = date(data.fechaVencimiento || fecha);
    if (due < fecha) throw new Error('El vencimiento es anterior a la compra.');
    const p = record(state, {
      proveedorId: provider.id,
      proveedorNombre: provider.nombre,
      proveedorSnapshot: clone(provider),
      fecha,
      fechaVencimiento: due,
      total: number(total),
      subtotal: Number(totals.base),
      impuestos: Number(totals.tax),
      montoPagado: 0,
      saldoPendiente: number(total),
      estado: 'CONFIRMADA',
      observaciones: text(data.observaciones),
      detalles: totals.lines.map((l) => ({
        productoId: l.productId,
        productoNombre: l.description,
        cantidad: Number(l.quantity),
        precioUnitario: Number(l.unitPrice),
        subtotal: Number(l.base),
        impuesto: Number(l.tax),
      })),
      calculo: totals,
    });
    state.compras.unshift(p);
    p.inventorySnapshot = [...new Set(totals.lines.map((l) => l.productId))].map((id) => {
      const item = find(state, 'productos', id);
      return { productId: id, beforeStock: item.stock, beforeCost: item.costoUnitario || 0 };
    });
    for (const l of totals.lines) {
      if (!window.BusinessCatalogDomain.lineTracked(l)) continue;
      const item = find(state, 'productos', l.productId),
        q = quantity(l.quantity),
        old = quantity(item.stock),
        oldCost = units(item.costoUnitario, 4);
      item.costoUnitario = number(M.round(old * oldCost + money(l.base) * 1000000n, old + q), 4);
      item.precioCompra = Number(l.unitPrice);
      stock(state, item, q, 'ENTRADA', `Compra ${p.id}`, p.id, fecha);
    }
    for (const snapshot of p.inventorySnapshot) {
      const item = find(state, 'productos', snapshot.productId);
      snapshot.afterStock = item.stock;
      snapshot.afterCost = item.costoUnitario;
    }
    if (paid) {
      payment(state, 'pagosCompra', p, decimal(paid), data.metodoPago, 'Pago inicial', fecha);
    }
    recalcBalances(state);
    return result('compras', p);
  }
  function sale(state, data) {
    let client = data.clienteId
      ? find(state, 'clientes', data.clienteId)
      : state.clientes.find(
          (c) =>
            c.negocioId === state.negocioActivoId &&
            normalizeDoc(c.cedula) === normalizeDoc(data.clienteCedula),
        );
    if (!client) {
      client = contact(
        state,
        {
          nombre: data.clienteNombre,
          cedula: data.clienteCedula,
          email: data.clienteEmail,
          direccion: data.clienteDireccion,
          telefono: data.clienteTelefono,
        },
        'clientes',
      ).record;
    }
    if (client.estado === 'ARCHIVADO') {
      throw new Error('El cliente está archivado. Reactívelo antes de vender.');
    }
    const totals = calculateLines(state, data),
      required = new Map();
    for (const l of totals.lines) {
      if (!window.BusinessCatalogDomain.lineTracked(l)) continue;
      required.set(l.productId, (required.get(l.productId) || 0n) + quantity(l.quantity, true));
    }
    for (const [id, q] of required) {
      if (quantity(find(state, 'productos', id).stock) < q) {
        throw new Error('Stock insuficiente para confirmar la venta.');
      }
    }
    const fecha = date(data.fecha),
      due = date(data.fechaVencimiento || fecha),
      total = money(totals.total),
      paid = money(data.montoPagado ?? (data.tipoPago === 'CREDITO' ? '0' : totals.total));
    if (paid > total || due < fecha) throw new Error('Pago o vencimiento inválidos.');
    const f = state.businessLedger,
      sequenceKey = `${state.negocioActivoId}:COMPROBANTE`;
    if ((f.sequences[sequenceKey] || 0) >= 999999999) {
      throw new Error('Consecutivo interno agotado.');
    }
    f.sequences[sequenceKey] = (f.sequences[sequenceKey] || 0) + 1;
    const v = record(state, {
      numeroFactura: `COMP-${String(f.sequences[sequenceKey]).padStart(6, '0')}`,
      tipoDocumento: 'COMPROBANTE_INTERNO',
      commercialVersion: 1,
      clienteId: client.id,
      clienteNombre: client.nombre,
      clienteCedula: client.cedula,
      clienteSnapshot: clone(client),
      fecha,
      fechaVencimiento: due,
      tipoPago: paid < total ? 'CREDITO' : 'CONTADO',
      metodoPago: text(data.metodoPago || 'Efectivo'),
      total: Number(totals.total),
      subtotal: Number(totals.base),
      impuestos: Number(totals.tax),
      costoTotalVenta: Number(totals.cost),
      saldoPendiente: Number(totals.total),
      montoPagado: 0,
      estado: 'PENDIENTE',
      notas: text(data.notas),
      calculo: totals,
      detalles: totals.lines.map((l) => ({
        itemType: l.itemType,
        inventoryTracked: l.inventoryTracked,
        costoOperativoUnitario: l.serviceOperatingUnitCost,
        costoManoObraUnitario: l.serviceLaborUnitCost,
        costoTotal: Number(l.cost),
        productoId: l.productId,
        productoNombre: l.description,
        cantidad: Number(l.quantity),
        precioUnitario: Number(l.unitPrice),
        costoUnitario: Number(l.unitCost),
        subtotal: Number(l.base),
      })),
    });
    state.ventas.unshift(v);
    window.BusinessCatalogDomain.postServiceCosts(state, v);
    for (const [id, q] of required) {
      stock(
        state,
        find(state, 'productos', id),
        -q,
        'SALIDA',
        `Venta ${v.numeroFactura}`,
        v.id,
        fecha,
      );
    }
    if (paid) {
      payment(state, 'pagosVenta', v, decimal(paid), data.metodoPago, 'Pago inicial', fecha);
    }
    recalcBalances(state);
    return result('ventas', v);
  }
  function movement(state, data, collection) {
    const old = data.id ? find(state, collection, data.id) : null;
    if (old) revision(old, data);
    if (old?.esCostoProduccion || old?.esCostoServicio) {
      throw new Error('El costo del lote es histórico; registra sus pagos sin editarlo.');
    }
    if (old?.estado === 'ANULADA') throw new Error('No puede editar un movimiento anulado.');
    const amount = money(data.monto, true),
      provider = data.proveedorId ? find(state, 'proveedores', data.proveedorId) : null;
    const values = {
      monto: number(amount),
      fecha: date(data.fecha),
      categoria: text(data.categoria || 'Otros'),
      descripcion: text(data.descripcion, true),
      proveedorId: provider?.id || null,
      proveedorNombre: provider?.nombre || '',
      metodoPago: text(data.metodoPago || 'Efectivo'),
      estado: 'CONFIRMADA',
    };
    if (old) {
      if (collection === 'gastosNegocio') {
        const paid = money(old.montoPagado ?? old.monto);
        if (amount < paid) {
          throw new Error(
            'El nuevo gasto no puede ser inferior a lo pagado. Anule el gasto para corregirlo.',
          );
        }
        values.saldoPendiente = number(amount - paid);
      }
      Object.assign(old, values, { revision: (old.revision || 0) + 1 });
      recalcBalances(state);
      return result(collection, old);
    }
    const r = record(state, values);
    state[collection].unshift(r);
    if (collection === 'gastosNegocio') {
      const paid = money(data.montoPagado ?? values.monto);
      if (paid > amount || (paid < amount && !provider)) {
        throw new Error('Un gasto a crédito requiere proveedor y un pago válido.');
      }
      r.fechaVencimiento = date(data.fechaVencimiento || r.fecha);
      if (r.fechaVencimiento < r.fecha) throw new Error('Vencimiento inválido.');
      r.montoPagado = 0;
      r.saldoPendiente = number(amount);
      if (paid) {
        payment(state, 'pagosGasto', r, decimal(paid), values.metodoPago, 'Pago inicial', r.fecha);
      }
    }
    recalcBalances(state);
    return result(collection, r);
  }
  function cancel(state, data, internalProduction = false) {
    const collection = data.collection;
    if (
      !['ventas', 'compras', 'gastosNegocio', 'ingresosNegocio', 'pagosEmpleado'].includes(
        collection,
      )
    ) {
      throw new Error('Anulación no permitida.');
    }
    const r = find(state, collection, data.id);
    if (r.esCostoProduccion && !internalProduction) {
      throw new Error('Revierte la producción para anular este costo capitalizado.');
    }
    if (r.estado === 'ANULADA') return result(collection, r, 'El registro ya está anulado.');
    if (r.invoiceDocumentId) {
      throw new Error('Use una nota crédito en Facturación simulada para corregir esta venta.');
    }
    const reason = text(data.motivo, true),
      fecha = date(data.fecha);
    // La reversión pertenece al documento; no puede crear inventario antes de su origen.
    if (fecha < r.fecha) throw new Error('La anulación no puede ser anterior al documento.');
    if (collection === 'ventas') window.BusinessCatalogDomain.cancelServiceCosts(state, r.id);
    if (r.esCostoServicio) {
      throw new Error('Anule o ajuste la venta vinculada al costo de servicio.');
    }
    if (['ventas', 'compras'].includes(collection)) {
      const amounts = new Map();
      for (const l of r.detalles) {
        if (!window.BusinessCatalogDomain.lineTracked(l)) continue;
        amounts.set(l.productoId, (amounts.get(l.productoId) || 0n) + quantity(l.cantidad));
      }
      for (const [id, q] of amounts) {
        const item = find(state, 'productos', id, true);
        if (collection === 'ventas') {
          const current = quantity(item.stock),
            returnedValue = r.detalles
              .filter((l) => l.productoId === id)
              .reduce((sum, l) => sum + quantity(l.cantidad) * units(l.costoUnitario || 0, 4), 0n);
          item.costoUnitario = number(
            M.round(current * units(item.costoUnitario, 4) + returnedValue, current + q),
            4,
          );
        }
        if (collection === 'compras') {
          const current = quantity(item.stock),
            snapshot = r.inventorySnapshot?.find((s) => s.productId === id);
          if (current < q) {
            throw new Error('No hay inventario suficiente para devolver esta compra.');
          }
          if (
            snapshot &&
            current === quantity(snapshot.afterStock) &&
            units(item.costoUnitario, 4) === units(snapshot.afterCost, 4)
          ) {
            item.costoUnitario = snapshot.beforeCost;
          } else {
            const removedValue =
              r.detalles
                .filter((l) => l.productoId === id)
                .reduce((sum, l) => sum + money(l.subtotal), 0n) * 1000000n;
            const remainingValue = current * units(item.costoUnitario, 4) - removedValue;
            if (remainingValue < 0n) {
              throw new Error(
                'Los costos cambiaron; concilie el costo de inventario antes de anular la compra.',
              );
            }
            item.costoUnitario =
              current === q ? 0 : number(M.round(remainingValue, current - q), 4);
          }
        }
        stock(
          state,
          item,
          collection === 'ventas' ? q : -q,
          collection === 'ventas' ? 'ENTRADA' : 'SALIDA',
          `Anulación: ${reason}`,
          r.id,
          fecha,
        );
      }
    }
    const paid =
      collection === 'ingresosNegocio'
        ? money(r.monto)
        : collection === 'pagosEmpleado'
          ? money(r.monto)
          : money(r.montoPagado ?? number(money(r.total ?? r.monto) - money(r.saldoPendiente)));
    if (paid) {
      state.devolucionesNegocio.push(
        record(state, {
          origenId: r.id,
          origenTipo: collection,
          tipo: ['ventas', 'ingresosNegocio'].includes(collection) ? 'SALIDA' : 'ENTRADA',
          monto: number(paid),
          fecha,
          motivo: reason,
        }),
      );
    }
    r.estado = 'ANULADA';
    r.anulacion = { motivo: reason, fecha };
    r.montoPagado = number(paid);
    if (r.saldoPendiente !== undefined) r.saldoPendiente = 0;
    recalcBalances(state);
    return result(collection, r, 'Anulado con movimiento de reversión e historial conservado.');
  }
  function employee(state, data) {
    const old = data.id ? find(state, 'empleados', data.id, true) : null;
    if (old) revision(old, data);
    const values = {
      nombre: text(data.nombre, true),
      cedula: text(data.cedula),
      cargo: text(data.cargo || 'Colaborador'),
      telefono: text(data.telefono),
      salario: number(money(data.salario)),
      fechaIngreso: date(data.fechaIngreso),
      estado: ['ACTIVO', 'INACTIVO', 'ARCHIVADO'].includes(data.estado) ? data.estado : 'ACTIVO',
    };
    if (
      values.cedula &&
      state.empleados.some(
        (e) =>
          e.negocioId === state.negocioActivoId &&
          e.id !== old?.id &&
          normalizeDoc(e.cedula) === normalizeDoc(values.cedula),
      )
    ) {
      throw new Error('Empleado ya registrado.');
    }
    if (old) {
      Object.assign(old, values, { revision: (old.revision || 0) + 1 });
      return result('empleados', old);
    }
    const e = record(state, values);
    state.empleados.push(e);
    return result('empleados', e);
  }
  function formula(state, data) {
    const old = data.id ? find(state, 'formulas', data.id, true) : null;
    if (old) revision(old, data);
    const target = find(state, 'productos', data.productoId),
      cantidadBase = number(quantity(data.cantidadBase, true), 4);
    window.BusinessCatalogDomain.assertInventory(target);
    if (!Array.isArray(data.ingredientes) || !data.ingredientes.length) {
      throw new Error('Incluya ingredientes.');
    }
    const ingredients = data.ingredientes.map((i) => {
      const p = find(state, 'productos', i.materiaPrimaId);
      window.BusinessCatalogDomain.assertInventory(p);
      if (p.id === target.id) throw new Error('Un producto no puede ser su propio insumo.');
      return {
        materiaPrimaId: p.id,
        materiaPrimaNombre: p.nombre,
        cantidadRequerida: number(quantity(i.cantidadRequerida, true), 4),
        desperdicioPorcentaje: number(units(i.desperdicioPorcentaje ?? 0)),
        unidadMedida: p.unidadMedida,
      };
    });
    const values = {
      productionCostVersion: 1,
      referencia: text(data.referencia),
      categoria: text(data.categoria),
      tiempoEstimado: text(data.tiempoEstimado),
      unidadMedida: target.unidadMedida,
      manoObra: window.BusinessProductionDomain.normalizeLabor(data.manoObra ?? old?.manoObra),
      costosAdicionales: window.BusinessProductionDomain.normalizeExtras(
        data.costosAdicionales ?? old?.costosAdicionales,
      ),
      precio: data.precio || old?.precio || { modalidad: 'COSTO', porcentaje: 0 },
      nombre: text(data.nombre, true),
      productoId: target.id,
      productoNombre: target.nombre,
      cantidadBase,
      ingredientes: ingredients,
      descripcion: text(data.descripcion),
      estado: data.estado === 'ARCHIVADO' ? 'ARCHIVADO' : 'ACTIVO',
    };
    values.costoAnterior = old?.ultimoCostoEstimado ?? null;
    values.ultimoCostoEstimado = window.BusinessProductionDomain.estimate(
      state,
      { ...values, negocioId: state.negocioActivoId },
      cantidadBase,
    ).costoTotal;
    if (old) {
      Object.assign(old, values, { revision: (old.revision || 0) + 1 });
      return result('formulas', old);
    }
    const f = record(state, values);
    state.formulas.push(f);
    return result('formulas', f);
  }
  const productionCommands = window.BusinessProductionCommands.create({
    find,
    record,
    stock,
    result,
    revision,
    date,
    text,
    clone,
    number,
    units,
    quantity,
    decimal,
    payment,
    cancel,
    recalcBalances,
  });
  function production(state, data) {
    return productionCommands.produce(state, data);
  }
  const commands = {
    ...productionCommands,
    restoreArchived,
    purgeArchived,
    saveReportPreferences(s, d) {
      const b = business(s, false);
      b.reportPreferences = window.BusinessReportPreferences.validate(d);
      b.revision = (b.revision || 0) + 1;
      return result('negocios', b, 'Vista guardada y verificada para este negocio.');
    },
    saveProduct: product,
    saveCustomer: (s, d) => contact(s, d, 'clientes'),
    saveSupplier: (s, d) => contact(s, d, 'proveedores'),
    archive,
    sale,
    purchase,
    saveExpense: (s, d) => movement(s, d, 'gastosNegocio'),
    saveIncome: (s, d) => movement(s, d, 'ingresosNegocio'),
    cancel,
    saveEmployee: employee,
    saveFormula: formula,
    production,
    adjustStock(s, d) {
      const p = find(s, 'productos', d.productoId),
        target = quantity(d.nuevoStock);
      stock(
        s,
        p,
        target - quantity(p.stock),
        'AJUSTE',
        text(d.motivo, true),
        uuid(),
        date(d.fecha),
      );
      return result('productos', p);
    },
    inventoryMovement(s, d) {
      const p = find(s, 'productos', d.productoId);
      if (!['ENTRADA', 'SALIDA', 'AJUSTE'].includes(d.tipo)) {
        throw new Error('Movimiento inválido.');
      }
      const q = quantity(d.cantidad, d.tipo !== 'AJUSTE'),
        delta = d.tipo === 'AJUSTE' ? q - quantity(p.stock) : d.tipo === 'SALIDA' ? -q : q;
      stock(s, p, delta, d.tipo, text(d.motivo, true), uuid(), date(d.fecha));
      return result('productos', p);
    },
    paySale(s, d) {
      const v = find(s, 'ventas', d.ventaId);
      if (v.invoiceDocumentId) throw new Error('Registre este cobro en Facturación simulada.');
      if (v.estado === 'ANULADA' || (d.clienteId && v.clienteId !== d.clienteId)) {
        throw new Error('Venta o cliente inválidos.');
      }
      return payment(s, 'pagosVenta', v, d.monto, d.metodoPago, d.notas, d.fecha);
    },
    payPurchase(s, d) {
      const p = find(s, d.collection === 'gastosNegocio' ? 'gastosNegocio' : 'compras', d.id);
      if (p.estado === 'ANULADA') throw new Error('Obligación anulada.');
      return payment(
        s,
        d.collection === 'gastosNegocio' ? 'pagosGasto' : 'pagosCompra',
        p,
        d.monto,
        d.metodoPago,
        d.notas,
        d.fecha,
      );
    },
    payroll(s, d) {
      if (d.gastoProduccionId) {
        const expense = find(s, 'gastosNegocio', d.gastoProduccionId);
        if (!expense.esCostoProduccion || expense.empleadoId !== d.empleadoId) {
          throw new Error('Obligación de fabricación no válida para el trabajador.');
        }
        if (expense.estado === 'ANULADA') throw new Error('La obligación está anulada.');
        return payment(s, 'pagosGasto', expense, d.monto, d.metodoPago, d.concepto, date(d.fecha));
      }
      const e = find(s, 'empleados', d.empleadoId);
      if (e.estado !== 'ACTIVO') throw new Error('El empleado no está activo.');
      const p = record(s, {
        empleadoId: e.id,
        empleadoNombre: e.nombre,
        empleadoSnapshot: clone(e),
        monto: number(money(d.monto, true)),
        concepto: text(d.concepto, true),
        periodo: text(d.periodo, true),
        metodoPago: text(d.metodoPago || 'Transferencia'),
        fecha: date(d.fecha),
        estado: 'CONFIRMADA',
      });
      s.pagosEmpleado.push(p);
      return result('pagosEmpleado', p);
    },
    saveBusiness(s, d) {
      const old = d.id ? find(s, 'negocios', d.id) : null;
      if (old) revision(old, d);
      const v = {
        nombre: text(d.nombre, true),
        tipo: text(d.tipo),
        descripcion: text(d.descripcion),
        nit: text(d.nit),
        email: text(d.email),
        direccion: text(d.direccion),
        telefono: text(d.telefono),
        moneda: 'COP',
      };
      if (old) {
        Object.assign(old, v, { revision: (old.revision || 0) + 1 });
        return result('negocios', old);
      }
      const b = { id: uuid(), ...v, revision: 1 };
      s.negocios.push(b);
      s.negocioActivoId = b.id;
      return result('negocios', b);
    },
    selectBusiness(s, d) {
      const b = s.negocios.find((n) => n.id === d.id);
      if (!b || (s.usuario?.facturacionNegocios && !s.usuario.facturacionNegocios.includes(b.id))) {
        throw new Error('Negocio no disponible.');
      }
      s.negocioActivoId = b.id;
      return result('negocios', b);
    },
    deleteBusiness(s, d) {
      const b = find(s, 'negocios', d.id);
      if (
        s.negocios.length <= 1 ||
        window.BusinessSchema.collections.some(
          (k) => k !== 'negocios' && s[k].some((r) => r.negocioId === b.id),
        ) ||
        s.facturacion?.documents.some((doc) => doc.businessId === b.id)
      ) {
        throw new Error('Conserve el negocio: es el único o tiene historial.');
      }
      s.negocios = s.negocios.filter((n) => n.id !== b.id);
      s.negocioActivoId = s.negocios[0].id;
      return result('negocios', { id: b.id, deleted: true });
    },
  };
  window.BusinessCommands = { commands, business, clone, uuid, trashCollections, hasReferences };
  window.BusinessUtils = { today, uuid, money, quantity, decimal };
})();
