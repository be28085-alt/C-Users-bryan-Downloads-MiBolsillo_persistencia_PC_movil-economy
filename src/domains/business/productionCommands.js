/** Extiende los comandos del negocio: una producción confirma inventario y obligaciones juntos. */
(function () {
  'use strict';
  function create(api) {
    const {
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
      payment,
      cancel,
      recalcBalances,
    } = api;
    const D = window.BusinessProductionDomain,
      M = window.InvoiceMoney;
    function makeObligation(state, batch, line, category) {
      if (!M.units(line.costo)) return;
      const expense = record(state, {
        produccionId: batch.id,
        empleadoId: line.empleadoId || null,
        trabajador: line.trabajador || '',
        esCostoProduccion: true,
        descripcion: `${category}: ${line.actividad || line.concepto}`,
        categoria: category,
        monto: line.costo,
        montoPagado: 0,
        saldoPendiente: line.costo,
        fecha: batch.fecha,
        fechaVencimiento: batch.fecha,
        estado: 'CONFIRMADA',
        metodoPago: 'Efectivo',
      });
      state.gastosNegocio.unshift(expense);
      line.obligacionId = expense.id;
      if (line.montoPagado) {
        payment(
          state,
          'pagosGasto',
          expense,
          String(line.montoPagado),
          'Efectivo',
          'Pago de fabricación',
          batch.fecha,
        );
      }
    }
    function produce(state, data) {
      const recipe = find(state, 'formulas', data.formulaId);
      const costs = D.estimate(state, recipe, data.cantidad, data);
      const required = new Map();
      for (const line of costs.materiales) {
        required.set(
          line.materiaPrimaId,
          (required.get(line.materiaPrimaId) || 0n) + quantity(line.cantidad),
        );
      }
      const target = find(state, 'productos', recipe.productoId);
      for (const [id, amount] of required) {
        if (quantity(find(state, 'productos', id).stock) < amount) {
          throw new Error('Insumos insuficientes. No se consumió inventario.');
        }
      }
      const before = [
        target,
        ...[...required.keys()].map((id) => find(state, 'productos', id)),
      ].map((p) => ({ id: p.id, stock: p.stock, costoUnitario: p.costoUnitario }));
      const batch = record(state, {
        formulaId: recipe.id,
        formulaNombre: recipe.nombre,
        productoId: target.id,
        productoNombre: target.nombre,
        ordenProduccionId: data.ordenProduccionId || null,
        cantidadProducida: costs.cantidad,
        costoTotal: costs.costoTotal,
        costoUnitario: costs.costoUnitario,
        fecha: date(data.fecha),
        estado: 'COMPLETADA',
        notas: text(data.notas),
        formulaSnapshot: clone(recipe),
        costSnapshot: costs,
        inventorySnapshot: before,
        productionCostVersion: 1,
      });
      state.producciones.unshift(batch);
      for (const [id, amount] of required) {
        stock(
          state,
          find(state, 'productos', id),
          -amount,
          'SALIDA',
          `Consumo ${recipe.nombre}`,
          batch.id,
          batch.fecha,
        );
      }
      const old = quantity(target.stock),
        q = quantity(data.cantidad, true);
      target.costoUnitario = number(
        M.round(
          old * units(target.costoUnitario, 4) + M.units(costs.costoTotal) * 1000000n,
          old + q,
        ),
        4,
      );
      stock(state, target, q, 'PRODUCCION', recipe.nombre, batch.id, batch.fecha);
      batch.inventoryAfterSnapshot = before.map((item) => {
        const p = find(state, 'productos', item.id);
        return { id: p.id, stock: p.stock, costoUnitario: p.costoUnitario };
      });
      for (const line of costs.manoObra) {
        makeObligation(state, batch, line, 'Mano de obra de producción');
      }
      for (const line of costs.costosAdicionales) {
        makeObligation(state, batch, line, 'Costo adicional de producción');
      }
      recalcBalances(state);
      return result('producciones', batch);
    }
    function saveOrder(state, data) {
      const old = data.id ? find(state, 'ordenesProduccion', data.id) : null;
      if (old) {
        revision(old, data);
        if (['FINALIZADA', 'CANCELADA'].includes(old.estado)) {
          throw new Error('La orden histórica no puede editarse.');
        }
      }
      if (!['BORRADOR', 'PENDIENTE', 'EN_PRODUCCION'].includes(data.estado || 'BORRADOR')) {
        throw new Error('Estado de orden no editable.');
      }
      const recipe = find(state, 'formulas', data.formulaId);
      const estimate = D.estimate(state, recipe, data.cantidad, data);
      const values = {
        nombre: text(data.nombre || recipe.nombre, true),
        formulaId: recipe.id,
        cantidad: estimate.cantidad,
        fecha: date(data.fecha),
        estado: data.estado || 'BORRADOR',
        materiales: data.materiales ? clone(data.materiales) : null,
        manoObra: D.normalizeLabor(data.manoObra ?? recipe.manoObra),
        costosAdicionales: D.normalizeExtras(data.costosAdicionales ?? recipe.costosAdicionales),
        notas: text(data.notas),
        costoEstimado: estimate.costoTotal,
        estimacionSnapshot: estimate,
      };
      if (old) {
        Object.assign(old, values, {
          costoEstimado: old.costoEstimado,
          estimacionSnapshot: old.estimacionSnapshot,
          revision: (old.revision || 0) + 1,
        });
      }
      const order = old || record(state, values);
      if (!old) state.ordenesProduccion.unshift(order);
      return result('ordenesProduccion', order);
    }
    function finalizeOrder(state, data) {
      const order = find(state, 'ordenesProduccion', data.id);
      if (order.estado === 'FINALIZADA') {
        return result('ordenesProduccion', order, 'La orden ya estaba fabricada; no se duplicó.');
      }
      revision(order, data);
      if (order.estado === 'CANCELADA') throw new Error('La orden está cancelada.');
      const produced = produce(state, {
        ...order,
        materiales: order.materiales || undefined,
        ordenProduccionId: order.id,
      });
      order.estado = 'FINALIZADA';
      order.produccionId = produced.record.id;
      order.revision = (order.revision || 0) + 1;
      return result(
        'ordenesProduccion',
        order,
        'Fabricación, inventario y obligaciones confirmados.',
      );
    }
    function cancelProduction(state, data) {
      const batch = find(state, 'producciones', data.id);
      if (batch.estado === 'ANULADA') return result('producciones', batch);
      if (date(data.fecha) < batch.fecha) {
        throw new Error('La anulación no puede ser anterior al documento.');
      }
      if (batch.productionCostVersion !== 1) {
        throw new Error('El lote histórico requiere conciliación antes de revertirse.');
      }
      revision(batch, data);
      for (const item of batch.inventorySnapshot) {
        const last = state.movimientosInventario.filter((m) => m.productoId === item.id).at(-1);
        const current = find(state, 'productos', item.id, true),
          after = batch.inventoryAfterSnapshot?.find((p) => p.id === item.id);
        if (
          last?.referenciaId !== batch.id ||
          !after ||
          quantity(current.stock) !== quantity(after.stock) ||
          units(current.costoUnitario, 4) !== units(after.costoUnitario, 4)
        ) {
          throw new Error('Hay movimientos posteriores; no se revierte el lote automáticamente.');
        }
      }
      for (const item of batch.inventorySnapshot) {
        const product = find(state, 'productos', item.id, true);
        stock(
          state,
          product,
          quantity(item.stock) - quantity(product.stock),
          'REVERSIÓN',
          'Reversión de fabricación',
          batch.id,
          date(data.fecha),
        );
        product.costoUnitario = item.costoUnitario;
      }
      for (const line of [
        ...batch.costSnapshot.manoObra,
        ...batch.costSnapshot.costosAdicionales,
      ]) {
        if (line.obligacionId) {
          cancel(
            state,
            {
              collection: 'gastosNegocio',
              id: line.obligacionId,
              motivo: text(data.motivo, true),
              fecha: date(data.fecha),
            },
            true,
          );
        }
      }
      batch.estado = 'ANULADA';
      batch.revision = (batch.revision || 0) + 1;
      batch.anulacion = { motivo: text(data.motivo, true), fecha: date(data.fecha) };
      const order = state.ordenesProduccion.find((o) => o.id === batch.ordenProduccionId);
      if (order) {
        order.estado = 'CANCELADA';
        order.revision = (order.revision || 0) + 1;
      }
      return result('producciones', batch, 'Lote revertido con historial conservado.');
    }
    return {
      produce,
      saveProductionOrder: saveOrder,
      finalizeProductionOrder: finalizeOrder,
      cancelProduction,
      cancelProductionOrder(state, data) {
        const order = find(state, 'ordenesProduccion', data.id);
        if (order.estado === 'FINALIZADA') {
          revision(order, data);
          return cancelProduction(state, { ...data, id: order.produccionId, revision: undefined });
        }
        revision(order, data);
        order.estado = 'CANCELADA';
        order.notas = text(data.motivo || order.notas);
        return result('ordenesProduccion', order);
      },
      duplicateFormula(state, data) {
        const original = find(state, 'formulas', data.id);
        const copy = record(state, {
          ...clone(original),
          id: window.BusinessUtils.uuid(),
          nombre: `${original.nombre} (copia)`,
          estado: 'ACTIVO',
          revision: 1,
        });
        delete copy.archivadoEn;
        delete copy.estadoAnterior;
        state.formulas.push(copy);
        return result('formulas', copy);
      },
      /** Ajusta solo la política de precio; conserva la referencia de costo y el precio vigente. */
      saveRecipePricing(state, data) {
        const recipe = find(state, 'formulas', data.id);
        revision(recipe, data);
        const precio = clone(data.precio);
        D.estimate(state, { ...recipe, precio }, recipe.cantidadBase);
        recipe.precio = precio;
        recipe.revision = (recipe.revision || 0) + 1;
        return result(
          'formulas',
          recipe,
          'Configuración guardada. El precio de venta sigue vigente hasta confirmar la sugerencia.',
        );
      },
      applyRecipePrice(state, data) {
        const recipe = find(state, 'formulas', data.id),
          product = find(state, 'productos', recipe.productoId);
        revision(recipe, data);
        const estimate = D.estimate(state, recipe, recipe.cantidadBase);
        if (
          data.precioConfirmado !== undefined &&
          (units(data.precioConfirmado) !== units(estimate.precioSugerido) ||
            units(data.costoConfirmado, 4) !== units(estimate.costoUnitario, 4))
        ) {
          throw new Error(
            'El costo cambió. Abre otra vez la confirmación para revisar el nuevo precio.',
          );
        }
        product.historialPrecios ||= [];
        product.historialPrecios.push({
          fecha: date(data.fecha),
          anterior: product.precioVenta,
          nuevo: estimate.precioSugerido,
          formulaId: recipe.id,
        });
        product.precioVenta = estimate.precioSugerido;
        product.revision = (product.revision || 0) + 1;
        return result('productos', product, 'Precio actualizado con confirmación.');
      },
    };
  }
  window.BusinessProductionCommands = { create };
})();
