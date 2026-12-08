# Pruebas adversarias de negocios — 7 de diciembre de 2026

**Estado posterior:** los defectos de cronología y el recorrido móvil de la suite están corregidos; se añadió recuperación explícita para HTTP 429. La repetición pasó las 92 comprobaciones. Ver [correcciones y evidencia](CORRECCIONES_AUDITORIA_2026-12-07.md). El resultado y los hallazgos siguientes conservan la evidencia de la auditoría anterior a los cambios.

## Resultado

Se ejecutaron 92 comprobaciones nuevas: 54 de dominio con los módulos cargados por las entradas PC/móvil, 36 de integración con servidor SQLite real aislado y 2 reproducciones mediante los formularios de facturación. Pasaron 84; fallaron 8 expectativas de rechazo correspondientes a **dos problemas de cronología**, repetidos en ambos controladores y, para facturación, también mediante clics en la interfaz. No son ocho defectos distintos.

Negocios simulados: ferretería con cantidades fraccionarias, distribuidora con varias cajas/sucursales, panadería con componentes repetidos y confección industrial. Se utilizaron cuentas ficticias, fixtures en memoria y archivos nuevos bajo `tmp/`. No se modificaron datos reales ni implementación de la aplicación. No se probaron Android físico, hosting, SMTP ni documentos fiscales reales.

La suite base actual también pasó: `npm test`, 263/263 más `test_shared.js` y `test_dates.js`. La suite empresarial de navegador completa **no pasó**; su bloqueo se detalla abajo. Las suites existentes de concurrencia personal, producción y seguridad sí pasaron en ambas interfaces.

## Hallazgos priorizados

### 1. P2 — Se puede cobrar una factura anterior a su fecha de emisión

Reproducción confirmada mediante formularios reales en PC y móvil:

1. Abrir Confirmar venta con producto y cliente válidos; precio 30 COP, cantidad 1, impuesto 0 del ensayo.
2. Seleccionar crédito y emitir con fecha **2027-01-15**; vencimiento 2027-02-15.
3. Confirmar la factura simulada.
4. Registrar un cobro de 10 COP el **2026-12-07**.

Resultado: el cobro se acepta y queda persistido con fecha 2026-12-07; el saldo de la venta baja a 20 COP. La factura conserva fecha 2027-01-15. Se verificó directamente en SQLite, después de cerrar el servidor del ensayo. En ventas administrativas ordinarias, `payment()` sí rechaza fechas anteriores al documento: el comportamiento es inconsistente entre recorridos.

Punto de entrada: `src/invoicing/service.js:622`, método `pay()`, que asigna `today()` al pago sin contrastarlo con la fecha del documento. La pantalla de cobro no permite escoger otra fecha. Esto afecta la coherencia de períodos y trazabilidad; no se observó duplicación de cobros ni pérdida de saldo.

Corrección propuesta: definir una política común para emisión futura y anticipos. Si el recorrido no modela anticipos, rechazar el cobro anterior a la emisión conservando formulario e intención. Si se admiten anticipos, representarlos explícitamente y conciliarlos después, sin disfrazarlos como un cobro ordinario. Añadir regresión en dominio, servidor y formularios PC/móvil. No reescribir registros históricos sin una actuación separada.

### 2. P2 — Anulaciones con fecha anterior al documento

Se creó una venta del **2026-12-07** y se invocó su anulación con fecha **2026-01-01**. También se repitió con una compra del 2026-12-07. Ambas operaciones se aceptaron en PC y móvil; SQLite conservó `estado=ANULADA` y `anulacion.fecha=2026-01-01`. La reversión de inventario utiliza esa fecha.

Reproducción por el comando público empresarial, no introduciendo una fecha en el modal ordinario: `execute('cancel', { collection: 'ventas' o 'compras', id, motivo, fecha: '2026-01-01' })`.

