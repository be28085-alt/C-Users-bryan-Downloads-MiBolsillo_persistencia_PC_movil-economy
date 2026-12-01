# Auditoría de persistencia — fase 6

Fecha: 28 de noviembre de 2026. **Estado: fase 6 implementada y verificada en entornos aislados, sin nuevas regresiones observadas.** Ninguna migración o reparación se aplicó a datos reales.

## 1. Estado inicial y referencia

Se consultaron AGENTS, README, las auditorías de fases 1–5, arquitectura, mapa canónico, estándares, convenciones y política de datos privados. Fase 3 terminó en 146 pruebas, fase 4 en 164 y fase 5 en 171. Entorno verificado: Node v26.13.1 y SQLite 3.54.1, sin instalación ni sustitución de runtime por esta fase. La referencia nueva reprodujo **171/171**, sin fallos, omisiones ni cancelaciones, además de test_shared.js, test_dates.js, calidad y las 13 suites de navegador. Evidencia: `tmp/persistence-phase6/baseline-*.log`.

HEAD inicial: `86abda8` (fase 5 parte 1), con cambios pendientes de la fase anterior; se conservaron. Este informe distingue archivos de fase 6 del diff conjunto. No se realizaron commit, push, despliegue, reescritura de historial, revocaciones, rotaciones ni fase 7.

Se inventariaron 20 archivos privados/configuración local mediante existencia y SHA-256, ampliando los 12 históricos. No se abrió SQLite real ni se usaron sus valores como fixtures. Las pruebas abren bases sintéticas en tmp o temporales propios; no se inició npm start sobre la base habitual.

## 2. Modelo identificado

Modelo híbrido: tablas relacionales de identidad, sesiones y metadatos; **documentos JSON completos por cuenta** para finanzas. El catálogo sintético del servidor actual tiene 7 tablas y 28 vistas legadas. No hay una tabla independiente por movimiento, deuda o producto. `user_states.raw` es autoridad por cuenta; `app_state` se conserva sin asignación automática. Las vistas vista_* consultan app_state, no los estados privados por cuenta.

Tablas actuales: app_state, auth_users, auth_sessions, auth_session_activity, user_states, storage_receipts y backup_meta. account_imports aparece únicamente con la importación administrativa histórica; persistence_migrations se prepara en esta fase y no se crea en la base real. Columnas, tipos, PK, FK, defaults, restricciones, relaciones e índices están en [Modelo de datos](MODELO_DATOS.md).

Ventajas: atomicidad del agregado, compatibilidad y coordinación de registros relacionados. Límites: lecturas/escrituras por documento, validación referencial en aplicación, conflictos de una misma cuenta y filtros/reportes fuera de SQL. No se normalizaron las finanzas ni se cambió de motor.

## 3. Hallazgos de integridad y gravedad

| Gravedad | Problema confirmado | Resultado |
|---|---|---|
| Alta, exactitud | `importe('10.075')` producía 10.07. Sumar 1000 ingresos de 0.01 junto a 10^12 y cancelar la base producía 10.01 en vez de 10.00. | Aritmética decimal exacta en operaciones y consultas personales afectadas. |
| Alta, exactitud | Costo empresarial 999999999999.0003 se proyectaba a Number como 999999999999.0002. | Comprobación de ida y vuelta de unidades escaladas: conservar el valor o rechazar antes de escribir. Sin modificar costos históricos. |
| Media | El CHECK de user_states acepta un sobre sin data por semántica SQL NULL; reproducido por SQL directo. La API ya lo bloquea. | Triggers aditivos preparados y probados en una migración explícita; **no aplicados a datos reales**. |
| Media | Comparar una cadena monetaria con el máximo convirtiéndola antes a Number pierde fracciones muy pequeñas; 100000000000000.001 puede reducirse al máximo. | Comparación decimal exacta y longitud acotada; regresión de API verifica rechazo y SQLite sin cambios. |
| Media | DDL posterior a user_version 2 no tenía registro propio de migraciones. | Registro nuevo, checksum, detección de deriva/versión desconocida, atomicidad y repetición segura; sin alterar migraciones históricas. |
| Media | Faltaba diagnóstico contable de lectura con salida mínima. | Herramienta privada sin endpoint y sin reparación automática. Distingue errores de diferencias históricas revisables. |
| Baja | Categorías con nombres heredados como toString se confundían con propiedades del prototipo; el gasto 0.1 resultaba 0. | Acumulador sin prototipo y prueba en PC/móvil. |
| Baja | La consulta de retención de recibos construía una ordenación temporal. | Índice compuesto medido y preparado dentro de la migración; conserva orden y alcance por propietario. |

