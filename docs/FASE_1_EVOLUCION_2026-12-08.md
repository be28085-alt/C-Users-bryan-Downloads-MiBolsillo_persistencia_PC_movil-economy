# Fase 1 de evolución: productos, servicios y ventas mixtas

Fecha: 8 de diciembre de 2026. Alcance autorizado: auditoría de las siete fases y ejecución exclusiva de la Fase 1 del [plan solicitado](PLAN_EVOLUCION_MIBOLSILLO.md). Las fases 2–7 y módulos especializados no se implementan en esta entrega. Diagnóstico y clasificación previa en [auditoría de evolución](AUDITORIA_EVOLUCION_2026-12-08.md).

**Estado: Fase 1 implementada y verificada dentro del alcance y límites descritos abajo.** Suite general: 293/293; navegador: 24/24 suites; calidad aprobada. Se cierra esta fase y se espera autorización antes de iniciar la Fase 2.

## Diagnóstico y reutilización

La venta existente obligaba a seleccionar elementos de inventario y descontaba todas las líneas. La colección `productos` distinguía productos y materias primas. Ya existían cálculo decimal a cuatro decimales, descuentos/impuestos, producción con costos, cartera, pagos, notas, informes, bitácoras, CAS, bloqueo compartido y protección ante operaciones inciertas. Se reutilizaron estos servicios y su unidad de trabajo; no se creó una aplicación o almacén aparte para servicios.

La referencia previa a cambios aprobó **275/275 pruebas generales**, más núcleo compartido y fechas (`tmp/fase1-base.log`). La evidencia anterior de compras, producción y ventas fue complementada con pruebas nuevas, no presentada como demostración de funciones que aún no existían.

## Funcionalidades implementadas

- Catálogo común con producto físico, servicio, producto fabricado y materia prima, conservando la colección e identificadores actuales. Categoría, descripción y unidades estándar o personalizadas.
- Servicios de tarifa fija o variable, costo operativo y mano de obra por unidad y duración estimada opcional. Sin stock, mínimos ni movimientos de inventario. La tarifa variable se edita por venta; la fija procede del catálogo y también se valida en el caso de uso.
- Productos fabricados explícitos que reutilizan recetas, materiales, mano de obra, adicionales y costos históricos de los lotes. No se reclasifican automáticamente las materias primas ni los productos históricos.
- Ventas mixtas con cantidades fraccionarias, unidades, descuentos, impuestos y cargos representados por líneas de servicio del catálogo. Solo las líneas con control de inventario generan salidas o devoluciones de existencias.
- Clasificación y costos históricos por línea. Modificar la tarifa o el costo actual de un servicio no recalcula ventas confirmadas.
- Costos de servicio vinculados a su venta como obligaciones pendientes, pagables mediante el recorrido compartido de cuentas por pagar. Su desembolso afecta caja y saldo; no genera un segundo gasto en la utilidad. No se inventa el pago al confirmar una venta a crédito.
- Informes con costo de ventas y desglose de servicios/fabricados; catálogo con costo operativo y mano de obra de servicios y distinción entre margen sobre venta y ganancia sobre costo. Los servicios no aparecen como faltantes de inventario.
- Validación compartida cliente/servidor para impedir stock de servicios, compras o recetas de inventario con servicios, costos sin vínculo y cambios de tipo/control incompatibles con el historial.

## Modelo financiero y compatibilidad

`catalogVersion: 1` añade atributos al elemento nuevo o editado explícitamente. Los registros históricos sin esta marca mantienen su lectura anterior. `commercialVersion: 1` identifica nuevas ventas; sus líneas conservan tipo, efecto sobre stock, costo unitario/total y componentes del costo de servicio.

La confirmación compone factura/venta, inventario, cartera, pagos y obligaciones de servicio dentro del repositorio existente. Los costos de servicio usan `gastosNegocio` con `esCostoServicio`, `ventaId` y `lineaServicio`; los pagos usan `pagosGasto`. Se excluyen del gasto operativo duplicado porque ya integran el costo vendido. No existe otra caja o almacén financiero.

Las cantidades, tarifas y costos unitarios mantienen cuatro decimales; los importes por línea usan HALF_UP y se suman con `InvoiceMoney`. Las conversiones nuevas a Number comprueban la conservación de unidades escaladas. No se persiste BigInt ni se igualan estas reglas con las finanzas personales.

**Base de datos:** no hubo cambios de tablas, columnas ni `user_version`, ni intervención sobre finanzas reales. Son extensiones compatibles del documento JSON confirmado por cuenta. No se ejecutó una migración SQL o reparación histórica. Cliente y servidor deben actualizarse juntos; no se promete que una versión anterior pueda editar servicios nuevos.

## Respaldo y reversión

Antes de editar se copiaron fuentes, pruebas, entradas y documentación en `tmp/fase1-respaldo-20261208-112752/`, con `huellas.json` y estado Git. La ruta está registrada en `tmp/fase1-respaldo-actual.txt`. No se copió la base real como fixture.

