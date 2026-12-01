# Requisitos de despliegue y rendimiento

No se modificó hosting ni se desplegó en fase 7. Verificar que el plan contratado permita Node compatible con Argon2/SQLite, proceso persistente, disco local privado y persistente, backups, límites y proxy TLS. No se verificó un plan Hostinger ni se asume que un hosting compartido PHP ejecute esta aplicación. Confirmar capacidades contractuales antes de recomendar recursos concretos.

Producción mantiene el servidor en loopback detrás de proxy HTTPS autorizado, origen correcto, cookies Secure y guardas existentes. Preservar SQLite/WAL/FULL y busy_timeout; no usar synchronous=OFF. Supervisar memoria, colas, disco y recuperación antes de dimensionar CPU/RAM con carga representativa. No publicar database/, respaldos, auditoría, scripts administrativos o métricas internas.

La compresión incorporada aplica a JS/CSS públicos con negociación y Vary, conservando no-store. Un proxy puede comprimir esos recursos si se configura sin doble codificación; no cachear HTML autenticado, API ni bootstrap con credenciales en una CDN. No se habilitaron cachés privadas públicas ni service workers.

Antes de publicar: autorización, copia restaurable, pruebas de sesión/CSRF/aislamiento, TLS/firewall, prueba sostenida representativa y plan de rollback. Exposición histórica, revocación/rotación, CSP inline, enumeración y cifrado siguen pendientes. No se efectuaron esas acciones ni se comenzó fase 8.