Punto de entrada: `src/domains/business/businessCommands.js:589`, función `cancel()`. Comprueba que la fecha exista en el calendario, pero no que sea igual o posterior al documento. El modal ordinario no ofrece ese campo; el problema está en la regla compartida y su defensa ante entradas programáticas. No se debe describir como un fallo al escribir una fecha en ese modal.

Corrección propuesta: validar la relación de fechas antes de modificar inventario, pagos o estado. Repetir la defensa en el contrato de servidor que corresponda y probar rechazo atómico. Mantener explícitas las excepciones históricas si alguna regla del negocio las requiere.

### 3. P2 — Suite empresarial móvil desactualizada y CI bloqueable

`node tests/business-workspace.browser.cjs` pasó los siete anchos de escritorio (320, 375, 390, 768, 1024, 1366 y 1920 px), incluido el recorrido completo de operaciones a 1366 px. Después se detuvo buscando `#mobileBusinessNav [data-business-tab="gestion"]`.

Ese acceso fue trasladado a Más. El selector antiguo permanece en `tests/business-workspace.browser.cjs:70`. Esto es un defecto de la automatización, no prueba de que Gestión haya desaparecido de la app. El bloqueo impide que esa ejecución complete la matriz móvil. `.github/workflows/verify.yml` invoca `npm run test:browser`, que incluye esta suite: que pasen las 263 pruebas base no garantiza que el flujo completo de CI pase.

Corrección propuesta: recorrer el menú central Más y la opción de Gestión vigente, sin quitar las aserciones de CRUD, pagos, recarga y fallos. Ejecutar después toda la matriz móvil que quedó sin alcanzar.

### 4. Observación operativa — La ráfaga alcanza el límite de solicitudes

Una ejecución acumulada sobre un mismo servidor produjo 5 rechazos HTTP 429, registrados en `tmp/negocios-adversarios-browser-qx2dx8/security-audit/events.jsonl`. Los últimos dos casos no pudieron completarse por esa cuota; no se clasifican como errores financieros. Al aislar cada interfaz en su propio servidor con las mismas políticas, los 30 casos financieros/defensivos esperados pasaron.

La política predeterminada limita la API a 600 solicitudes/minuto por cliente antes de los límites adicionales por cuenta. Es una defensa que funcionó, no un motivo para deshabilitarla. Debe medirse el comportamiento de varias cajas detrás de la misma IP y verificar la espera/reintento respetando `Retry-After`. El error de JSON del primer arnés al recibir 429 era del ensayo, no de la aplicación, y se excluyó del conteo financiero final.

### 5. Observación de escala — El cálculo masivo merece presupuesto de rendimiento

`scripts/performance/measure.cjs` calculó indicadores derivados con tres repeticiones por tamaño. En esta máquina: 10.000 compras, 68,5–112,9 ms; 50.000, 392,1–534,4 ms; 100.000, 729,7–884,9 ms. Las huellas de resultados coincidieron entre repeticiones.

Es un microbenchmark en memoria de indicadores, con modelos sintéticos de compras/pendientes/proveedores; **no** mide formularios, renderizado DOM, escrituras SQL o tiempos reales en celular. No demuestra que se puedan persistir esos volúmenes dentro de los límites del sobre financiero. Señala un área para pruebas posteriores de volumen y paginación, sin justificar aún un cambio de arquitectura.

## Defensas que resistieron

