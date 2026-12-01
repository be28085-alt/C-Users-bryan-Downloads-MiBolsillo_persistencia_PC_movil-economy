# Pruebas de carga y reproducción

Ejecutar desde la raíz, con dependencias existentes; todos los resultados son privados/temporales bajo tmp, sin datos reales. No proporcionar URL de producción: los generadores crean localhost en puerto efímero con dbPath explícita.

```powershell
npm run perf:volume -- tmp/performance-phase7/volume-repeat.json
npm run perf:load -- tmp/performance-phase7/load-repeat.json
npm run perf:multiuser -- tmp/performance-phase7/multiuser-repeat.json
npm run perf:stability -- tmp/performance-phase7/stability-repeat.json
npm run perf:browser -- tmp/performance-phase7/browser-repeat.json
```

Browser requiere Playwright/Chromium ya disponible mediante PLAYWRIGHT_MODULE y PLAYWRIGHT_BROWSERS_PATH; no descarga dependencias automáticamente. El modo --baseline usa la copia de workspaceMetrics.js conservada en tmp/performance-phase7 para comparar esa versión; no restaura fuentes del proyecto. Los JSON iniciales conservan la referencia de servidor sin compresión. Para comparar otra versión completa, usar una copia de código aislada y el mismo protocolo, nunca sobrescribir el árbol pendiente.

Volume: 100,1000,10000,50000,100000 compras, tres repeticiones, proveedores y pendientes según definición en Rendimiento. Mide tiempo, CPU, delta heap (incluye ruido GC), bytes de modelo y hash del resultado. No mide escritura de ese documento, búsqueda/paginación DOM o todas las entidades posibles.

Load: 1,5,10,25,50,100 workers sobre una cuenta; tres tandas de lectura y tres escrituras con la misma revisión por tanda. Un único commit gana cada tanda, el resto 409; 429 no se disfraza como capacidad útil. Guarda media/mediana/p95/p99, RPS, CPU/memoria conjunta de cliente+servidor y conteos; muestras cortas no sostienen un p99 de producción. La versión inicial del generador abortó por conexiones fetch sin límite; se corrigió el cliente con Agent acotado y se repitieron las dos mediciones válidas. No se cambió el límite del servidor.

Multiuser: sesiones reales separadas preparadas por el repositorio para fixture, no admisión masiva por API. Usa HTTP normal y comprueba identidad y que SQLite concilie exactamente con las escrituras HTTP confirmadas por cuenta. A 100 usuarios se confirmaron 299 escrituras y hubo un 429, registrado como rechazo, no como escritura perdida ni éxito. No publicar cookies, claves o datos del fixture en métricas. El resultado y cualquier fallo deben revisarse antes de afirmar capacidad.

Estabilidad: 60 segundos de una cuenta lectora, cada 250 ms, más población administrativa ficticia de 100,1000,5000,10000 cuentas. Se reutiliza un hash SOLO en esa población sintética para evitar confundir costo de creación con consultas; no representa credenciales reales ni logins simultáneos. Se guardan tamaño, CPU, memoria, estados e integridad; mide snapshot, no latencia completa de restauración. No es una prueba prolongada de horas.

No se desactivan cuotas, CSRF, validación, Argon2, autorización ni durabilidad. Otros controles de concurrencia, rollback, respuesta perdida, restore y aislamiento se cubren en las suites funcionales existentes. Las pruebas no deben ejecutarse junto a cargas ajenas si se busca comparar CPU/tiempos con precisión.

La primera versión del ensayo multiusuario exigía tres commits aun con un 429 legítimo; se corrigió para comprobar confirmaciones reales y conservar el rechazo en el informe. La cuota publicApi=600 por IP/minuto incluye el login: 300 lecturas + 300 escrituras + login producen 601 solicitudes y un 429 esperado. No se aumentó la cuota.
