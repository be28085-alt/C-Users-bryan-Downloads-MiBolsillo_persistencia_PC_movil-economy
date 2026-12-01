/**
 * ============================================================================
 * DEBTS DOMAIN (FINANZAS PERSONALES)
 * Responsabilidad: Control de deudas, créditos, abonos y amortización.
 * ============================================================================
 */
(function () {
  'use strict';

  const debtsDomain = {
    /** Normaliza una entidad histórica sin mutar el registro recibido ni persistir datos. */
    normalizar(deuda = {}, index = 0) {
      if (!deuda || typeof deuda !== 'object') {
        return {
          id: `deuda-${Date.now()}-${index}`,
          nombre: 'Deuda',
          valorInicial: 0,
          saldoPendiente: 0,
          cuotaMensual: 0,
          proximoPago: '',
          concepto: 'Deuda',
        };
      }

      const valorInicial = Number(deuda.valorInicial ?? deuda.montoInicial ?? 0) || 0;
      const saldoPendiente = Number(deuda.saldoPendiente ?? deuda.saldo ?? 0) || 0;
      const cuotaMensual = Number(deuda.cuotaMensual ?? 0) || 0;

      return {
        ...deuda,
        id: deuda.id || `deuda-${Date.now()}-${index}`,
        nombre: (deuda.nombre || deuda.concepto || deuda.acreedor || 'Deuda').trim() || 'Deuda',
        valorInicial: Math.max(valorInicial, 0),
        saldoPendiente: Math.max(saldoPendiente, 0),
        cuotaMensual: Math.max(cuotaMensual, 0),
        montoInicial: Math.max(valorInicial, 0),
        proximoPago: deuda.proximoPago || deuda.fechaVencimiento || '',
        concepto: deuda.concepto || deuda.nombre || 'Deuda',
        acreedor: deuda.acreedor || deuda.nombre || 'Entidad',
      };
    },
    /**
     * Clasifica sin alterar el historial ni los registros originales.
     * @param {Array<object>} deudas Registros personales confirmados.
     * @returns {{archivadas: Array, visibles: Array, activas: Array, pagadas: Array}}
     */
    clasificar(deudas = []) {
      const todas = Array.isArray(deudas) ? deudas : [];
      const esArchivada = (deuda) => deuda.archivada || deuda.estado === 'ARCHIVADA';
      const archivadas = todas.filter(esArchivada);
      const visibles = todas.filter((deuda) => !esArchivada(deuda));
      return {
        archivadas,
        visibles,
        activas: visibles.filter((d) => Number(d.saldoPendiente) > 0),
        pagadas: visibles.filter((d) => Number(d.saldoPendiente) <= 0),
      };
    },
    /**
     * Calcula los saldos consolidados de deudas personales.
     * @param {Array} deudas - Lista de deudas.
     * @returns {{totalDeuda: number, cuotaMensualTotal: number, deudasEnriquecidas: Array}}
     */
    calcularResumenDeudas(deudas = []) {
      if (!Array.isArray(deudas)) {
        return { totalDeuda: 0, cuotaMensualTotal: 0, deudasEnriquecidas: [] };
      }

      const grupos = this.clasificar(deudas);
      const deudasEnriquecidas = grupos.visibles.map((d) => {
        const saldo = Number(d.saldoPendiente) || 0;
        const inicial = Number(d.montoInicial) || saldo;
        const pagado = Math.max(window.FinanzasDecimal.sum([inicial, -saldo]), 0);
        const porcentajePagado = inicial > 0 ? (pagado / inicial) * 100 : 0;

        return {
          ...d,
          saldo,
          pagado,
          porcentajePagado: Math.min(porcentajePagado, 100),
          saldada: saldo <= 0,
        };
      });

      return {
        ...grupos,
        totalDeuda: window.FinanzasDecimal.sum(deudasEnriquecidas.map((deuda) => deuda.saldo)),
        cuotaMensualTotal: window.FinanzasDecimal.sum(
          deudasEnriquecidas
            .filter((deuda) => deuda.saldo > 0)
            .map((deuda) => Number(deuda.cuotaMensual) || 0),
        ),
        deudasEnriquecidas,
      };
    },

    /**
     * Registra un abono o pago a una deuda específica.
     * @param {Object} deuda - Deuda a abonar.
     * @param {number} monto - Monto del pago.
     * @param {string} metodo - Método de pago utilizado.
     * @returns {{deudaActualizada: Object, abono: Object}}
     */
    registrarPago(deuda, monto, metodo = 'Transferencia') {
      const valor = Number(monto);
      const saldoActual = Number(deuda.saldoPendiente) || 0;
      if (!Number.isFinite(valor) || valor <= 0 || valor > saldoActual) {
        throw new Error('El abono debe ser positivo y no superar el saldo pendiente.');
      }
      const nuevoSaldo = window.FinanzasDecimal.sum([saldoActual, -valor]);

      const abono = {
        id:
          window.crypto?.randomUUID?.() ||
          `ab-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
        deudaId: deuda.id,
        monto: valor,
        fecha: window.obtenerFechaHoyISO
          ? window.obtenerFechaHoyISO()
          : new Date().toISOString().split('T')[0],
        metodo: (metodo || 'Transferencia').trim(),
      };

      return {
        deudaActualizada: {
          ...deuda,
          saldoPendiente: nuevoSaldo,
          estado: nuevoSaldo === 0 ? 'PAGADA' : deuda.estado,
        },
        abono,
      };
    },
  };

  window.PersonalDebtsDomain = debtsDomain;
})();
