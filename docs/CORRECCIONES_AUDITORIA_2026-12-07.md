# Correcciones de la auditoría de negocios — 7 de diciembre de 2026

La [segunda prueba compleja](SEGUNDA_PRUEBA_COMPLEJA_2026-12-07.md) repitió los 92 controles y añadió 16 escenarios, 1.200 operaciones decimales y comprobación directa de 16 bases aisladas, sin reproducir defectos nuevos.

Se corrigieron los dos problemas de cronología documentados en [la auditoría](AUDITORIA_NEGOCIOS_ADVERSARIA_2026-12-07.md), el acceso móvil desactualizado de la suite y el mensaje/espera ante límites de solicitudes. PC y móvil comparten las mismas reglas. Se utilizaron cuentas ficticias y bases aisladas; no se repararon históricos ni se usó la base financiera real como fixture.

## Comportamiento resultante

- Facturación rechaza cobrar hoy un documento con emisión futura, conserva el importe del formulario y no modifica saldo, pagos ni SQLite. El cobro del mismo día sigue permitido y se conserva tras recargar.
- Las anulaciones rechazan fechas anteriores al documento antes de revertir existencias, costos o estado. Incluye producción. El servidor también rechaza pagos y anulaciones con fechas manipuladas, y detecta cambiar la fecha del documento dejando intacto su pago. Históricos con relaciones intactas se conservan; la validación estricta los revisa.
- La prueba empresarial móvil abre Más y luego Gestión o Movimientos; conserva todas sus aserciones y espera la navegación confirmada.
- HTTP 429 muestra cuánto esperar según `Retry-After`, mantiene el formulario y evita nuevas solicitudes prematuras. No reenvía operaciones automáticamente ni desactiva las cuotas. El reintento explícito después del plazo produjo exactamente un gasto confirmado.

## Verificación ejecutada

| Verificación | Resultado | Evidencia local ignorada por Git |
| --- | --- | --- |
| `npm test` | 275/275; núcleo compartido y fechas aprobados | `tmp/correcciones-completo.log` |
| `npm run quality` | ESLint y Prettier aprobados | `tmp/correcciones-quality-final.log` |
| `npm run quality:metrics` | Métricas generadas sin errores de análisis | `tmp/correcciones-metricas.json` |
| `npm run test:browser` | Todas las suites aprobadas, PC y móvil; matrices de 320–1920 px | `tmp/correcciones-navegador.log` |
| Ensayo adversario de dominio | 54/54 | `tmp/negocios-adversarios-domain-TkFTxn/resultados.json` |
| Ensayo adversario con SQLite aislado | 36/36 | `tmp/negocios-adversarios-browser-zkLcPO/resultados.json` |
| Reproducción por formularios | 2/2 | `tmp/negocios-adversarios-browser-tvZykQ/resultados.json` |
| Regresión permanente de fechas y recuperación | PC y móvil, recarga SQLite y ausencia de duplicados aprobadas | `tmp/business-recovery-14YfkV/` |

Las regresiones permanentes están en `tests/business-chronology.test.cjs`, `tests/rate-limit-client.test.cjs`, `tests/invoicing.test.cjs`, `tests/server-financial-validation.test.cjs` y `tests/business-recovery.browser.cjs`. Esta última forma parte de `npm run test:browser`, ya ejecutado por CI.

## APK de pruebas

`dist/apk/MiBolsillo-corregido-20261207.apk`: compilación Gradle aprobada, firma Android Studio verificada y recursos revisados dentro del ZIP, incluidos los guardas de fechas, la espera HTTP 429 y el origen HTTPS temporal actual. SHA-256 `0fafc63989dead805d1c9635b61ef29f14f3e321d8e12714a9372e5f042fdd10`; tamaño 4.667.114 bytes.

El servidor de pruebas reutiliza exclusivamente la base ficticia de la sesión Android anterior. HTTPS respondió 200 en opciones de acceso y 401 al solicitar almacenamiento sin sesión. El PC y el túnel deben permanecer encendidos. Esta APK no fue instalada ni repetida en Android en esta entrega; la evidencia de interfaz y persistencia anterior del emulador no sustituye esa aceptación. SMTP real, Android físico y despliegue productivo permanecen fuera de esta corrección. El rendimiento masivo sigue siendo una observación pendiente de medición específica, sin cambio de arquitectura.
