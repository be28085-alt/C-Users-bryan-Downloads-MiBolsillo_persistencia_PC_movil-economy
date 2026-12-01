# Auditoría de rendimiento — fase 7

Fecha: 30 de noviembre de 2026. **Estado: fase 7 implementada y verificada en el alcance medido.** No se ejecutaron commit, push, despliegue, migraciones reales ni fase 8.

## Referencia y diagnóstico

Se consultaron AGENTS, README, auditorías 1–6, arquitectura, integridad, datos, estándares, convenciones y respaldos. Se verificó el código actual: documentos JSON por cuenta, CAS y recibos; índices de fase 6 preparados pero no aplicados a reales. Se conservaron cambios pendientes de fases 5/6 sobre HEAD 86abda8.

Antes de editar código de aplicación se reprodujeron 191/191 pruebas, test_shared/test_dates y las 13 suites de navegador. Evidencia en tmp/performance-phase7/baseline-*.log. Se inventariaron 20 archivos actuales de database/configuración privada mediante SHA-256, sin abrir SQLite real ni usar sus datos. No se limitaron al número histórico 12.

| Prioridad | Confirmación | Decisión |
|---|---|---|
| Alta | Indicadores repiten filtros de compras/pendientes por proveedor; crecimiento multiplicativo medido. | Agrupación temporal O(compras+pendientes+proveedores), sin memoización persistente. |
| Alta móvil | Aproximadamente 1.07 MB en 78 solicitudes con red 1.6 Mbps/150 ms y CPU ×4; LCP observado >6 s. | Gzip negociado solo para JS/CSS públicos, con caché acotada por contenido. |
| Media | Consulta de recibo prepara idéntica sentencia en cada uso. | Reutilización por conexión; nunca resultados. |
| Pendiente | Scripts clásicos interdependientes, JSON completo, DOM de grandes listas, gráficos y sesiones prolongadas. | No se presume beneficio de virtualización, lazy loading o caché financiera sin diseño y mediciones adicionales. |

Entorno: Windows 10.0.26300, Intel Core i5-11400H 2.70GHz, 12 CPU lógicas, RAM 8297684992 bytes, Node v26.13.1, SQLite 3.54.1, Chromium de Playwright ya disponible. No se cambiaron runtimes ni se instalaron dependencias. Procesos de prueba compartieron equipo; resultados locales sujetos a ruido, no SLA.

## Optimizaciones implementadas y medidas

1. Frontend: BusinessWorkspaceMetrics agrupa compras válidas por proveedor y pendientes por ID una sola vez; conserva sumas BigInt, rango, cancelaciones, última fecha, orden y registros. Solo índices de esta llamada, sin estado de otra cuenta/período. Los hashes de salida completa coinciden en 100/1000/10000/50000/100000 compras, tres repeticiones.
2. Backend/SQLite: WeakMap por DatabaseSync conserva como máximo tres sentencias de recibos, preparadas perezosamente. Cada llamada enlaza scope y parámetros otra vez; no contiene resultados de consultas ni elimina autorizaciones/transacciones. El SQL y su retención permanecen iguales.
3. Recursos: gzip nivel rápido para archivos JS/CSS públicos canónicos, tras comprobar rutas. Se respeta gzip;q=0, Vary y no-store. Caché de contenido público con máximo 128 entradas/2 MiB, invalidación por bytes, vaciado al cerrar. HTML, API y bootstrap de sesión nunca pasan por esta ruta. No se modificaron CSS, imágenes, fuentes, colores, HTML ni identidad visual.

No se añadieron índices o migraciones, no se desactivó FULL/busy_timeout/WAL, ni se paralelizaron escrituras relacionadas. La compresión en frío sigue usando trabajo síncrono acotado sobre activos confiables; el costo CPU inicial existe y debe revisarse si se sirven activos grandes. No se introdujo caché de resultados privados, almacenamiento local nuevo, CDN o service worker. Borradores siguen solo en RAM 15 minutos.

## Comparación verificable

Tres muestras, mediana. Detalle de tamaños en [Rendimiento](RENDIMIENTO.md).