No se confirma una vulnerabilidad crítica nueva ni corrupción de datos reales. Los hallazgos financieros se reprodujeron con datos ficticios; no se extrapolan a saldos del usuario. Las pruebas confirmaron foreign_keys=1, busy_timeout=5000, WAL y synchronous FULL en la conexión actual: no se afirma falsamente que estuvieran desactivados.

## 4. Causas financieras y reglas conservadas

Las pérdidas procedían de redondeos/acumulación binaria y conversiones de decimales a Number sin verificar su escala. La nueva aritmética conserva coeficientes enteros temporales, suma antes del redondeo final y comprueba representabilidad. No cambia qué es ingreso, gasto, abono, aporte o utilidad.

Los presupuestos por período ya estaban corregidos: claves AAAA-MM y consulta histórica separada. No se inventó presupuesto de meses no almacenados. Las metas son asignación virtual; no se duplican como ingreso o patrimonio separado. Las deudas archivadas mantienen pagos/egresos y el filtrado compartido. No existe un flujo activo de transferencias entre cuentas con doble asiento o FX: la etiqueta de medio de pago Transferencia no lo implementa. Se marca como no aplicable y no se inventaron funciones ni pruebas ficticias de transferencias.

## 5. Soluciones implementadas

`src/domains/shared/decimalMoney.js` contiene aritmética pura, sin SQL/DOM/transporte, con escalas explícitas, HALF_UP y BigInt temporal. Se carga antes de las reglas personales en ambas entradas. Se usa en importes nuevos, movimientos, saldos, resumen, presupuesto, aportes y proyecciones de metas/deudas. El JSON conserva sus tipos compatibles: no se persisten BigInt ni se convierten bases reales a centavos.

Las proyecciones empresariales y de stock de facturación verifican que volver desde Number a la escala original dé las mismas unidades. Un valor no representable produce error y el repositorio conserva el estado confirmado. Se mantienen límites, cuatro decimales de cantidades/costos, cálculo BigInt de documentos y numeración simulada; no se emiten documentos fiscales reales.

## 6. Restricciones e integridad referencial

Se conserva autorización por sesión dentro de la transacción, IDs únicos en colecciones, referencias al mismo documento/negocio, validación de esquema y controles del repositorio. Las relaciones JSON no se presentan como FK SQL. La migración preparada añade triggers INSERT/UPDATE a user_states que requieren data objeto y no reescriben registros.

No se reconstruyeron tablas existentes para cambiar PK, NOT NULL o tipos, ni se añadieron cascadas financieras. Las FK a usuario conservan su comportamiento restrictivo; la cascada de actividad al eliminar sesión retira solo metadatos. Los datos históricos inválidos detienen la migración para revisión, no se borran ni reparan.

## 7. Índices

Se prepara storage_receipts_retention(scope,created_at). El plan pasa de búsqueda por PK con TEMP B-TREE para ordenar a búsqueda por índice de cobertura sin ordenación temporal. Se verifica la misma selección incluso con fechas empatadas y se conserva el límite real de 5000 recibos por scope sin borrar el recibo homónimo de otra cuenta.

Microensayo sintético local con 10000 recibos iniciales, 30 lecturas y 1000 inserciones en transacción (SQLite 3.54.1):

| Medición | Sin índice | Con índice |
|---|---:|---:|
| Tiempo total de lecturas | 186.49 ms | 69.49 ms |
| Tiempo total de inserciones | 8.88 ms | 12.98 ms |
| Páginas asignadas × tamaño de página | 757760 bytes | 954368 bytes |

No es un SLA ni un benchmark general: muestra el costo de escritura/espacio junto a la mejora de lectura en esa muestra. No se activó el índice en producción ni se inició optimización general de fase 7. Evidencia: receipt-plan-before-after.json y receipt-measurements.json en tmp/persistence-phase6.

## 8. Consultas

Se conservan las consultas parametrizadas y la selección de propietario del servidor. La comparación del límite de importe es de aplicación, no una concatenación SQL. Las consultas nuevas de diagnóstico usan tablas administrativas fijas, transacción de lectura y salida agregada; no aceptan una consulta SQL del navegador. No se añadieron índices de fecha/categoría/producto sobre columnas inexistentes dentro del JSON.

## 9. Precisión y límites

COP personal mantiene dos decimales y límite de entrada de 10^12 COP. La suma redondea al final para no truncar cada registro histórico. La salida numérica comprueba entero escalado seguro y vuelta a las mismas unidades; no promete recuperar dígitos que un productor ya perdió al construir un Number. Una cadena decimal canónica puede compararse exactamente antes de convertirla.