- Dos cajas intentando vender 4 unidades cada una de un stock de 5: una venta confirmada, la otra rechazada; stock final 1.
- Compras simultáneas: ambas confirmadas sin sobrescribir existencias.
- Cobro simultáneo con la misma clave: un solo pago; clave repetida con distinto importe: un rechazo.
- Respuesta de compra o cobro perdida **después del COMMIT**: el reintento con la misma intención recuperó lo guardado, sin duplicarlo.
- Sobrepagos, importes no finitos/no representables, fechas imposibles, descuentos/impuestos inválidos y cantidades con precisión no admitida: rechazados.
- Componentes repetidos que juntos exceden materia prima: fabricación rechazada sin consumo parcial.
- Orden finalizada dos veces con claves distintas: una sola producción.
- Anular una producción después de vender parte del lote, o una compra ya consumida: rechazado sin cambios parciales.
- Editor de producto o factura desactualizado: no sobrescribe la edición de la otra pestaña.
- Cambio de sucursal con formulario abierto y referencias de productos/pagos de otra sucursal: bloqueados.
- Inyección de claves de prototipo y duplicados de SKU por espacios/capitalización: rechazados.
- Costos históricos de ventas conservados después de cambiar el catálogo.
- 120 operaciones fraccionarias pseudoaleatorias por entrada, 240 en total, comparadas con un oráculo BigInt independiente: existencias, promedio ponderado, costo vendido y recarga coincidieron. El oráculo aplica primero el redondeo a centavos de la base de cada compra y luego el promedio a cuatro decimales, conforme al contrato actual. La comparación inicial sin ese redondeo fue descartada por no representar la regla implementada.

Las suites adicionales de seguridad comprobaron XSS almacenado, CSP, cookies y persistencia con datos sintéticos en PC y móvil. Esto no constituye una auditoría exhaustiva de seguridad ni una certificación.

## Evidencias y reproducción

| Grupo | Resultado final | Evidencia |
|---|---|---|
| Base general | 263/263, compartidas y fechas OK | `tmp/pruebas-adversarias-base.log` |
| Dominio adversario | 54 PASS, 0 FAIL | `tmp/negocios-adversarios-domain-juAyxZ/resultados.json` |
| Integración adversaria SQLite | 30 PASS, 6 FAIL por cronología | `tmp/negocios-adversarios-browser-fHwz7T/resultados.json` |
| Confirmación directa en disco | 6 registros cronológicos inconsistentes | `tmp/negocios-adversarios-browser-fHwz7T/hallazgos-confirmados.json` |
| Reproducción de cobro por interfaz | 2 FAIL esperados, PC/móvil | `tmp/negocios-adversarios-browser-VvhzkM/resultados.json` y `*-factura-futura-cobro.png` |
| Suite empresarial completa | Escritorio pasó; móvil se bloqueó | `tmp/adversario-business-workspace.log` |
| Concurrencia personal existente | PC/móvil PASS | `tmp/cross-tab-persistence-zLPPiC/` |
| Producción existente | PC/móvil PASS | `tmp/production-browser-9PW3ro/` |
| Seguridad existente | PC/móvil PASS | `tmp/security-browser-w6tvIN/` |
| Microbenchmark | Resultados estables, tres repeticiones | `tmp/adversario-metricas-volumen.json` |

Comandos de reproducción del ensayo nuevo:

```text
node tmp/negocios-adversarios-domain.cjs
node tmp/negocios-adversarios-browser.cjs
node tmp/negocios-adversarios-browser.cjs --ui-only
node tmp/verificar-hallazgos-adversarios.cjs
```

Los dos comandos de navegador registran los fallos encontrados; no deben interpretarse como una aceptación satisfactoria. Los ensayos preliminares con datos incompletos o expectativas mal preparadas se conservaron en otras carpetas temporales y no se cuentan como defectos del producto.

## Orden de corrección propuesto

1. Unificar la política de fechas para cobros y anulaciones; asegurar rechazo antes de cualquier publicación y comprobar persistencia tras recarga.
2. Añadir estos casos como regresiones permanentes en ambas entradas, manteniendo las reglas decimales e idempotencia.
3. Actualizar el recorrido móvil de Gestión y completar la suite empresarial/CI.
4. Ensayar carga multi-caja con cuotas vigentes y mensajes de recuperación; después ampliar mediciones de volumen real.

La auditoría deja los fallos reproducibles para revisión. No modifica reglas, históricos, políticas de seguridad, bases reales ni el APK.
