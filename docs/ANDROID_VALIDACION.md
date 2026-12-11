# Evidencia de preparación Android

## Teléfono físico — 8 de diciembre de 2026

APK de la Fase 1 compilada e instalada mediante actualización sobre Motorola edge 50 fusion, conservando firma y datos. Se ejecutaron 20 grupos funcionales aprobados y se confirmaron cuatro descargas canceladas (JSON/CSV/XML/PDF, sin archivos en Descargas). Registro, SQLite del servidor, finanzas personales, tres negocios, servicios/mixta, recuperación HTTP 503, restauración y cierre/reapertura fueron comprobados en el WebView del dispositivo. Esto no certifica todas las opciones; correo real y otras condiciones continúan pendientes. Véase [informe físico completo](PRUEBAS_TELEFONO_2026-12-08.md) para alcance, evidencia, incidencias del arnés y hallazgos.

## Correcciones de negocios — 7 de diciembre de 2026

- Nueva APK `dist/apk/MiBolsillo-corregido-20261207.apk`, 4.667.114 bytes, SHA-256 `0fafc63989dead805d1c9635b61ef29f14f3e321d8e12714a9372e5f042fdd10`. Gradle aprobado en 1 min 47 s; certificado de depuración de Android Studio verificado. Se comprobaron dentro del ZIP el origen temporal vigente y los cambios de cronología y HTTP 429.
- Servidor/túnel reiniciados conservando exclusivamente la base ficticia de la sesión de pruebas. HTTPS: opciones de acceso 200, almacenamiento sin sesión 401. El origen vigente queda en el marcador local ignorado `tmp/android-device-current.json`; la APK depende del PC encendido.
- Pruebas web en PC/móvil y SQLite aislado aprobadas: 275 pruebas generales, 92 comprobaciones adversarias y todas las suites de `test:browser`. Véase [detalle de correcciones](CORRECCIONES_AUDITORIA_2026-12-07.md).
- Esta actualización quedó preparada, sin instalar ni ejecutar de nuevo en Android. Para actualizar la instalación anterior del emulador, usar la APK indicada con la misma firma y sin desinstalar. Sigue pendiente la aceptación en teléfono físico y el correo real.

## Interfaz y apertura centrada — 6 de diciembre de 2026

- Inicio personal: acciones breves en lugar del párrafo de bienvenida guiada. En diseño compacto se conservan los encabezados accesibles sin repetirlos visualmente; el estado de guardado normal no ocupa espacio. Guardado pendiente y errores siguen visibles.
- Navegación inferior: «Más» con icono + en el centro, tanto en la entrada adaptable como en los menús de la entrada móvil. Registrar y las demás secciones siguen disponibles en el menú; Gestión del negocio conserva acceso por sus opciones.
- Filtros personales con campos y acciones separados; se retiró la dependencia del toolbar empresarial. Se corrigió el crecimiento vertical producido por `flex-basis` en columna. Botones normales y fechas adaptables en ambas entradas, exportación CSV conservada.
- `node tests/adaptive-entry.browser.cjs`: aprobado, entradas autenticadas, anchos 320–1920 px, posición central de Más, altura de controles, borrador, navegación y recarga SQLite. Evidencia en `tmp/responsive-live-UgqEs5/`. Las pruebas esperan la confirmación de la navegación y abren Inicio explícitamente cuando comparten una cuenta que restaura Inventario.
- `node tests/usability.browser.cjs`: aprobado en PC, compacto y móvil; foco, validación, bloqueo durante guardado y recarga. `node tests/personal-planning.browser.cjs`: aprobado en PC/móvil, filtros semanales, exportación y conservación de resultados. `npm test`: 263/263 más pruebas compartidas y de fechas; `npm run quality` aprobado y métricas sin errores de análisis. Todo con datos ficticios y bases aisladas.
- APK final `dist/apk/MiBolsillo-interfaz-final-20261206.apk`, 4.658.922 bytes, SHA-256 `9189c8ec15e304d9e09038c1db7d57b5644e3c0ec2f09311ba50f42e1a058161`. Firma y origen HTTPS comprobados dentro del archivo después de terminar las pruebas que regeneran el empaquetado; instalación con `-r` sin desinstalar. Gradle: **BUILD SUCCESSFUL**, 41 s, 93 tareas.
- `tmp/android-ui-verify.cjs`: aprobado en el WebView Android del emulador. Capturas de Inicio, Metas, Movimientos y Ventas en `tmp/android-setup/interfaz-*.png`; verifica títulos compactos, ausencia del estado normal repetido, cuatro modalidades de fechas, controles dentro de la pantalla y Más centrado. Cuenta ficticia conservada, un movimiento y saldo 50.000 COP. `tmp/android-emulator-resume.cjs` también aprobó el cierre forzado y la reapertura con sesión y última pantalla.
- Centrado de la ventana en la laptop: 1920 × 1080, Windows 125 %, escala del emulador 0,25, posición lógica 606/116. Se comprobó al reabrir; la ventana del teléfono y su barra lateral quedan completas. API 37 restablece el INI al cerrar: el iniciador `scripts/start-android-centered.cjs` reaplica la posición antes de arrancar. `npm run android:preview` y Gradle `previewCentered` aprobados. La configuración **MiBolsillo centrado** quedó seleccionada y se ejecutó con ▶ en Android Studio: **BUILD SUCCESSFUL in 6s**, aplicación abierta. No se modificó la política de scripts de Windows ni se intervino en datos reales.