| Indicador | Antes | Después | Cambio |
|---|---:|---:|---:|
| Indicadores 100000 compras | 4278.19 ms | 340.61 ms | 92.0% menos |
| 10000 consultas de recibos | 62.95 ms | 10.38 ms | 83.5% menos |
| Preparaciones de esa consulta | 10000 | 1 | Reutilización por conexión |
| Transferencia móvil observada | 1074001 bytes | 405646 bytes | 62.2% menos |
| LCP móvil de laboratorio | 6396 ms | 3856 ms | 39.7% menos |
| LCP PC de laboratorio | 352 ms | 396 ms | 12.5% más; no se atribuye mejora |
| Solicitudes iniciales | 78 | 78 | Sin reducción |
| CLS en cargas observadas | 0 | 0 | No representa campo |
| Suite Node | 191 aprobadas | 196 aprobadas | 5 regresiones nuevas |

![Comparativa normalizada](FASE_7_METRICAS.svg)

La muestra pequeña de indicadores (100 registros) empeora menos de 1 ms; no se oculta. La mejora grande justifica la agrupación; no mejora todos los tamaños/cargas por el mismo porcentaje. El objetivo móvil LCP de 2.5 s permanece pendiente. No se midió INP de campo ni TBT oficial; se guardó un proxy de longtasks de ventana corta. No se afirma aprobar Core Web Vitals por tres cargas locales.

## Carga, concurrencia, usuarios y estabilidad

Escenarios 1/5/10/25/50/100 workers sobre una misma cuenta y usuarios distintos se mantienen separados. Las cuotas y guards reales no se alteraron. En una misma cuenta gana un CAS por tanda y el resto se registra 409; 429 no se considera éxito. Los RPS de ráfagas de milisegundos no representan caudal sostenido: publicApi permite 600 solicitudes por IP/minuto.

Usuarios distintos, tres rondas HTTP por cuenta; las sesiones se preparan administrativamente por repositorio en el fixture. El costo de alta/login masivo no se acredita. Todas las cuentas comprobadas concilian movimientos con confirmaciones HTTP, sin mezcla de identidades:

| Usuarios distintos | Mediana lectura ms | p95 ms | p99 ms | Escrituras 200 | 429 |
|---|---:|---:|---:|---:|---:|
| 1 | 1.87 | 5.63 | 5.63 | 3 | 0 |
| 5 | 3.74 | 8.83 | 8.83 | 15 | 0 |
| 10 | 4.77 | 9.72 | 9.78 | 30 | 0 |
| 25 | 11.30 | 20.14 | 20.65 | 75 | 0 |
| 50 | 20.45 | 28.56 | 29.26 | 150 | 0 |
| 100 | 42.89 | 187.77 | 252.26 | 299 | 1 |

A 100 usuarios el login y 600 solicitudes dan 601 intentos por IP: un 429 es coherente con la cuota 600. Se confirmaron 299 escrituras y esas 299 están en SQLite; no se informa cero rechazos ni capacidad sostenida de 100 usuarios. Los p99 proceden de muestras cortas y no son garantías de producción.

Se poblaron administrativamente 100,1000,5000,10000 cuentas ficticias para observar tamaño, no para acreditar usuarios conectados. A 10000 cuentas se observaron 15466496 bytes de páginas asignadas, sin sumar WAL/SHM ni toda la sobrecarga de disco. Las credenciales de esa población son fixtures, no un ensayo de contraseñas únicas ni admisión de 10000 logins.

Estabilidad efectivamente ejecutada: unos 60.2 s, una cuenta lectora cada 250 ms, 234 respuestas 200, integrity_check ok y snapshot en 70.07 ms. RSS inicial/final aproximadamente 57.84/55.55 MB; ese intervalo no demuestra ausencia de fuga a largo plazo. Se guardan todas las muestras y CPU. No se ejecutó un soak de horas, ni se midió el tiempo integral de restauración; restore funcional sigue cubierto en suites anteriores.

La primera versión del cliente de carga usaba conexiones fetch no acotadas y abortó; se repitió con Agent limitado. El generador multiusuario inicialmente confundía un rechazo de cuota con pérdida de datos al exigir tres commits: se corrigió para conciliar confirmaciones reales, preservando y mostrando el 429. No se debilitaron pruebas de la aplicación ni se ocultaron ejecuciones fallidas como válidas.

## Pruebas, seguridad y conservación

196/196 Node, cero fallos/omisiones/cancelaciones; shared y dates OK. Las cinco nuevas pruebas verifican scopes sin resultados cacheados, resultados actualizados, paridad PC/móvil y modelo inmutable, negociación/invalidez/cota gzip, y exclusión real de HTML/API/bootstrap autenticados de compresión/caché. Las pruebas existentes conservan precisión, perfiles, transacciones, idempotencia, pérdidas de respuesta, conflictos, pagos/stock e integración SQLite.

