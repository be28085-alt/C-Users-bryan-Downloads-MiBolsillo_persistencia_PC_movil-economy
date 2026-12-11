# Migraciones de persistencia

## Fase 1 de evolución comercial — campos JSON compatibles

No se cambió el esquema SQL ni `user_version` para productos/servicios/ventas mixtas. Los nuevos campos optativos viven en el documento existente por cuenta: `catalogVersion: 1` en elementos del catálogo y `commercialVersion: 1` en ventas nuevas. Tipos anteriores e IDs se conservan. La lectura no convierte ni reescribe registros históricos; la edición explícita de un elemento puede añadir los campos compatibles, bajo validación de su tipo e historial. Los servicios requieren una versión nueva del cliente y servidor: no prometer su edición en clientes antiguos.

Antes de implementar se respaldaron fuentes/pruebas/documentación, con huellas, en la ruta indicada por `tmp/fase1-respaldo-actual.txt`. No hubo una intervención en la base financiera real. La reversión de fuentes es selectiva y exige revisar cambios posteriores. Si ya existen servicios o ventas mixtas reales, conservar exportación y respaldo consistente y revisar compatibilidad antes de volver a una versión anterior; no borrar ni reclasificar operaciones para permitir el retroceso. El [informe de Fase 1](FASE_1_EVOLUCION_2026-12-08.md) delimita la aceptación y la prueba sobre datos aislados.

## Migraciones previas

Las migraciones históricas se conservan: user_version 1 prepara app_state; user_version 2 añade cuentas, sesiones y estados; tablas posteriores de actividad, recibos, respaldos e importación se crean de forma aditiva. Las migraciones del documento cliente son distintas del esquema SQLite y permanecen en sus módulos actuales. No se modificaron versiones históricas ya aplicadas.

La fase 6 prepara `006-001-document-integrity` en `scripts/persistence/schema-migrations.cjs`. Añade dos triggers para exigir que data sea objeto al insertar/actualizar user_states, un índice de retención de recibos y persistence_migrations(id, checksum, applied_at). El CHECK histórico tenía una comparación que puede resultar NULL y aceptar un sobre sin data; la API ya rechaza ese formato. Los triggers no reescriben registros y no se creó una cascada financiera.

## Ejecución explícita y aislada

```powershell
npm run db:migrations -- --db tmp/ensayo/synthetic.sqlite
npm run db:migrations -- --db tmp/ensayo/synthetic.sqlite --apply
npm run db:inspect -- --db tmp/ensayo/synthetic.sqlite
```

Las rutas son ejemplos sintéticos, no órdenes para crear/copiar datos reales. Sin --apply solo se lee el plan. La aplicación exige un archivo existente cuya ruta canónica esté dentro del tmp del proyecto; rechaza escapes por symlink/junction y hardlinks compartidos. No tiene una ruta real predeterminada. La aplicación habitual no importa este módulo ni ejecuta esta migración.

Antes de aplicar, la CLI crea un VACUUM INTO privado, comprueba integrity_check y devuelve nombre local y SHA-256 de la copia. No sustituye una copia anterior. Se debe ensayar la recuperación y detener otros escritores de la copia antes de migrar. No son mecanismos de cifrado ni firma.

La migración solicita foreign_keys y busy_timeout antes de BEGIN IMMEDIATE, valida integridad y sobres previos, y confirma DDL/registro juntos. Documentos inválidos, checksum diferente, objetos sin registro o deriva del esquema detienen el proceso sin reparar historia. Aplicarla de nuevo reconoce su registro y no crea otra copia/migración. Se conserva user_version=2 para compatibilidad con el servidor existente; las migraciones futuras se registran aparte.

## Reversión y producción

No hay una migración down destructiva automática. Sobre una copia aislada, cerrar escritores y volver a abrir la instantánea previa en otra ruta permite comparar/restaurar el estado original. Nunca reemplazar una base abierta ni conservar sus WAL/SHM junto a un archivo principal de otra versión. Las pruebas verifican rollback de DDL/registro y apertura íntegra del snapshot previo.

El comando de fase 6 bloquea la aplicación a producción. Para una intervención real se requiere: autorización expresa, inventario/ACL, respaldo consistente privado, integrity/FK checks, ensayo de restauración, prueba sobre copia, comparación de documentos/usuarios/sesiones/relaciones, parada controlada, plan de reversión y aprobación del procedimiento. No basta con quitar la comprobación de ruta.

El índice se justifica por EXPLAIN QUERY PLAN y conservación exacta del orden de recibos incluso con fechas empatadas. No se indexaron todas las entidades JSON ni se hizo optimización general de fase 7. Los triggers no sustituyen el validador, la autorización o una revisión contable.

## 007-001: códigos de correo

El selector explícito `--email-codes` del CLI prepara las tablas privadas `auth_email_codes` y `auth_email_schema` con versión/checksum separados. Conserva la transacción, snapshot y restricción a copias aisladas; no se aplica desde el servidor ni convierte datos históricos. Ver [VERIFICACION_CORREO.md](VERIFICACION_CORREO.md).

El 5 de diciembre de 2026 se aplicó 007-001 a la instalación local habitual con autorización expresa del usuario. La herramienta administrativa separada `scripts/activate-email-schema.cjs` conserva el modo de solo lectura por defecto y requiere `--db` y `--apply` para intervenir. Antes del COMMIT verifica respaldo, ensayo y recuperación, integridad/FK y una huella de todas las tablas, valores, objetos de esquema preexistentes y user_version. La validación dentro de la transacción provoca rollback ante un cambio inesperado. El servidor nunca la importa; el CLI anterior conserva sus límites. No se cambió el histórico financiero ni se aplicó 006-001 por esta activación.