Para revertir código, comparar esa copia con los archivos de esta fase y preservar cambios posteriores/ajenos; restaurar únicamente los archivos afectados. Los módulos y pruebas nuevos se identifican debajo. No ejecutar un reset global ni borrar datos nuevos. Si ya se registraron operaciones reales, detenerse para preparar respaldo consistente, exportación, ensayo de compatibilidad y autorización del procedimiento de datos. No volver a una versión antigua eliminando servicios, pagos u obligaciones.

## Resultados funcionales nuevos

El escenario de navegador crea un catálogo desde formularios reales, fabrica una piscina desde materia prima, vende un servicio por hora con precio variable, realiza una venta mixta y cobra un trabajo a tarifa fija. Las pruebas de servicios se ejecutan desde el botón real **+ Servicio**.

| Concepto | Resultado esperado y observado en PC, tableta y móvil |
| --- | ---: |
| Venta mixta: piscina 4.000.000 + instalación 800.000 + transporte 200.000 + accesorios 300.000 | 5.300.000 COP |
| Costo de esa venta mixta | 2.980.000 COP |
| Servicio por hora: 2,5 horas × 160.000 | 400.000 COP |
| Trabajo a tarifa fija | 100.000 COP |
| Ventas totales de los tres documentos | 5.800.000 COP |
| Costo de ventas total | 3.160.000 COP |
| De ese costo, servicios | 560.000 COP |
| Utilidad neta sin gastos adicionales | 2.640.000 COP |
| Cobros registrados | 1.200.000 COP |
| Pago vinculado al costo del servicio por hora | 150.000 COP |
| Flujo de caja | 1.050.000 COP |
| Cartera pendiente | 4.600.000 COP |
| Costos de servicios pendientes de pago | 410.000 COP |

La utilidad no se presenta como dinero disponible. Los ejemplos de esta matriz usan impuesto 0 para aislar su cálculo; las pruebas unitarias también comprueban servicio con descuento e IVA de ensayo, sin determinar tratamiento tributario real.

## Verificación ejecutada y evidencia

| Verificación | Resultado | Evidencia |
| --- | --- | --- |
| Referencia inicial `npm test` | 275/275 y compartidas/fechas aprobadas | `tmp/fase1-base.log` |
| Suite general tras implementación | 293/293 y compartidas/fechas aprobadas; incluye 18 pruebas nuevas de catálogo en ambas entradas | `tmp/fase1-general-final.log` |
| Nueva matriz de navegador | 4/4 a 1366, 768, 390 y 320 px, PC/móvil, SQLite aislado; repetición tras refuerzo de servidor aprobada | `tmp/commercial-catalog-YMGWRR/`, `tmp/commercial-catalog-IRc9Sl/`, `tmp/fase1-browser-refuerzo.log` |
| Todas las suites de navegador | Primera vuelta existente: 23/23; vuelta completa con prueba nueva: 24/24 | `tmp/fase1-browser-regresion/resultados.json`, `tmp/fase1-browser-final/resultados.json` |
| Calidad | ESLint sin advertencias y Prettier aprobados sobre implementación | `tmp/fase1-calidad-final.log` |
| Métricas | Generadas e inspeccionadas; sin errores de análisis | `tmp/fase1-metricas-final.json` |
| Reversión de fuentes y recuperación de datos ficticios | Cuatro archivos restaurados en carpeta aislada con huellas coincidentes; una base recuperada con documentos idénticos, integridad/FK y validación estricta, utilidad/caja conservadas | `tmp/fase1-recuperacion.log`, `tmp/fase1-recuperacion-7fPFyj/` |
| Empaquetado web Android | Compilación de recursos aprobada, módulos nuevos/modificados comparados con fuentes y backend excluido; sin API remota configurada, no es una APK operativa o instalada | `tmp/fase1-empaquetado-android.log`, `tmp/fase1-empaquetado-verificado.json` |
| Compatibilidad con borradores antiguos y anulación manipulada | Regresiones adicionales de facturación y servidor aprobadas; incorporadas a la suite general | `tmp/fase1-borradores-antiguos.log`, `tmp/fase1-anulaciones-servidor.log` |

Se comprueban ventas a crédito, pagos parciales, costos históricos, duplicación accidental, fabricación, stock exclusivo de productos, rechazo atómico, HTTP 503, conservación del formulario/reintento, recarga, otra interfaz y rechazo HTTP 400 de un servicio con stock manipulado. La extensión final perdió una respuesta después de COMMIT del trabajo a tarifa fija y conservó venta/costo únicos en los cuatro anchos. La prueba de dos cajas usa clave compartida y comprueba un cobro y una obligación de servicio. Una anulación manipulada no puede dejar costos de servicio pagados o pendientes; se rechaza también desde el validador de servidor.

Las otras suites cubren finanzas personales, seguridad, acceso, recuperación por código simulada, respaldos, navegación, concurrencia, inventario, unidades, producción, PDF/XML y API Android simulada. No se sustituyeron sus aserciones por imports de implementaciones archivadas.

## Archivos modificados

