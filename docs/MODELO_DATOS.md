# Modelo de datos real

La referencia se obtuvo del código y del catálogo de una base sintética creada por el servidor actual, sin abrir la base financiera real. Las instalaciones históricas pueden requerir diagnóstico autorizado sobre una copia para confirmar su versión exacta. SQLite usa tablas relacionales para identidad/metadatos y documentos JSON para las finanzas.

```mermaid
erDiagram
    auth_users ||--o{ auth_sessions : user_id
    auth_users ||--o| user_states : user_id
    auth_sessions ||--o| auth_session_activity : token_hash
    auth_users ||--o{ account_imports : "opcional user_id"
```

Los recibos tienen un scope lógico como `user:<id>` o `legacy`; no tienen FK SQL al usuario. `app_state` y `backup_meta` son de instalación. `persistence_migrations` solo aparece al aplicar la migración administrativa nueva. `account_imports` solo aparece al ejecutar la herramienta histórica de importación; no es parte de una cuenta recién creada.

## Diccionario SQL

| Tabla | Columnas y restricciones reales |
|---|---|
| app_state | id INTEGER PRIMARY KEY CHECK(id=1); raw TEXT NOT NULL con json_valid y json_type(data) IS object; updated_at TEXT NOT NULL con strftime UTC por defecto. |
| auth_users | id INTEGER PRIMARY KEY; nombre TEXT NOT NULL; email TEXT COLLATE NOCASE NOT NULL UNIQUE; password_algorithm TEXT NOT NULL CHECK(argon2id); password_salt y password_hash BLOB NOT NULL; created_at INTEGER NOT NULL, epoch ms. |
| auth_sessions | token_hash TEXT PRIMARY KEY; user_id INTEGER NOT NULL REFERENCES auth_users(id); csrf_token TEXT NOT NULL; expires_at INTEGER NOT NULL, epoch ms. No ON DELETE CASCADE de usuario. |
| auth_session_activity | token_hash TEXT PRIMARY KEY REFERENCES auth_sessions(token_hash) ON DELETE CASCADE; last_seen INTEGER NOT NULL, epoch ms. La cascada solo retira metadatos de sesión. |
| user_states | user_id INTEGER PRIMARY KEY REFERENCES auth_users(id); raw TEXT NOT NULL con CHECK JSON; updated_at TEXT NOT NULL, UTC por defecto. No cascada financiera. El CHECK histórico permite NULL lógico si falta data; los triggers preparados corrigen esa defensa en profundidad. |
| storage_receipts | scope TEXT NOT NULL, operation_id TEXT NOT NULL, request_hash TEXT NOT NULL, created_at INTEGER NOT NULL; PRIMARY KEY(scope,operation_id). Tabla con rowid; retención de hasta 5000 recibos por scope. |
| backup_meta | id INTEGER PRIMARY KEY CHECK(id=1); instance_id TEXT NOT NULL, identidad de instalación para respaldos. |
| account_imports, opcional | source_hash TEXT PRIMARY KEY; user_id INTEGER NOT NULL REFERENCES auth_users(id); imported_at INTEGER NOT NULL. Evita reasignar dos veces una fuente importada. |
| persistence_migrations, preparada | id TEXT PRIMARY KEY NOT NULL; checksum TEXT NOT NULL; applied_at TEXT NOT NULL. No creada en producción por esta fase. |

Se conserva el esquema histórico, incluso matices como PK TEXT sin NOT NULL explícito en tablas antiguas; la aplicación valida las claves. No se reconstruyeron tablas para endurecer tipos ni se convirtieron importes reales.

## Índices y consultas

El acceso por cuenta usa la PK de user_states. Login usa el índice UNIQUE de email; la sesión usa su token_hash y el índice auth_sessions_user(user_id). Los recibos usan su PK compuesta. La migración preparada añade storage_receipts_retention(scope,created_at): EXPLAIN QUERY PLAN elimina la ordenación temporal al pedir ORDER BY created_at DESC,rowid DESC. No se indexan fechas/categorías/productos como si fueran columnas: actualmente están dentro de JSON y sus filtros/reportes corren sobre el documento.