Las 13 suites de navegador se ejecutaron antes y después; la repetición con compresión incluye negocio, facturación, informes, inventario, unidades, gastos, personal/compacto/móvil, cuentas, SQLite, respaldos, adaptación, recuperación y XSS. Lint/formato y auditoría de dependencias se cierran en sus logs. La auditoría devuelve 0 vulnerabilidades conocidas entre 170 dependencias; eso no elimina riesgos no publicados.

No se agregaron endpoints de métricas ni plataformas externas. Los harness privados registran solo tiempos, códigos, conteos y tamaños, sin tokens, contraseñas o datos financieros reales. Los archivos reales mantienen huellas; nadie restauró una base para hacer coincidirlas. Git no recibe bases, diarios, respaldos o resultados privados.

## Archivos y documentación

Modificados en fase 7: src/domains/business/workspaceMetrics.js, scripts/storage-receipts.cjs, scripts/serve-sqlite.cjs, eslint.config.cjs (entorno explícito de callbacks de browser), package.json (perf:*), README.md y AGENTS.md. Los restantes cambios pendientes de fases 5/6 se conservan y no se atribuyen aquí.

Creados: scripts/backend/public-compression.cjs; scripts/performance/measure.cjs, load.cjs, browser.cjs, stability.cjs y multiuser.cjs; tests/performance-regression.test.cjs; docs/RENDIMIENTO.md, ESCALABILIDAD.md, PRUEBAS_CARGA.md, MONITOREO.md, DESPLIEGUE.md, AUDITORIA_FASE_7.md y FASE_7_METRICAS.svg. Eliminados: ninguno. Dependencias nuevas: ninguna.

Evidencia privada: tmp/performance-phase7/*.json y *.log, incluyendo métricas antes/después, snapshots de fuentes anteriores, entorno, carga, estabilidad, dependencias y pruebas. Las guías permiten repetir ensayos; para una comparación completa usar copia aislada de código equivalente, sin descartar cambios del árbol. Las páginas de documentación reutilizan los contratos actuales y no describen funcionalidades inexistentes.

## Presupuestos, límites, riesgos y continuidad

Presupuestos locales: indicador 100000 compras <1 s, consultas 10000 recibos <25 ms, transferencia móvil <500000 bytes, cero diferencias financieras/aislamiento. No son límites de producción. CPU/RSS, JSON grande, validación, lectura completa y serialización siguen siendo cuellos posibles. No se evaluó DOM de 100000 filas, todos los tipos de entidades, interacción INP representativa, navegación de horas, dispositivos físicos, imágenes en hosting, gran red externa o TLS real. No se crean controles visibles de paginación sin aprobación.

No se extrapolan los datos a un máximo de usuarios. SQLite sigue siendo adecuado para los ensayos locales ejecutados; producción debe dimensionarse según carga real, caudal admitido, p95/p99 sostenidos, busy, escritura concurrente, tamaño de documentos y recuperación. Varios servidores/replicación/HA son indicadores para evaluar otro motor bajo sus contratos, no autorización para migrar ahora. No se cambió SQLite ni se aplicó la migración preparada de fase 6 a datos reales.

No se accedió ni modificó hosting. Hostinger requiere verificar plan contratado, Node/proceso persistente, disco local persistente, proxy y TLS antes de afirmar compatibilidad. Ver [Despliegue](DESPLIEGUE.md). Riesgos anteriores siguen pendientes: exposición histórica, revocación/rotación, HTTPS operativo, CSP inline, enumeración y cifrado/custodia. El rendimiento no los resuelve.

Para una fase 8 futura: acordar alcance y conservar esta referencia, medir carga sostenida/horas y UX de datos grandes, y evaluar carga diferida sin romper namespaces ni controles financieros. No se inició esa fase.

## Cierre

Se conservaron expresamente UX/UI, funcionalidades, arquitectura modular, seguridad y datos financieros. Las 20 huellas privadas coinciden, no hay privados rastreados, los enlaces locales y el SVG son válidos y el diseño conserva su referencia de fase 6. No se realizaron commit, push, despliegue o migración real ni se comenzó fase 8. Persisten los límites y pendientes indicados; las mejoras locales no garantizan capacidad de producción.