## Reanudación — 6 de diciembre de 2026

- Se reabrió el proyecto `android/` en Android Studio y el AVD `Medium_Phone_API_37.0`. El servidor y el túnel anteriores estaban detenidos; se reiniciaron conservando la misma base ficticia `tmp/android-device-session-6zFeFv/test.sqlite`. No se usaron finanzas reales ni se enviaron correos.
- El túnel recibió una dirección HTTPS nueva, por lo que se regeneraron los recursos con `npm run android:sync:remote` y la APK con Gradle: **BUILD SUCCESSFUL**, 93 tareas, 3 min 8 s. La dirección actual solo figura en las salidas generadas y el marcador local ignorado.
- El emulador tenía instalada una APK firmada por la clave de depuración de Android Studio, distinta de la clave privada de la compilación CLI anterior. Se verificó la coincidencia del certificado y se firmó la actualización con esa misma clave de Studio; `adb -e install -r -t` correcto **sin desinstalar ni borrar datos**. Artefacto compatible con esta instalación: `dist/apk/MiBolsillo-pruebas-20261206-studio.apk`, SHA-256 `2fb81b4eff9f393cd6b3c2e1904bc339d7d2e79028edc34caa9bc4b718549562`. La clave de Studio permanece en la carpeta privada habitual del usuario y no se versiona.
- `tmp/android-emulator-resume.cjs`: **aprobado**. Se inició sesión una vez por el cambio de dominio HTTPS, usando la cuenta ficticia existente; SQLite del servidor conservó el saldo de 50.000 COP, un solo movimiento y la pantalla Inventario. Después de cerrar forzadamente y reabrir, se conservaron la sesión y todos esos valores. No se crearon cuentas ni movimientos adicionales.
- Evidencia local: `tmp/android-setup/emulator-resume-result.json`, `tmp/android-setup/emulator-resumed.png` y `tmp/android-setup/emulator-resumed-webview.png`. El emulador, el servidor y el túnel quedan en ejecución; siguen dependiendo del PC encendido. Teléfono físico y correo transaccional de este entorno continúan pendientes.

## Actualización — 5 de diciembre de 2026

