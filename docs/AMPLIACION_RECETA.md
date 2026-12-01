# Receta: fabricación, costos y rentabilidad

Implementación del 1 de diciembre de 2026. La pestaña **Gestión → Producción** pasa a llamarse **Receta**. Se mantiene el diseño, las tecnologías, las claves públicas y la separación entre Finanzas Personales y Mi Negocio. El proceso actual de compras se conserva. Posteriormente se añadió Papelera como última opción independiente del menú de Mi Negocio; Receta mantiene su ubicación y funciones.

## Funcionalidades

- Receta reúne el catálogo de recetas, costos/precios y órdenes/historial. Productos / utilidad consulta las mismas recetas, sin duplicarlas.
- Crear, consultar, editar, duplicar y archivar recetas. Producto terminado existente o creado desde el formulario, conservando lo escrito en la receta.
- Referencia, categoría, descripción, cantidad base, unidad del producto y tiempo estimado.
- Materiales del inventario, cantidades, disponibilidad, costo y desperdicio opcional, sin conversiones implícitas de unidad.
- Mano de obra con empleado opcional, trabajador ocasional o actividad sin asignar: unidad, producto, hora, día, lote, actividad y modalidad personalizada. Cantidad, tarifa, fecha, notas y alcance por unidad o por lote.
- Adicionales por unidad o lote: energía, agua, transporte, empaque u otro concepto. Trabajo y adicionales admiten pago pendiente, completo o parcial al fabricar.
- Estimación automática de materiales, trabajo, adicionales, total y costo unitario. Precio por ganancia sobre costo, margen sobre venta o entrada manual; advertencia bajo costo.
- Costos actuales frente a la referencia al guardar la receta, variación monetaria, margen anterior/actual y precio sugerido. El precio definitivo cambia solo después de confirmar los importes revisados.
- Órdenes Borrador, Pendiente, En producción, Finalizada y Cancelada. Consumos reales, trabajo y adicionales editables antes de finalizar; comparación con la estimación inicial.
- Fabricación atómica, ingresos de producto terminado, costo promedio ponderado, copia histórica del lote y obligaciones/pagos integrados con Empleados y Caja.
- Filtros de producto, receta, trabajador, fechas y negocio activo; consumos por material, costos por lote, pagos pendientes, rentabilidad por producto y exportación CSV.
- Informes enlaza las órdenes y muestra pagos/pendientes de fabricación por empleado sin sumarlos de nuevo como gastos operativos.

## Modelo y persistencia

Se conserva el agregado JSON por cuenta en `user_states.raw` de SQLite y, en el servidor local sin cuentas, `app_state.raw`. No se añaden tablas SQL ni un segundo almacén financiero.

| Entidad | Extensión compatible |
|---|---|
| `formulas` | Versión de costos 1, información general, mano de obra, adicionales, política de precio y referencia de costo al guardar. |
| `ordenesProduccion` | Nueva colección JSON opcional; receta, cantidad, fecha, estado, consumos, trabajo, adicionales, estimación inicial y lote vinculado. Vacía cuando no existía. |
| `producciones` | Cantidad/costos, `formulaSnapshot`, `costSnapshot` e inventario antes/después; no se reconstruyen lotes anteriores. |
| `gastosNegocio` | Obligaciones con `esCostoProduccion`, `produccionId`, empleado/trabajador opcional y saldo. Costos capitalizados, separados del gasto operativo. |
| `pagosGasto` | Abonos canónicos a esas obligaciones, también cuando se inician desde Empleados. No se duplican en `pagosEmpleado`. |
| `productos` | Costo promedio confirmado, precio definitivo e historial de precios aceptados. |

No hay migración SQL ni reparación histórica que aplicar. El agregado admite la colección opcional sin transformar operaciones reales anteriores. Las escrituras pasan por la unidad de trabajo y la confirmación del servidor; no existe fallback de SQLite a almacenamiento de navegador ante un fallo.