Las vistas vista_* usan json_each sobre app_state y exponen colecciones históricas y facturación/bitácora. No son un acceso autorizado por cuenta ni una fuente distinta del documento; la API no expone consultas SQL arbitrarias. No se añadieron índices redundantes a PK/UNIQUE.

## Documento financiero

El sobre contiene version, revision, updatedAt, updatedBy y data. Datos personales: usuario, saldoInicial, movimientos, cuentas, presupuestosPorPeriodo/limitesCategorias, metas, aportesMetas, deudas y abonosDeudas. Datos empresariales: negocios, productos, proveedores, clientes, empleados, compras, ventas, ingresos/gastos, pagos, inventario, fórmulas, producciones, devoluciones, businessLedger y facturacion.

Las relaciones entre registros usan IDs del mismo documento: abono→deuda/egreso/cuenta; aporte→meta; pago→venta/compra/gasto/empleado; movimiento de inventario→producto; fórmula/producción→productos; documento simulado→venta/cliente. No son FK SQL. El validador y los esquemas compartidos verifican IDs, duplicación, referencias, negocio, cantidades y documentos; la autorización se vuelve a ejecutar dentro de la transacción.

```mermaid
flowchart LR
    Cuenta[Cuenta autenticada] --> Documento[user_states.raw]
    Documento --> Personal[Movimientos, presupuesto, metas y deudas]
    Documento --> Negocio[Inventario, compras, ventas y pagos]
    Deuda[Deuda] --> Abono[Abono]
    Abono --> Egreso[Egreso personal vinculado]
    Venta[Venta / documento simulado] --> Existencias[Movimiento de inventario]
    Venta --> Cartera[Pago y saldo empresarial]
```

El documento facilita atomicidad y compatibilidad; sus límites son lectura/escritura por agregado, validación en aplicación, conflictos entre ediciones de la misma cuenta y menor capacidad de indexar entidades. No se normalizó el esquema ni se eliminó el historial. Consulte [garantías y límites financieros](INTEGRIDAD_FINANCIERA.md).


## Ampliación compatible de Receta

`ordenesProduccion` añade órdenes con receta, cantidad, fecha, estado, consumos reales opcionales, mano de obra, adicionales, estimación inicial y lote vinculado. Es una colección opcional del agregado JSON, vacía cuando no existía; no es una nueva tabla SQL.

Las recetas con `productionCostVersion: 1` añaden referencia/categoría/unidad/tiempo, mano de obra, adicionales, precio y costo de referencia al guardar. Los lotes nuevos guardan `formulaSnapshot`, `costSnapshot`, `inventorySnapshot` e `inventoryAfterSnapshot`. Los datos de lotes anteriores no se reconstruyen ni recalculan automáticamente.

Las obligaciones son `gastosNegocio` con `esCostoProduccion: true`, `produccionId` y trabajador/empleado opcional; cada costo no nulo referencia su obligación y usa `pagosGasto` para abonos. Se capitalizan en inventario y no se duplican en gasto operativo ni en `pagosEmpleado`. El producto conserva `historialPrecios` de las modificaciones confirmadas.

Las validaciones preservan el mismo negocio, concilian cantidades/costos y obligaciones y mantienen inmutables las copias históricas de lotes nuevos. El archivo anterior conserva ahora las referencias de órdenes y mano de obra. Consulte [el informe técnico](AMPLIACION_RECETA.md).


## Plan personal opcional por mes

`planesCategorias` es un diccionario por AAAA-MM con categorías (ID estable, nombre, límite COP), categorías retiradas para conservar sus nombres históricos y opción de sumar límites al presupuesto. `presupuestosPorPeriodo[mes].planCategorias` conserva la copia aplicable de ese mes, junto a los límites y presupuesto existentes. Se crea solo por configuración del usuario o al entrar/registrar en un mes nuevo que tenga plantilla aplicable; no requiere tablas SQL ni modifica movimientos históricos.

El retiro/renombrado de categorías conserva los IDs de gastos anteriores. La validación cliente/servidor comprueba período, tamaño, IDs y nombres, importes finitos y precisión de dos decimales. Los filtros temporales no se almacenan en el documento financiero.
