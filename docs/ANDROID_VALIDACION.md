# Evidencia de preparación Android — 3 de diciembre de 2026

## Alcance real

No API pública/hosting confirmado, Java, SDK o dispositivo disponibles. No APK/AAB generado. No se intervinieron producción ni datos reales. Objetivo teléfono con datos móviles y PC apagado: **pendiente**. Recuperación de contraseña olvidada y eliminación de cuenta siguen pendientes; no hay implementación simulada presentada como funcional.

## Pruebas ejecutadas

- Referencia antes de los cambios: `node --test tests/*.test.cjs`, 229/229 aprobadas (`tmp/android-baseline.log`).
- Suite final: `node --test tests/*.test.cjs`, **232/232 aprobadas**; resultados en `tmp/android-tests.log`. Incluye CORS/cookies/CSRF y empaquetado remoto, seguridad, aislamiento, SQLite y restauración con datos sintéticos.
- `node test_shared.js`: OK. `node test_dates.js`: OK.
- `npm run quality`: ESLint y formato aprobados (`tmp/android-quality.log`). `npm run quality:metrics`: diagnóstico en `tmp/android-metrics.log`; sin supresiones globales.
- `npm run android:sync`: empaquetado real y Capacitor aprobados. Sin URL real el paquete advierte que el acceso no está operativo. Prueba adicional genera configuración con origen ficticio HTTPS, conserva fuentes y rechaza URLs ausentes/inseguras antes de tocar la salida.
- `android/gradlew.bat -p android assembleDebug`: bloqueado por `JAVA_HOME is not set and no java command could be found`. No se generó APK ni se probó instalación/actualización.
- `node tests/android-api.browser.cjs`: aprobado en Chromium con rutas HTTPS simuladas hacia backend local real y SQLite temporal. Registro, login/logout, cookie HttpOnly/Secure restaurada al recrear contexto, ingreso 50.000 COP, dos respuestas perdidas tras COMMIT y recuperación con la misma clave de formulario sin duplicación; misma cuenta/saldo desde la web y segunda cuenta vacía. Evidencia: `tmp/android-remote-browser-YzjZns/remote-restored.png`. No prueba TLS de hosting, Internet real ni Android WebView. La restauración de cookies en el fixture usa storageState en memoria y no representa persistencia Android probada.
- `node tests/account-access.browser.cjs`: aprobado a 1366 y 390 px, registro/login/logout, aislamiento y movimientos tras reiniciar servicio; evidencia en `tmp/account-access-ygrAnS`.
- `node tests/personal-flows.browser.cjs`: escritorio aprobado; se detuvo en la variante compacta en `tests/personal-flows.browser.cjs:105`, comprobación visual de fondo transparente del icono inactivo del menú inferior. La aserción permanece intacta; no se afirma regresión visual completa ni se atribuye una causa sin verificar. No llegó a ejecutar la variante móvil de esa suite.

## Pendientes externos

1. Obtener origen HTTPS y topología/volumen persistente del hosting de pruebas. Verificar reinicio y redespliegue y ensayar recuperación con copia aislada antes de autorizar producción.
2. Configurar JDK/SDK, generar APK, instalar y ejecutar la matriz de `ANDROID.md` con datos móviles. Probar cierre forzado y actualización con misma firma, incluyendo descargas, sesión e integridad.
3. Completar recuperación de contraseña, eliminación, privacidad, ficha y pruebas Play. Toda publicación y migración de información real requiere autorización explícita.

No se declara cumplido el primer objetivo hasta completar el punto 2 contra la API accesible por Internet. Los comandos exactos de PowerShell y la guía de AAB/firma/canal interno están en `ANDROID.md`.

## Archivos de esta intervención

Se respetaron los cambios previos presentes en el repositorio. En esta intervención se añadieron o editaron:

- Transporte y consumidores: `src/utils/apiEnvironment.js`, `src/utils/apiClient.js`, `index.html`, `desktop.html`, `mobile.html`, `src/storage/sqliteBackend.js`, `src/ui/shared/authGuard.js`, `src/ui/shared/accountAccess.js`, `src/ui/shared/accountSession.js`, `src/ui/shared/backupControls.js`.
- Backend: `scripts/backend/android-origin.cjs`, `scripts/security-policy.cjs`, `scripts/serve-sqlite.cjs`, `scripts/auth-store.cjs`.
- Android y herramientas: `scripts/build-android-web.cjs`, `capacitor.config.json`, `android/app/src/main/java/com/mibolsillo/app/MainActivity.java`, `android/app/src/main/AndroidManifest.xml`, `package.json`, `.env.example`, `.gitignore`. Los Gradle se inspeccionaron y se conservaron.
- Pruebas: `tests/android-api.test.cjs`, `tests/android-api.browser.cjs`, `tests/android-package.test.cjs`.
- Documentación: `docs/ANDROID.md`, `docs/ANDROID_VALIDACION.md`, `docs/ARQUITECTURA.md`, `docs/ESTRUCTURA_PROYECTO.md`.
- Salidas regeneradas mediante empaquetador/Capacitor: `dist/android-web/` y recursos Android generados (ignorados); sin edición manual.