El propietario se obtiene de la sesión. El servidor valida referencias del mismo negocio, estados, fechas, cantidades, desglose y obligaciones. Los costos y componentes históricos de lotes nuevos son inmutables; tampoco se puede quitar su versión para evitar esa comprobación. La validación nueva se ejecuta fuera de la tolerancia a errores históricos del esquema anterior.

La actualización posterior de Papelera conserva siempre los catálogos al archivar y permite restaurarlos. La eliminación física exige confirmación y ausencia de existencias/referencias, incluidas órdenes y copias históricas. Receta no duplica esa sección: la papelera tiene su propia entrada al final del menú.

## Cálculo y confirmación

Cantidades y costos unitarios usan cuatro decimales; porcentajes e importes de lote, dos. La aritmética intermedia usa enteros escalados BigInt, HALF_UP por componente y comprobación de conversión reversible al formato JSON. No se persiste BigInt.

1. Material estimado = cantidad del componente × cantidad fabricada / cantidad base × (1 + desperdicio/100).
2. El consumo real se introduce para **todo el lote**, sin volver a escalar ni añadir desperdicio implícito. La unidad debe coincidir con inventario.
3. Trabajo/adicional por unidad = cantidad de trabajo por unidad × unidades fabricadas × tarifa. Por lote = cantidad del lote × tarifa, una sola vez. La modalidad LOTE fuerza ese alcance.
4. Costo total = materiales + mano de obra + adicionales. Unitario = total / cantidad fabricada.
5. Ganancia sobre costo: precio = costo unitario × (1 + porcentaje/100).
6. Margen sobre venta: precio = costo unitario / (1 − porcentaje/100); el margen debe ser menor de 100.
7. El producto terminado usa el promedio ponderado del inventario anterior y del nuevo lote. La venta conserva ese costo histórico y calcula ingresos después de descuentos y antes de impuestos.

Al confirmar, se acumulan primero los requerimientos de cada material y se comprueba todo el inventario. Lote, movimientos, producto terminado, orden, obligaciones, abonos y bitácora se guardan juntos. Un fallo conserva el formulario y no publica un candidato parcial. Los reintentos mantienen la intención; finalizar otra vez una orden ya fabricada no duplica inventario ni costos.

El pago parcial inicial es un importe total por línea del lote, no un pago por cada unidad. Los abonos aparecen una vez en caja. El costo se capitaliza en inventario y se reconoce en el costo vendido, sin restarlo otra vez como gasto operativo. Para pagar esa fabricación desde Empleados se selecciona su obligación; un pago empresarial independiente representa otra obligación.

La confirmación de precio muestra costo, precio actual y sugerido y compara los importes con el costo vigente. Si cambió mientras el formulario estaba abierto, se pide volver a revisarlo. No se alteran ventas ni lotes anteriores.

La reversión de un lote nuevo exige que sea el último movimiento de cada producto afectado y que stock/costo coincidan con la instantánea posterior. Se conservan documentos y movimientos de reversión. Si hubo consumo, compra, ajuste o cambio de costo posterior, se bloquea. Los lotes anteriores a esta ampliación no se revierten automáticamente.

## Archivos

Nuevos: `src/domains/business/productionCostDomain.js`, `productionCommands.js`, `src/ui/views/business/businessProductionView.js`, `tests/production-expansion.test.cjs`, `tests/production-expansion.browser.cjs` y este informe.

Integración actualizada:

- `desktop.html`, `mobile.html`: módulos comunes en el mismo orden, antes de sus consumidores.
- `src/domains/business/businessCommands.js`, `businessSchema.js`, `readModel.js`, `reportOperationsDomain.js`, `reportsDomain.js`, `workspaceMetrics.js`.
- `src/ui/views/business/businessWorkspace.js`, `businessWorkspaceScreens.js`, `businessReportOperationsView.js`.
- `scripts/financial-validation.cjs`, `state-authorization.cjs`, `auth-store.cjs`.
- `tests/business-workspace.browser.cjs`: selectores del formulario ampliado y consulta explícita del histórico del fixture para no depender del mes real.
- `package.json`: `npm run test:production:browser`.
- Manual, arquitectura, modelo de datos y mapa del proyecto.

