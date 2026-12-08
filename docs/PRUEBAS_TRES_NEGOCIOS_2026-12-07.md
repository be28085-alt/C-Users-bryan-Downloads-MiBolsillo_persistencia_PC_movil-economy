# Simulación de tres negocios — 7 de diciembre de 2026

Se aprobaron seis recorridos: empresa de piscinas, tienda y taller de costura, cada uno en PC (1366 px) y móvil (390 px). Se usaron formularios reales, seis cuentas ficticias y una base SQLite nueva bajo `tmp/`. No se modificaron datos reales ni código de la aplicación. Este ensayo usa el servidor SQLite local de pruebas; no equivale a probar un teléfono físico, la APK o un despliegue por Internet.

## Resultados comprobados

Importes en COP. Los escenarios usan IVA 0 únicamente para aislar la aritmética de la simulación; no determinan el tratamiento tributario real de los artículos.

| Negocio | Compra | Venta | Utilidad después de costos y gastos | Flujo neto de caja | Existencias finales |
|---|---:|---:|---:|---:|---|
| Piscinas Azul | 20 kg de cloro × $10.000 = $200.000 | 5 kg × $18.000 = $90.000 | $25.000 | −$125.000 | 15 kg, costo $150.000 |
| Tienda La Esquina | 30 paquetes × $2.500 = $75.000 | 12 paquetes × $4.000 = $48.000 | $12.000 | −$33.000 | 18 paquetes, costo $45.000 |
| Taller Puntada | 30 m de tela × $10.000 = $300.000 | 3 delantales × $50.000 = $150.000 | $50.000 | −$180.000 | 20 m de tela y 1 delantal; costo conjunto $230.000 |

PC y móvil devolvieron exactamente los mismos resultados. Al finalizar, cuentas por cobrar y cuentas por pagar quedaron en cero en los tres escenarios.

### Piscinas

Compra con pago inicial de $100.000 y pago posterior de $100.000 al proveedor. Venta con cobros de $40.000 y $50.000. Gasto de transporte de $15.000. Costo de lo vendido: $50.000; utilidad: $90.000 − $50.000 − $15.000 = $25.000.

El recorrido cubre comercialización de insumos. No certifica órdenes de mantenimiento, construcción de piscinas, visitas periódicas ni seguimiento de calidad del agua.

### Tienda

Compra pagada por $75.000. Venta con cobros de $20.000 y $28.000. Gasto de transporte de mercancía de $6.000. Costo de lo vendido: $30.000; utilidad: $48.000 − $30.000 − $6.000 = $12.000.

No se probaron lector de códigos, impresora, apertura/cierre de turnos ni integración bancaria.

### Costura

Compra de tela con pago inicial de $150.000 y pago posterior de $150.000. Receta de delantal: 2,5 m de tela ($25.000) más confección de $5.000 por prenda. Orden y fabricación de 4 delantales: consumo de 10 m, mano de obra pagada de $20.000 y costo total de $120.000; costo unitario $30.000.

Venta de 3 delantales con cobros de $60.000 y $90.000; energía del taller $10.000. Utilidad: $150.000 − $90.000 de costo vendido − $10.000 = $50.000. El gasto automático de mano de obra quedó vinculado a producción y no se duplicó al registrar energía o calcular la utilidad. Caja: $150.000 − $300.000 − $20.000 − $10.000 = −$180.000.

Este recorrido cubre fabricación por receta; no certifica toma de medidas, tallas, pruebas de ajuste ni agenda de entregas de confección personalizada.

## Guardado y controles

- Compras, pagos al proveedor, ventas, dos cobros por venta y gastos confirmados en SQLite.
- Fallo HTTP 503 simulado al guardar el gasto en cada uno de los seis recorridos: la base permaneció intacta, el formulario conservó la descripción y el reintento creó un solo gasto manual.
- Ventas superiores al stock rechazadas sin escrituras parciales.
- Recarga y apertura de la otra interfaz con la misma cuenta: mismos importes y existencias.
- Cero movimientos en Finanzas Personales en las seis cuentas.
- Lectura directa de SQLite después de detener el servidor de pruebas: integridad `quick_check=ok`, seis cuentas, seis compras, seis ventas, seis gastos manuales, dos gastos de confección vinculados a producción y dos fabricaciones. Cada venta y compra quedó saldada.
- Se observó rechazo interno de una factura de prueba con cliente sin correo ni dirección. Al completar los datos ficticios, la validación y los cobros funcionaron. Los comprobantes emitidos son simulados, sin validez fiscal.

Los flujos de caja negativos son coherentes con las compras de inventario: quedó mercancía sin vender. No son diferencias entre PC/móvil ni pérdidas calculadas por error. No se registró un aporte inicial de capital en estos escenarios.

## Evidencia reproducible

- Ejecución: `node tmp/simular-tres-negocios.cjs`.
- Comprobación directa del archivo: `node tmp/verificar-simulacion-sqlite.cjs`.
- Evidencia final: `tmp/simulacion-negocios-vl55W4/resultados.json` y `verificacion-disco.json`.
- Capturas por negocio e interfaz: archivos `*-cobro-parcial.png`, `*-informe.png` y `costura-*-receta.png` de esa misma carpeta.
- Base aislada: `tmp/simulacion-negocios-vl55W4/cuentas.sqlite`. Los ensayos preliminares permanecen en otras carpetas temporales; los resultados anteriores corresponden a la ejecución final indicada.

No se detectaron diferencias contables en los seis recorridos finales. Esto no certifica todos los módulos, seguridad, rendimiento, tributación o escenarios no incluidos. No se ejecutó nuevamente la suite general porque no hubo cambios de implementación; la evidencia de este informe corresponde al ensayo específico ejecutado hoy.