Nuevos: `src/domains/business/catalogDomain.js`, `src/domains/business/catalogValidation.js`, `src/ui/views/business/catalogView.js`, `tests/commercial-catalog.test.cjs`, `tests/commercial-catalog.browser.cjs` y los informes de esta evolución.

Existentes: `desktop.html`, `mobile.html`, `package.json`, `scripts/financial-validation.cjs`; dominios `businessCommands`, `businessSchema`, `inventoryDomain`, `metricsDomain`, `productionCostDomain`, `readModel`, `reportOperationsDomain`, `reportsDomain`, `workspaceMetrics`; facturación `service.js` y `ui.js`; vistas `businessProductionView`, `businessReportsView`, `businessWorkspace`, `businessWorkspaceScreens`; fixture de `tests/business-reports.test.cjs`; documentación de arquitectura, estructura, integridad, migraciones y manual. Se agregó el nuevo navegador a `npm run test:browser`, ya utilizado por CI.

## Errores encontrados y corregidos

- El primer cambio de exclusión de stock se aplicó al recorrido de compras y faltó inicialmente en la venta administrativa: las pruebas nuevas lo detectaron; se añadió el guard correcto y ambos recorridos pasaron.
- Una tarifa nula empezó a tomar el precio por defecto: la aserción existente lo detectó. Se conserva el valor por defecto solo para ausencia (`undefined`); `null` sigue rechazándose.
- El fixture de reportes cargaba módulos manualmente y necesitó declarar la nueva dependencia de catálogo y dinero; se mantuvieron las aserciones.
- Un nombre local del validador coincidió con el patrón de acceso a DOM del control de arquitectura. Se renombró sin debilitar el control.
- El primer selector de cierre de la prueba nueva coincidía con dos botones legítimos. Se corrigió el selector del arnés; no se retiraron botones de la aplicación para aprobarlo.
- Se añadió una regresión de actualización: un borrador antiguo sin clasificación de línea conserva su materia prima al confirmarse, en lugar de asumir que toda línea anterior era un producto terminado.
- Se revisaron los ajustes mecánicos de llaves/formato. La validación nueva se separó por entidades y utiliza índices efímeros; no se añadieron excepciones globales de lint ni otro estado persistido. El normalizador conserva complejidad por las alternativas de compatibilidad explícitas; las métricas no son una certificación de rendimiento.

## Límites y riesgos pendientes

- Fabricación por receta continúa usando existencias. La operación por encargo sin stock, horas reales/asignación de trabajadores del servicio, cotizaciones y anticipos pertenecen a la Fase 4; no se anuncian como implementados.
- Los costos de servicio son los declarados por unidad al confirmar. No se estiman automáticamente salarios legales ni costos reales externos. Registrar por separado el mismo costo puede duplicarlo; la interfaz indica pagar la obligación vinculada.
- Si el costo de servicio ya fue pagado, la anulación automática se bloquea para no inventar su reembolso. La conciliación avanzada y las devoluciones parciales de mercancía pertenecen a Fase 6.
- No hay invitaciones ni permisos nuevos de colaboradores; se conservan autorización y aislamiento existentes. Roles locales no sustituyen la Fase 5.
- No se modificó el costo editable de compra ni se distribuyeron fletes entre existencias: Fase 2 no iniciada.
- No se ejecutaron migraciones en datos reales, despliegue público, SMTP real o pruebas en teléfono físico. La nueva interfaz se verifica en navegador; una APK instalada anteriormente no recibe cambios por editar fuentes. El paquete web Android fue verificado estructuralmente, sin configurar una API remota ni instalar una APK. No se atribuye SQLite nativo al paquete ni se afirma aceptación Android de estas funciones nuevas.

## Verificación manual

1. Actualizar cliente y servidor juntos y reiniciar el backend de la instalación de pruebas; abrir una cuenta ficticia en el modo SQLite.
2. En Inventario, usar **+ Servicio**. Crear instalación, precio 800.000, costos operativo 100.000 y mano de obra 200.000. Comprobar ausencia de stock y guardar.
3. Crear otro servicio con precio variable y unidad personalizada hora. En Ventas, elegirlo y acordar tarifa/cantidad. Confirmar a crédito y comprobar cartera sin movimientos de inventario.
4. Crear producto físico y producto fabricado con sus existencias o receta. Confirmar la venta mixta del ejemplo: solo piscina/accesorios deben descontarse.
5. Cobrar una parte desde la venta y pagar un costo desde **Por pagar**. Verificar que cambia caja y pendientes sin descontar otra vez el costo de la utilidad.
6. Recargar y abrir la otra interfaz: comparar catálogo, ventas, stock, costos y saldos. Provocar un fallo en un servidor ficticio y reintentar la misma intención, conservando formulario.
7. Editar tarifas/costos actuales: comprobar que las ventas anteriores mantienen los suyos. Intentar cambiar el tipo de un elemento con historial: debe rechazarse.

## Continuidad

Una vez cerrada la aceptación, la recomendación siguiente es la Fase 2: precio real por línea de compra y costos adicionales distribuidos con criterio explícito. **No continuar sin autorización del usuario.** Los módulos futuros especializados permanecen pendientes.
