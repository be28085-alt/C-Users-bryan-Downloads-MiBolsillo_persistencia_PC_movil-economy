# Auditoría de evolución de MiBolsillo — 8 de diciembre de 2026

Alcance: contrastar la solicitud de siete fases con entradas activas, dominio, servicios, persistencia, seguridad, presentación, empaquetado y pruebas. Se revisaron los contratos de arquitectura, estructura, código, migraciones e integridad financiera y las evidencias de simulación. No se abrió ni modificó información financiera real. Esta clasificación distingue código existente de verificación acreditada; no certifica requisitos normativos ni servicios externos.

## Arquitectura y persistencia

PC y móvil cargan los mismos dominios y vistas empresariales, con controladores propios. FinanzasCore conserva la fachada; BusinessService e InvoiceService coordinan BusinessRepository bajo el bloqueo compartido con PersonalRepository. FinanzasStorage confirma el agregado mediante PATCH y revisión; SQLiteBackend mantiene caché y operación incierta. La API autentica, autoriza por cuenta, valida y confirma estado y recibo juntos. SQLite guarda documentos JSON por cuenta; no hay tabla por producto. No se necesita crear otra base ni cambiar de framework para la Fase 1.

Las dependencias están declaradas en package.json/lockfile: Node, SQLite del runtime, Playwright y herramientas de calidad; Capacitor conserva la envoltura Android. Esta auditoría no equivale a consultar avisos de vulnerabilidades actuales de proveedores. El servidor y secretos permanecen fuera de recursos públicos. Se preservarán los contratos de precisión y autorización existentes.

## Clasificación antes de implementar