Los cambios sin commit de fases anteriores se conservan; este listado no atribuye a Receta todo el diff acumulado del repositorio.

## Verificación

La referencia previa de esta ejecución fue **196/196 pruebas**, más compartidas y fechas correctas. Los casos añadidos incluyen piscina y camisa ficticias, una/veinte unidades, modalidades de trabajo, desperdicio, pagos parciales/completos, precios y márgenes, actualización de costos sin alterar historia, stock insuficiente, fallo/reintento, reversión, permisos y separación de negocios. No se precargan ejemplos en cuentas reales.

| Verificación final | Resultado |
|---|---|
| `npm test` | **206/206**, más `test_shared.js` y `test_dates.js` correctos. |
| `npm run test:browser` | Seis suites existentes y **38 escenarios** correctos, PC/móvil de 320 a 1920 px. Incluyen facturación, informes, inventario, medidas y gastos. |
| `npm run test:production:browser` | PC y móvil correctos: Gestión → Receta, producto anidado, consumos reales, fallo/reintento SQLite, precios, pagos, CSV, recarga y sesión; ausencia de papelera. |
| `npm run quality` | ESLint y Prettier correctos. |
| `npm run quality:metrics` | Generado sin errores de análisis sintáctico ni supresión global de reglas. |
| `npm run build:android-web` | Paquete generado con los módulos de Receta. |
| Archivos privados | **23/23** conservan las huellas comparadas antes/después. No se utilizaron como fixtures. |

Logs bajo `tmp/recipe-expansion/`; capturas y CSV de la ejecución nueva en `tmp/production-browser-uzGH6x/`. Todas las cuentas y bases usadas en pruebas son ficticias y temporales. No se ejecutaron push, despliegues ni migraciones sobre datos reales.

## Límites y uso

- Es control administrativo, sin liquidación de nómina legal ni planificación de obras por etapas.
- La referencia anterior de una receta es su costo al último guardado; el historial de lotes conserva costos reales fechados.
- Si un producto tiene varias recetas, el resumen muestra la última activa como referencia; el inventario usa el promedio confirmado.
- El filtro de trabajador selecciona recetas/lotes asociados; no asigna una venta a una persona ni sustituye el método de valoración.
- Los datos históricos relacionados conservan su trazabilidad mediante el archivo anterior. No se borran operaciones reales para adaptar esta ampliación.
- Android y web estática siguen usando almacenamiento de navegador hasta su integración SQLite; generar el paquete no implementa SQLite nativo ni despliega la aplicación.
- Para activar las validaciones nuevas, guarda lo pendiente, reinicia el servidor habitual y recarga MiBolsillo. No hay que importar ejemplos ni ejecutar migraciones SQL.


## Actualización posterior: Papelera

La adición de la última entrada del menú incorpora ocho pruebas de dominio adicionales a la referencia de Receta. Sus pruebas de interfaz cubren PC, PC estrecho y móvil, búsqueda/filtro, restauración, purga protegida, fallo/reintento y recarga en SQLite temporal. Las cifras anteriores documentan la verificación original de Receta; los logs de esta actualización se guardan en `tmp/business-trash/`.


Verificación de la actualización de Papelera: **214/214 pruebas**, compartidas y fechas correctas; seis suites anteriores con 38 escenarios de interfaz; Receta con SQLite en PC/móvil; papelera con SQLite en PC, PC estrecho y móvil; ESLint, Prettier y empaquetado Android web correctos. Las pruebas utilizan cuentas y bases temporales. De 25 archivos privados comparados, 23 mantienen su huella; solo cambiaron WAL/SHM de la aplicación activa, que se conservaron sin restaurarlos ni utilizarlos como fixtures. No se ejecutaron push ni despliegues.
