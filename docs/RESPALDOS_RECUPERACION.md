# Respaldos y recuperación

La política vigente de carpetas privadas, permisos, retención, cifrado y respuesta a exposición permanece en [Seguridad de datos privados](SEGURIDAD_DATOS_PRIVADOS.md). Esta guía complementa el ensayo técnico de fase 6; no cambia la retención ni borra copias reales.

El servicio usa VACUUM INTO y verifica la instantánea antes de publicarla: incluye páginas confirmadas aunque haya WAL. No copiar solamente el archivo principal de una base abierta. Las copias completas contienen usuarios, hashes, sesiones y todos los estados; los JSON por cuenta contienen finanzas e identidad y llevan checksum. La API exige sesión propietaria; restaurar requiere CSRF, confirmación y revisión vigente, y conserva identidad/permisos actuales.

Se mantienen 7 snapshots completos, 30 JSON por cuenta y el intervalo existente de 24 horas mientras funciona el servidor. El checksum detecta corrupción, no autentica al autor ni cifra la copia. Los modos 0600/0700 de archivos/carpetas nuevas no sustituyen ACL NTFS. No se cambiaron ACL reales ni se activó cifrado automáticamente.

## Ensayo de recuperación en una copia

1. Crear una base sintética o una copia consistente específicamente autorizada en un entorno privado aislado. Durante esta fase solo se usaron datos ficticios.
2. Generar la instantánea con el mecanismo existente y conservar la fuente y sus diarios. No sobrescribir el destino: la reserva es exclusiva.
3. Abrir la instantánea en otra ruta con readOnly; ejecutar integrity_check y foreign_key_check. No confundir integridad física con exactitud contable.
4. Comparar tablas de usuarios/sesiones y documentos completos; verificar movimientos, presupuestos, deudas/abonos, metas, negocio y referencias mediante sus validadores. No incluir sus valores en informes públicos.
5. Abrir la copia restaurada con el entorno de pruebas y comprobar cálculos, aislamiento, guardado, recarga y reinicio. Nunca reemplazar la base real para demostrar una restauración.
6. Registrar resultados y huellas en una ubicación privada, junto a la versión de código/esquema y el plan de recuperación. Mantener una copia externa protegida y claves separadas si se aprueba cifrado.

Las pruebas nuevas verifican snapshot con WAL, igualdad de usuarios/sesiones y del documento confirmado, integridad y destino existente conservado. Las suites anteriores siguen comprobando restore JSON por cuenta, copias dañadas/ajenas, revisión, perfil/permisos y recarga en PC/móvil. No se restauraron cuentas reales ni se reactivaron sesiones expuestas.

El diagnóstico y la herramienta de migración no borran ni reparan datos. Un respaldo de una fuente con inconsistencias lógicas puede ser útil para recuperarla: no borrar la única evidencia ni presentar quick_check como reconciliación completa. Antes de restaurar historia real, aprobar las diferencias y el efecto sobre sesiones, permisos y recibos idempotentes.

Los archivos SQLite, WAL/SHM, backups, auditoría y claves siguen excluidos de Git/HTTP. Esta protección depende del servidor de MiBolsillo; otro servidor estático no hereda su lista pública. Exposición histórica, rotación/revocación, HTTPS, CSP, enumeración y cifrado continúan pendientes, no resueltos por esta documentación.

Referencia del mecanismo consistente: [VACUUM INTO de SQLite](https://www.sqlite.org/lang_vacuum.html#vacuum_with_an_into_clause).
