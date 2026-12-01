# Escalabilidad observada y límites

SQLite sigue siendo el motor. Un usuario registrado no equivale a activo, concurrente o escritor. El ensayo administra 10000 cuentas ficticias, pero eso no prueba 10000 conexiones ni capacidad de Argon2 para esa carga. Los escenarios HTTP distinguen workers sobre la misma cuenta de sesiones distintas.

El documento JSON sigue siendo agregado transaccional por cuenta: lectura completa, serialización, validación, clonación y conflicto optimista limitan su crecimiento. La mejora de indicadores no elimina esos costos ni justifica renderizar 100000 filas. No se agregó paginación visible ni se normalizó el modelo sin autorización. El tamaño máximo de estado y las cuotas se mantienen.

Migrar o escalar horizontalmente debe decidirse por p95/p99 sostenidos, esperas/busy, escrituras simultáneas, tamaño/latencia de documentos, tiempo de backup/restore, necesidades de replicación/HA y varios servidores, no por un número arbitrario de usuarios. No montar un archivo WAL compartido en red entre instancias. Una migración futura debe conservar CAS, autorización, recibo/estado/perfil atómicos, decimales e IDs históricos.

Se mantienen las limitaciones y riesgos operativos de fases 3 y 6. No se certifica capacidad máxima de producción con estos ensayos locales. Consultar la auditoría para los controles pendientes y resultados efectivamente ejecutados.