- Android Studio instalado. SDK real en la carpeta de usuario, con plataformas 37 y 36; se instaló la plataforma 36 y Build Tools 35 necesarios para el proyecto. Java de Studio es 25, incompatible con Gradle 8.14.3; se preparó Temurin 21.0.13.1 portable, con SHA-256 oficial verificado, y se configuraron únicamente rutas locales ignoradas por Git.
- `npm run android:sync:remote`: correcto con la URL HTTPS temporal autorizada. Solo la salida generada contiene el origen; `src/utils/apiEnvironment.js` permanece sin dirección específica.
- `android/gradlew.bat -p android --no-daemon assembleDebug --console=plain`: **BUILD SUCCESSFUL**, 93 tareas, 2 min 54 s. APK generada en `android/app/build/outputs/apk/debug/app-debug.apk` y copiada a `dist/apk/MiBolsillo-pruebas-20261205.apk`.
- APK de 4.591.452 bytes; SHA-256 `f5b80c3eac7a5ff0b45a0677c982f0ce650b647f367c828099a71909a70355af`. `apksigner verify --verbose` correcto, firma v2. Identidad `com.mibolsillo.app`, versión `0.1.0`/código 1, mínimo API 24 y destino API 36. Es depuración, no una entrega firmada para Play.
- Inspección ZIP: 102 recursos públicos, navegación persistente incluida, API HTTPS real configurada; sin backend, bases, secretos, pruebas ni directorios privados dentro de los recursos públicos.
- Entorno temporal autorizado: túnel HTTPS con Cloudflare firmado por Cloudflare, proxy local que sobrescribe los encabezados de confianza y backend autenticado con CORS exacto para `https://localhost`. SQLite nuevo y aislado en `tmp/android-device-session-*/test.sqlite`; no utiliza ni copia las finanzas reales. Su estado operativo está en `tmp/android-device-current.json`, ignorado por Git. Necesita el PC y los procesos de pruebas encendidos; la dirección cambia al crear otro túnel.
- Pruebas por Internet: opciones 200, almacenamiento sin sesión 401, preflight Android 204 y rutas privadas bloqueadas. `tmp/android-real-api-smoke.cjs` usa los archivos empaquetados con API HTTPS real: registro ficticio, cookie segura, ingreso ficticio de 50.000 COP, cierre/reapertura de contexto, saldo único y regreso a Inventario correctos. Captura en `tmp/android-setup/https-smoke.png`. Esto prueba transporte y cliente web; aún no acredita Android WebView físico.
- **Correo desactivado exclusivamente en este entorno de prueba**: no se cargaron las claves SMTP ni los datos de la instalación real. Registro básico disponible; envío de códigos y recuperación por correo requieren otra comprobación antes de habilitarlos en el teléfono.
- Windows reconoce un Motorola edge 50 fusion como MTP, pero ADB aún no muestra un dispositivo autorizado. La instalación USB y las pruebas en Android físico siguen pendientes de habilitar la interfaz de depuración.
- Después el usuario solicitó ejecutar en Android Studio: se abrió el proyecto `android/`, se inició el AVD existente `Medium_Phone_API_37.0` con WHPX y se instaló la APK mediante ADB **solo en el emulador**. Arranque correcto de `com.mibolsillo.app/.MainActivity`, Android 17/API 37.
- `tmp/android-emulator-smoke.cjs`: **aprobado en el WebView Android real del emulador**, sin simular la API. Registro ficticio por HTTPS, escritura en SQLite del servidor, un ingreso de 50.000 COP, navegación a Inventario, salida a Inicio de Android, cierre forzado y reapertura. Cookie de sesión conservada, una sola operación, saldo correcto y vuelta a Inventario. Resultado en `tmp/android-setup/emulator-result.json`, captura Android completa en `tmp/android-setup/emulator-inventario.png` y captura del WebView en `tmp/android-setup/emulator-inventario-webview.png`.
- El emulador y el entorno HTTPS quedaron abiertos para pruebas con la cuenta ficticia «Prueba emulador». Sus credenciales de prueba se conservaron únicamente en `private/android-test-user/emulator-account.json`, ignorado por Git; no están dentro de la APK ni de la documentación. Esta evidencia acredita el emulador, no el Motorola físico.

Las siguientes secciones son el registro histórico del 3 de diciembre; sus bloqueos iniciales de Java/SDK y compilación quedan sustituidos por la actualización anterior.

## Registro histórico — 3 de diciembre de 2026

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