Facturación mantiene escalas 4/2 y HALF_UP por bruto, descuento, impuesto y costo de línea. Las nuevas guardas protegen las proyecciones compatibles; no convierten todas las monedas a dos decimales. Los documentos actuales usan COP; perfil multimoneda no implica motor FX. Los rangos monetarios se evalúan antes de SQLite: hoy los importes están en JSON, no en una columna INTEGER de centavos de 64 bits.

El control de límites de API rechaza cadenas excesivas y fracciones que sobrepasan el máximo aunque Number las redondease hacia él. La prueba comprueba el estado real de SQLite tras el rechazo.

## 10. Transacciones

Se verificó la unidad de trabajo existente en vez de crear transacciones anidadas o SAVEPOINT sin necesidad. Pagos personales, compras, ventas, inventario y documentos comparten candidato; el repositorio confirma estado/perfil/recibo con BEGIN IMMEDIATE y COMMIT. El fallo del recibo revierte también perfil y estado; otro escritor o una excepción no deja una venta parcialmente publicada.

La migración nueva confirma DDL y registro juntos. Una prueba fuerza un rechazo real al registrar la confirmación después de crear los objetos y verifica que no queden índice/triggers parciales. Las copias y operaciones externas se hacen fuera de esa transacción.

## 11. Idempotencia

Se conserva operationId/revisión/hash por scope, contenido del reintento, claves de formulario y protección de operaciones inciertas. Una clave no puede reutilizarse con otro contenido para duplicar ingreso, venta o abono. La respuesta perdida no significa rollback; el cliente conserva la intención y no rebasea sobre cambios posteriores.

La retención de 5000 recibos se comprueba con scopes distintos; no crece indefinidamente. No es retención eterna ni sincronización automática entre dispositivos. Restauración de respaldo conserva su contrato de revisión/copia previa; no se la presenta como PATCH idempotente.

## 12. Concurrencia

Dos conexiones independientes sobre una misma cuenta detectan una revisión obsoleta y conservan la primera escritura. Otro escritor real en un worker produce SQLITE_BUSY con una espera corta de prueba; el estado permanece y la operación puede confirmar después de liberar el bloqueo. La espera normal de aplicación sigue en 5000 ms; no se acortó para usuarios ni se añadieron reintentos ilimitados.

WAL y FULL ya existían y se mantuvieron. SQLite sigue teniendo un escritor; DatabaseSync puede bloquear el hilo durante la espera. Dos contextos de navegador ejercitan el conflicto, pero no se acredita carga distribuida ni hosting multiinstancia.

## 13. Migración creada

`006-001-document-integrity`: dos triggers de sobres, índice compuesto y persistence_migrations. El esquema histórico user_version 2 se conserva. La CLI planifica por defecto; --apply solo admite archivos existentes bajo tmp del proyecto, con ruta canónica y sin hardlinks compartidos. No hay ruta de producción predeterminada ni import desde el servidor.

Se registra checksum/applied_at, se detectan objetos sin registro, definición alterada, versión de esquema o migraciones desconocidas. Repetir una aplicación reconocida no duplica registro ni snapshot. Se mantiene compatibilidad con el servidor y no se modifican versiones ya publicadas. [Procedimiento completo](MIGRACIONES.md).

## 14. Respaldos verificados

Se conserva VACUUM INTO con reserva privada exclusiva y verificación antes de publicación; no se copia un archivo activo ignorando WAL. Frecuencia/retención existentes: 24 horas, 7 instantáneas y 30 JSON por cuenta. No se ejecutó limpieza real ni se activó cifrado.

La CLI de migración crea primero un snapshot y verifica integrity_check y SHA-256. La prueba abre esa copia, compara el documento y conserva un destino preexistente sin sobrescribirlo. Los hashes son comprobaciones de corrupción, no firma ni cifrado. Las ACL NTFS requieren revisión operativa independiente.

## 15. Restauraciones verificadas

La prueba nueva abre aislado un snapshot con WAL y compara usuarios, sesiones y el documento completo con movimientos, cuentas, presupuesto mensual, metas/aportes, deudas/abonos/egresos vinculados, producto e historial de inventario no vacíos. integrity_check y foreign_key_check aprueban. Las suites previas cubren restore por cuenta, identidad/permisos, copias dañadas/ajenas, cancelación/confirmación y recarga PC/móvil.

No se restauraron bases reales ni se reactivaron sesiones históricas expuestas. La reversión prevista es abrir/restaurar la instantánea anterior bajo procedimiento autorizado, no un down destructivo automático ni reemplazar una base abierta.