| Fase y funcionalidad solicitada | Estado inicial | Evidencia y alcance |
| --- | --- | --- |
| 1. Productos físicos, unidades, existencias y proveedores | Implementada y verificada | businessCommands, productUnits, inventoryDomain; simulaciones PC/móvil y suites de inventario. |
| 1. Categoría comercial y configuración de control de inventario | Implementada parcialmente | Hay descripción, tipo producto/materia y unidades; falta contrato completo para servicios y catálogo mixto. |
| 1. Servicios fijos/variables, costos operativo y de mano de obra, duración | No implementada | El alta ofrece producto/materia; confirmación de factura requiere producto y descuenta stock. |
| 1. Productos fabricados, recetas, mano de obra y adicionales | Implementada parcialmente | Recetas/lotes/costos y precio ya verificados; falta tipo explícito de catálogo y tratamiento mixto con servicios. |
| 1. Venta mixta, servicios sin inventario y cargos adicionales | No implementada | No hay recorrido integral de servicio; ajustes monetarios de notas no son líneas comerciales de servicios. |
| 1. Descuentos, impuestos, unidades y cantidades fraccionarias | Implementada y verificada | InvoiceMoney, documentos y formularios con pruebas de redondeo, stock y recarga. |
| 1. Cartera, pagos parciales, históricos, atomicidad y duplicados | Implementada y verificada | Repositorio común, bitácoras, CAS/recibos; pruebas de pérdida de respuesta y concurrencia. Extender a servicios exige regresiones nuevas. |
| 1. Rentabilidad, costos, caja y márgenes | Implementada parcialmente | Informes y producción distinguen utilidad/caja y margen/ganancia; falta presentación y costo histórico específico de servicio. |
| 2. Costo real editable por línea | Requiere corrección | Dominio recibe precio y calcula promedio; UI bloquea precio de compra. No cambiar en Fase 1. |
| 2. Costo promedio e históricos | Implementada y verificada | Aritmética de negocio a cuatro decimales y costo vendido histórico; pruebas adversarias con oráculo independiente. |
| 2. Descuentos, impuestos, proveedor, fechas y pagos parciales | Implementada y verificada | Compra compuesta con inventario y cuenta por pagar. |
| 2. Costos distribuidos y recepción parcial pendiente | No implementada | La compra actual confirma recepción; no acredita una separación pedido/recepción ni reparto explícito de costos. |
| 2. Historial de costos y variaciones | Implementada parcialmente | Existen compras, líneas y reportes; falta experiencia dedicada completa de variaciones/último costo. |
| 3. Espacios personal/negocio y reanudación | Implementada y verificada | Navegación persistida por cuenta; personal y negocio mantienen separación. |
| 3. Activar modalidades y adaptar módulos | No implementada | No existe configuración combinable por capacidades solicitada. |
| 3. Presupuestos mensuales, deudas con egreso, metas y saldos iniciales | Implementada y verificada | Dominios personales, historial y pruebas de persistencia/concurrencia. |
| 3. Transferencias propias, conciliación y ahorro reservado | Implementada parcialmente | Hay cuentas/metas; no se acredita transferencia de doble asiento ni conciliación completa. La meta no es otra cuenta. |
| 4. Cotización y conversión controlada | No implementada | Un borrador de factura no satisface los estados y reglas de una cotización. |
| 4. Anticipos anteriores a la venta | No implementada | Pago inicial de venta confirmada sí existe; el cobro anterior a emisión se rechaza. |
| 4. Órdenes de trabajo y encargos | Implementada parcialmente | Hay órdenes de producción; no órdenes integrales por cliente con etapas y anticipos. |
| 4. Mano de obra flexible vinculada a producción | Implementada y verificada | Modalidades, costos capitalizados, obligaciones y pagos; no cubre automáticamente comisiones o trabajos de servicio. |
| 5. Invitaciones, membresías y permisos por usuario del negocio | No implementada | Empleado administrativo no es cuenta autorizada. Hay cuentas aisladas, no colaboración integral. |
| 5. Roles y auditoría | Implementada parcialmente | Roles locales y bitácoras existentes; no equivalen a matriz completa de permisos por colaborador en servidor. |
| 5. Aislamiento de cuentas y negocios | Implementada y verificada | Sesión/CSRF/autorización transaccional y pruebas de referencias ajenas. No acredita futuros permisos granulares. |
| 6. Caja por período/medio y devoluciones | Implementada parcialmente | Flujo, pagos, anulaciones, notas y reembolsos existen; faltan turnos, cierres y devolución parcial de cantidades/mercancía dañada. |
| 6. Medios personalizados y pagos combinados | Implementada parcialmente | Medios fijos y cobros sucesivos; no hay recorrido completo de reparto de una intención entre medios. Crédito es condición de pago, no efectivo recibido. |
| 7. Transacciones, precisión, CAS, idempotencia y recuperación | Implementada y verificada | Pruebas generales y adversarias; no garantizan ausencia absoluta de defectos. |
| 7. Autenticación, validación, CSRF, cuotas y archivos privados | Implementada y verificada | Suites locales y políticas servidor; falta aceptación del despliegue definitivo. |
| 7. Correo real, hosting, privacidad/eliminación de cuenta | Implementada parcialmente | Recuperación por código existe; entrega SMTP real/hosting definitivo no acreditados; eliminación integral pendiente. |
| 7. Respaldos y migraciones | Implementada y verificada | Herramientas explícitas, snapshots y restauración aislada; no aplicar sobre historial real en esta fase. |
| 7. Android y trabajo sin conexión | Implementada parcialmente | Empaquetado y emulador conectados acreditados anteriormente. Teléfono físico pendiente; no hay SQLite nativo ni edición offline completa. |
| 7. Rendimiento a escala | Implementada parcialmente | Mediciones sintéticas existentes; el ensayo de indicadores no prueba capacidad operativa en producción. |

Los diez perfiles solicitados se cubrirán por dependencias: personal/comercio/producción tienen evidencia previa; servicios/mixtos corresponden a Fase 1; anticipos, colaboración y cierres completos siguen pendientes de sus fases. No se simularán funciones ausentes para marcarlas como aprobadas.

## Decisión y reversión de la Fase 1

Reutilizar la colección `productos` como catálogo compatible, conservando IDs y campos actuales y añadiendo tipos/atributos optativos. No renombrar columnas, crear un almacén alternativo ni ejecutar una migración SQL. Históricos sin campos nuevos conservan la semántica anterior; las nuevas ventas llevarán clasificación y efecto de inventario históricos. Compras, producción y ajustes deben impedir que un servicio genere stock.

Antes de editar se creó una copia de fuentes, pruebas, documentación y entradas bajo `tmp/fase1-respaldo-*`, con huellas y estado Git; su ruta está en `tmp/fase1-respaldo-actual.txt`. No incluye la base real. La restauración de código se hará únicamente para los archivos de esta fase, comparando huellas y cambios posteriores; no usar git reset sobre el árbol compartido. Una vez creados registros nuevos, un retorno de código requiere exportación compatible y revisión: no borrar servicios ni convertirlos en productos para hacerlos pasar en una versión antigua. Una intervención en datos reales necesita procedimiento y autorización separados.

Se ejecuta referencia general antes de cambios. El informe final de Fase 1 registrará pruebas nuevas, matriz de navegador, empaquetado y limitaciones. Fases 2–7 y módulos futuros quedan fuera de la implementación autorizada en esta etapa.
