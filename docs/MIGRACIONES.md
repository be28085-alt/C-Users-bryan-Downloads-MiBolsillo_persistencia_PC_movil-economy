# Migraciones de persistencia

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

**No se aplicó ninguna migración a producción.** El comando de esta fase bloquea esa aplicación. Para una intervención real futura se requiere: autorización expresa, inventario/ACL, respaldo consistente privado, integrity/FK checks, ensayo de restauración, prueba sobre copia, comparación de documentos/usuarios/sesiones/relaciones, parada controlada, plan de reversión y aprobación del procedimiento. No basta con quitar la comprobación de ruta.

El índice se justifica por EXPLAIN QUERY PLAN y conservación exacta del orden de recibos incluso con fechas empatadas. No se indexaron todas las entidades JSON ni se hizo optimización general de fase 7. Los triggers no sustituyen el validador, la autorización o una revisión contable.