## 16. Archivos modificados en esta fase

- desktop.html y mobile.html: únicamente carga equivalente del nuevo módulo, sin cambio de markup visual.
- src/domains/personal/personalCommands.js, movementsDomain.js, budgetDomain.js, goalsDomain.js, debtsDomain.js: aritmética y acumulación segura.
- src/domains/business/businessCommands.js y src/invoicing/service.js: guardas de proyección numérica sin pérdida de escala.
- scripts/financial-validation.cjs y tests/server-financial-validation.test.cjs: límite exacto del servidor y rechazo con SQLite intacto.
- eslint.config.cjs: namespace legítimo nuevo; package.json: db:inspect y db:migrations, sin nuevas dependencias.
- README.md, AGENTS.md, docs/ARQUITECTURA.md y docs/ESTRUCTURA_PROYECTO.md: contratos y enlaces nuevos.

Los demás cambios pendientes visibles en Git pertenecían a fase 5 y se conservaron; no se atribuyen todos a esta fase ni se descartaron.

## 17. Archivos creados

- src/domains/shared/decimalMoney.js.
- scripts/persistence/schema-migrations.cjs y diagnostics.cjs.
- scripts/inspect-data.cjs y scripts/migrate-schema.cjs.
- tests/financial-decimals.test.cjs y tests/persistence-integrity.test.cjs.
- docs/BASE_DE_DATOS.md, MODELO_DATOS.md, INTEGRIDAD_FINANCIERA.md, MIGRACIONES.md, RESPALDOS_RECUPERACION.md y AUDITORIA_FASE_6.md.

## 18. Archivos eliminados

Ningún archivo versionado ni base/respaldo real fue eliminado. Las carpetas de fixtures y evidencias se mantienen ignoradas bajo tmp. No se modificaron dependencias externas, código generado directamente, módulos archivados ni la aplicación Qt independiente.

## 19. Pruebas nuevas

**20 casos Node nuevos**: nueve de precisión/escala y resultados PC/móvil con SQLite; once de migración, restricciones, deriva, repetición, orden/retención de recibos, rollback, conexiones, bloqueo, snapshot/recuperación y diagnóstico sin exposición. La regresión existente de API añade el importe decimal sobre el límite y verifica que la base no cambia.

Se fortalecieron pruebas con documentos relacionados no vacíos y retención por propietarios; no se relajaron aserciones previas. Un error de preparación inicial en la nueva prueba NULL (faltaba ejecutar la sentencia preparada) se corrigió ejecutando el SQL, y se verificó el rechazo real, no cambiando el resultado esperado.

## 20. Resultados y comparación

| Control | Inicial | Final observado |
|---|---|---|
| Suite Node completa | 171/171 | **191/191**, 0 fallos, omisiones o cancelaciones |
| test_shared.js / test_dates.js | OK / OK | OK / OK |
| Referencia de navegador | 13 suites aprobadas | **13 suites aprobadas**, con la repetición empresarial final tras proteger las proyecciones de costos/stock |
| Personal real en navegador | PC/compacto/móvil aprobados | Repetido tras los cálculos definitivos: aprobado, con recarga/reinicio y fallo/reintento |
| Precisión personal | 10.075→10.07; acumulación→10.01 | 10.08 y 10.00; persistencia SQLite verificada |
| Costo no representable | Cambio silencioso de último decimal | Rechazo antes de persistir; costo válido a escala 4 conservado |
| Categoría toString | Consumo incorrecto | 0.1 correcto en PC/móvil |
| Migración explícita | Sin registro nuevo | Preparada y probada; no aplicada a base real |
| Recibos | PK + ordenación temporal | Índice preparado; orden y límite por scope verificados |
| Fechas | Suite existente aprobada | Bogotá, UTC y UTC+14: fin de mes/año, bisiestos, inválidas y medianoche local aprobados |
| Calidad | Aprobada | ESLint/Prettier aprobados en la ejecución de cierre |
| Dependencias | Sin cambios de versión | 0 vulnerabilidades conocidas reportadas entre 170 dependencias; no se instalaron nuevas |
| Privados | 20 huellas de referencia | 20 disponibles e idénticos en la comprobación final; 0 privados rastreados |
| Diseño | Paleta/markup de fase 5 | 15/17 huellas exactas; los dos HTML solo añaden el script compartido |

Logs/evidencias ignorados: tmp/persistence-phase6/tests-final.log, quality-final.log, dependency-audit-final.json, final-*.log, timezones-final.log, catalog-before.json, receipt-measurements.json y manifiestos de integridad. Los PASS de navegador no se suman al contador Node. El microensayo de índice no se presenta como una mejora general de rendimiento.

