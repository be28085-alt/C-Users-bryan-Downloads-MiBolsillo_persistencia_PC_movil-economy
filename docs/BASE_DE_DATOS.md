# Base de datos de MiBolsillo

La autoridad del modo autenticado es SQLite del servidor local. Cada cuenta conserva un documento financiero completo en `user_states.raw`; no existe una tabla SQL por cada movimiento o producto. La guía de apertura en DB Browser y las rutas operativas siguen en [SQLite](SQLITE.md), y el diccionario real en [Modelo de datos](MODELO_DATOS.md).

## Conexión y límites

`scripts/backend/sqlite-state-repository.cjs` abre la base privada con node:sqlite, aplica busy_timeout de 5000 ms, WAL y synchronous FULL. En el entorno Node probado las claves foráneas están habilitadas; `openAccounts` además solicita foreign_keys=ON. Las herramientas nuevas de migración lo solicitan antes de su transacción. No se cambió automáticamente el modo de diario ni el archivo real en fase 6.

WAL ya era parte de la aplicación; no habilita escritores paralelos ilimitados. SQLite serializa escrituras; DatabaseSync puede ocupar el hilo durante la espera. El archivo debe estar en almacenamiento local compatible, con permisos sobre su directorio y diarios. No compartir una base WAL mediante unidades de red para simular varios servidores. La optimización general corresponde a otra fase.

La lectura obtiene un sobre autorizado; la escritura es CAS con revisión/contenido esperado dentro de BEGIN IMMEDIATE. Estado, perfil y recibo confirman en una transacción. Un conflicto conserva lo confirmado; no hay rebase silencioso ni fallback a localStorage tras un fallo SQLite. Consulte [integridad financiera](INTEGRIDAD_FINANCIERA.md).

## Diagnóstico y mantenimiento aislados

```powershell
npm run db:inspect -- --db tmp/ensayo/synthetic.sqlite
npm run db:migrations -- --db tmp/ensayo/synthetic.sqlite
```

Las rutas son ejemplos ficticios que deben existir. No hay ruta real predeterminada. El primer comando es lectura y devuelve códigos/conteos, sin registros; el segundo solo planifica. La aplicación explícita está limitada a copias bajo tmp y se explica en [Migraciones](MIGRACIONES.md). No ejecutar estas órdenes contra la base real durante esta fase. No iniciar npm start para preparar pruebas.

Los diagnósticos mantienen una transacción de lectura, query_only y conexión readOnly. Ejecutan quick_check, integrity_check y foreign_key_check; no ejecutan reparaciones, normalizadores ni el servidor. Una base WAL activa puede requerir archivos auxiliares del motor incluso en lectura: preferir una instantánea consistente aislada.

## Evolución futura de motor

Los dominios no conocen SQLite. Repositorios/adaptadores privados encapsulan SQL; las vistas no construyen consultas. Cualquier motor futuro debe preservar propietario de sesión, autorización dentro de la escritura, CAS, estado/perfil/recibo atómicos, conflictos sin pérdida y copia consistente. No se implementaron PostgreSQL/MySQL ni una segunda fuente financiera.

| Diferencia | Requisito de una migración futura |
|---|---|
| Tipos e importes | JSON conserva números y cadenas decimales; seleccionar NUMERIC/unidades mínimas por campo, escala y moneda, con comparación reversible. No convertir a FLOAT financiero. |
| Identificadores | Mantener IDs opacos y referencias del documento; no renumerar facturas ni claves públicas. |
| Concurrencia | Sustituir BEGIN IMMEDIATE/WAL por garantías equivalentes de aislamiento, bloqueo y CAS del motor; probar dos escritores. |
| Fechas | Fechas de negocio AAAA-MM-DD sin conversión UTC; marcas técnicas ISO UTC/epoch con unidad explícita. |
| Restricciones | Probar NULL, CHECK, collation y FK: su semántica no es idéntica entre motores. No trasladar cascadas indiscriminadamente. |
| SQL y errores | Encapsular JSON, UPSERT, rowid, VACUUM, PRAGMA y mensajes/códigos específicos. No usar texto SQL del driver como contrato público. |
| Migraciones y recuperación | Versiones inmutables, ensayo, copia verificada/restaurable, comparación de registros y aprobación antes de producción. |

Referencias: [Node 24, SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html), [claves foráneas](https://www.sqlite.org/foreignkeys.html), [WAL](https://www.sqlite.org/wal.html) y [PRAGMA](https://www.sqlite.org/pragma.html). Los resultados concretos del proyecto están en la [auditoría de fase 6](AUDITORIA_FASE_6.md).

## Códigos de correo optativos

La migración explícita `007-001-email-codes` añade `auth_email_codes` (HMAC, propósito, caducidad, intentos, disponibilidad y vínculo a credencial) y `auth_email_schema` (versión/checksum). No almacena códigos ni contraseñas pendientes en claro. Las tablas son privadas, independientes del JSON financiero; el consumo confirma junto con crear cuenta o cambiar contraseña y revocar sesiones. Se aplicó a la instalación local habitual el 5 de diciembre de 2026 con autorización, respaldo y recuperación verificados; se confirmó la conservación exacta de los datos preexistentes antes y después del reinicio. Ver `VERIFICACION_CORREO.md`.