## 21. Riesgos pendientes

Se conservan exposición histórica de respaldos en Git, necesidad de evaluar/revocar sesiones y rotar credenciales afectadas, posible credencial MySQL histórica, HTTPS/proxy operativo, CSP con unsafe-inline, enumeración de registro y cifrado/custodia de bases/copias. No se consideran resueltos por documentarlos ni por tests verdes. Se mantienen el [plan de respuesta](PLAN_RESPUESTA_EXPOSICION.md) y la [política privada](SEGURIDAD_DATOS_PRIVADOS.md).

Diferencias de saldos global/cuentas, historia de deudas/aportes o inventario se informan como review cuando falta una base histórica fiable. El diagnóstico no demuestra fraude ni corrige esos datos. No se consultaron documentos reales para afirmar ausencia de huérfanos/duplicados en producción. La API admite documentos de compatibilidad/importación y conserva validaciones históricas; el diagnóstico estricto puede señalar problemas previamente tolerados que requieren revisión autorizada.

Las normalizaciones empresariales históricas conservan su comportamiento y valores originales de precisión; no se ejecutaron sobre bases reales en esta fase. Cambiar esa política o reparar documentos antiguos exige una migración versionada y una decisión explícita; no se hizo como efecto colateral de la nueva aritmética.

## 22. Limitaciones de SQLite y del diagnóstico

SQLite serializa escrituras y el documento agrega conflictos entre entidades de una misma cuenta. No se implementa sincronización distribuida, reconciliación automática entre dispositivos o acceso multiinstancia sobre un archivo de red. No se certifican todas las combinaciones posibles de documentos, motores de navegador, carga, fallos físicos, Qt/APK o TLS de hosting.

El diagnóstico de lectura usa validación estricta y comprobaciones concretas; devuelve un fallo general por documento, no un inventario exhaustivo de todas las inconsistencias. No informa valores privados ni sirve para autorizar una reparación. Un WAL activo puede requerir auxiliares del motor; por eso las pruebas y el procedimiento usan copias aisladas. No se modificaron los archivos reales para ejecutar integrity_check.

Las fechas de negocio se validan con esFechaISOValida; parseFechaLocal es un parser compatible, no un autorizador de entradas inválidas. No se cambió la interpretación de fecha, moneda o cuentas mediante una reparación histórica silenciosa.

## 23. Preparación para otro motor

La autorización transaccional, CAS, confirmación estado/perfil/recibo, cifras decimales, IDs, fechas e idempotencia son contratos que debe cumplir otro adaptador. SQL/PRAGMA/rowid/VACUUM permanecen privados. Las diferencias de tipos, collation/NULL, restricciones, aislamiento, fechas, NUMERIC y errores están documentadas en [Base de datos](BASE_DE_DATOS.md). No se introdujeron otros motores, interfaces vacías ni un segundo store financiero.

## 24. Acciones futuras que requieren autorización

La migración del esquema real sigue pendiente de autorización separada y ensayo sobre copia consistente: inventario, ACL, respaldo verificable/restaurable, comparación de documentos/relaciones, parada de escritores y reversión. La CLI de fase 6 bloquea su aplicación fuera de tmp. No basta con quitar esa protección para proceder.

No hay reparación contable automática. Cualquier cambio histórico requiere informe privado, semántica aprobada, copia, prueba y autorización. La respuesta a exposición histórica y el cifrado/rotaciones son acciones operativas independientes; no se ejecutaron aquí.

Para revisión local sin publicar:

```powershell
git status --short
git diff --stat
npm run quality
npm test
```

Los comandos administrativos solo se ensayan con bases sintéticas existentes; nunca forzar git add de bases, snapshots, diarios o manifiestos privados.

## 25. Recomendaciones para fase 7 y estado

Acordar primero el objetivo de fase 7. Conservar esta referencia y perfilar cargas representativas sintéticas antes de proponer optimización de JSON, consultas por entidad, paginación o concurrencia. No trasladar esa optimización a esta fase ni reemplazar SQLite sin un caso de uso y un procedimiento autorizado.

**Fase 6 completada dentro del alcance aislado autorizado.** Se conservaron funcionalidades, diseño, separación de dominios, medidas de seguridad y archivos financieros reales. Las 13 suites de navegador, 191 pruebas Node, calidad y controles de datos aprueban. La migración del esquema real sigue pendiente de autorización y no se aplicó. Los cambios permanecen en el árbol de trabajo; no se realizó commit, push ni despliegue y no se comenzó fase 7.
