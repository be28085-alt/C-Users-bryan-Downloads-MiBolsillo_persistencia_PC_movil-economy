# MiBolsillo para Android y Google Play

Actualizado: 6 de diciembre de 2026. La APK de depuración ya se compiló, instaló y verificó en el emulador de Android Studio (Android 17/API 37), conectada a una API HTTPS real temporal y SQLite aislado del servidor. Registro, actualización sin desinstalar, cierre forzado, reapertura, sesión y última pantalla correctos. Se reanudó la misma base ficticia al reiniciar el entorno; el cambio de dominio HTTPS requirió iniciar sesión una vez. La prueba en un teléfono físico y el correo transaccional de este entorno siguen pendientes. Java 21 portable, SDK y Gradle están disponibles para la compilación. El entorno de pruebas depende del PC encendido; no sustituye el hosting permanente. No se publicaron ni migraron finanzas reales. Ver la evidencia actual en [ANDROID_VALIDACION.md](ANDROID_VALIDACION.md).

## Diagnóstico y arquitectura inicial

- `package.json`: `build:android-web` empaqueta HTML/JS/CSS; no transpila los módulos financieros. `scripts/build-android-web.cjs` copia recursos declarados, Chart.js local y licencias a `dist/android-web`, excluyendo backend, SQL, pruebas y datos.
- `capacitor.config.json`: `webDir=dist/android-web`, origen interno `https://localhost`. No se establece `server.url`: la interfaz sigue incluida en la app.
- `src/utils/apiEnvironment.js`: web del mismo origen. El empaquetador genera este archivo únicamente en la salida Android con `MIBOLSILLO_ANDROID_API_ORIGIN` (origen HTTPS remoto sin `/api`, ruta ni barra final). No se cambia el archivo fuente para cada servidor.
- `src/utils/apiClient.js`: resuelve únicamente `/api/`, envía cookies y rechaza redirecciones. Se carga antes del acceso y de sus consumidores tanto en PC como en móvil. Los clientes de sesión, respaldos y SQLite reutilizan ese transporte; las reglas de dominio no conocen HTTP.
- `src/ui/shared/authGuard.js`: en el paquete remoto obtiene `/api/config` autenticado antes de cargar consumidores síncronos. Una lectura fallida no habilita datos de demostración ni otro almacén.
- `scripts/serve-sqlite.cjs`, `scripts/auth-store.cjs`: autenticación existente, sesión por cookie HttpOnly, control de cuenta en servidor. `scripts/backend/storage-controller.cjs`: escritura con CSRF, revisión, recibo de idempotencia y autorización transaccional. Datos en SQLite **del servidor**, nunca SQLite nativo Android en esta versión.
- `scripts/backend/android-origin.cjs`, `scripts/security-policy.cjs`: acceso desde `https://localhost` habilitado solo con `MIBOLSILLO_ANDROID_ACCESS=1`, producción autenticada y proxy TLS autorizado. CORS admite origen exacto, métodos/encabezados limitados, credenciales y preflight; no usa comodín ni sustituye permisos/CSRF. Sin habilitarlo se conserva el rechazo entre orígenes.
- Con acceso Android las cookies usan `Secure; HttpOnly; SameSite=None`; sin ese acceso conservan `SameSite=Strict`. No se guardan tokens en localStorage/Preferences. `MainActivity.java` permite cookies entre orígenes para su WebView y las descarga a almacenamiento al pausar; respaldo automático Android deshabilitado. El comportamiento real tras cierre forzado/actualización debe probarse en dispositivo. Si luego se adoptan tokens persistentes, requerirán almacenamiento cifrado respaldado por Android Keystore; no añadirlos a preferencias sin cifrar.
- `android/app/build.gradle`, `android/variables.gradle`: identificador provisional `com.mibolsillo.app`, versión `0.1.0`/código `1`, mínimo API 24, compile/target API 36. Confirmar identidad antes de la primera publicación; cada actualización necesita código mayor y la misma identidad/firma.

Esta primera versión requiere Internet para acceder y escribir. El servidor del PC deja de ser necesario **solo cuando el backend esté desplegado y probado fuera de ese equipo**. No se encontró manifiesto de hosting ni acceso a su configuración; no se afirma que el alojamiento actual soporte Node/SQLite persistente.

## API y hosting: antes del teléfono

Se necesita un proceso Node compatible con `node:sqlite` y Argon2 del proyecto, no un hosting de archivos estáticos. El diseño actual requiere una instancia escritora y un volumen privado persistente, fuera del directorio que reemplazan los despliegues. SQLite y sus WAL/SHM no deben residir en almacenamiento efímero ni compartirse sin garantías entre réplicas.

Configurar en el servidor (no en recursos estáticos): `MIBOLSILLO_ENV=production`, `MIBOLSILLO_HOST=127.0.0.1`, `MIBOLSILLO_PUBLIC_ORIGIN=https://dominio-real`, `MIBOLSILLO_ANDROID_ACCESS=1`, `MIBOLSILLO_DB_PATH` apuntando al volumen persistente y proxies de IP explícitas mediante `MIBOLSILLO_TRUSTED_PROXIES`. El proxy HTTPS debe alcanzar el proceso en loopback y sobrescribir Host, X-Forwarded-Proto y X-Forwarded-For; no confiar en esos campos del cliente. Plataformas con proxy externo o contenedores separados necesitan adaptar esa topología sin relajar las guardas. Limitar permisos al usuario del servicio y mantener bases/respaldos fuera del árbol público.

**Pendiente de verificar en hosting autorizado:** registrar cuenta ficticia, guardar un ingreso, reiniciar proceso, volver a desplegar y comprobar cuenta/saldo. Confirmar que el volumen permanece montado en la misma ruta; no basta con declarar una variable. Respaldos por cuenta y restauración ya usan la API protegida y snapshot previo; la suite incluye pruebas aisladas. Para recuperación completa del servidor: generar una instantánea SQLite consistente (no copiar solo el archivo principal abierto con WAL), guardar copia privada fuera del host, probar integridad/restauración en un volumen aislado y comparar cuentas/saldos. Luego, con autorización, detener escritores, restaurar la instantánea y reiniciar. El ensayo real de desastre y la retención externa están pendientes.

Para trasladar una instalación local, conservar la base original, tomar primero una copia consistente, ensayar en una instancia aislada con autorización explícita de propietario, verificar identidades y resultados y solo después acordar el corte. No asignar registros históricos a una cuenta remota por coincidencia de correo, ni sobrescribir datos remotos. Consulte `CUENTAS_Y_MIGRACION.md` y `MIGRACIONES.md`; no se ejecutó migración alguna.

## PowerShell: preparar y compilar

Para abrir la instalación de pruebas centrada en la laptop actual, selecciona **MiBolsillo centrado** en el selector de ejecución de Android Studio y pulsa ▶. La configuración compartida ejecuta la tarea Gradle `previewCentered`; también está disponible `npm run android:preview` desde la raíz. El iniciador usa Node y ADB del SDK configurado, reaplica posición y escala antes de arrancar `Medium_Phone_API_37.0` y abre la APK ya instalada. No compila ni instala actualizaciones. El servidor HTTPS temporal debe seguir encendido. Las medidas se verificaron en esta laptop de 1920 × 1080 con escala de Windows de 125 %; están concentradas en `scripts/start-android-centered.cjs`. Si el emulador ya está abierto, se reutiliza su ventana.

Instalar Android Studio, JDK compatible con Capacitor 8/Gradle y SDK 36. Desde la raíz del repositorio, usando la URL real proporcionada por el responsable del servicio:

```powershell
$env:MIBOLSILLO_ANDROID_API_ORIGIN = Read-Host 'Origen HTTPS real de la API (sin barra final)'
npm run android:sync:remote
npm run android:open
```

`android:sync:remote` rechaza una URL ausente, HTTP, credenciales, rutas o localhost antes de empaquetar. `android:sync` permite empaquetar sin API para inspección y avisa que el acceso no funcionará. No editar `android/app/src/main/assets/public` ni habilitar HTTP inseguro para saltarse TLS.

Si Java/SDK no están en PATH, ajustar las rutas de la instalación propia:

```powershell
$env:JAVA_HOME = Read-Host 'Ruta de Java 21 (en esta entrega se preparó Temurin portable dentro de tmp/android-tools/java)'
$env:ANDROID_HOME = Read-Host 'Ruta del SDK Android instalado'
$env:ANDROID_USER_HOME = Join-Path (Get-Location) 'private/android-test-user'
$env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
.\android\gradlew.bat -p android assembleDebug
adb devices
adb install -r .\android\app\build\outputs\apk\debug\app-debug.apk
```

APK generada y verificada: `android/app/build/outputs/apk/debug/app-debug.apk`, también disponible en `dist/apk/MiBolsillo-pruebas-20261205.apk`. Conservar `private/android-test-user/debug.keystore` para las actualizaciones de esta misma APK de pruebas; no versionarla ni usarla como clave de publicación. Ya está instalada y probada en Android WebView del emulador; la prueba adicional en teléfono físico requiere habilitar ADB o instalar el archivo manualmente.

La instalación actual del emulador usa la clave de depuración habitual de Android Studio (`.android/debug.keystore` de la carpeta del usuario). Su actualización compatible y verificada del 6 de diciembre es `dist/apk/MiBolsillo-pruebas-20261206-studio.apk`. La firma de esta instalación difiere de la APK CLI del día anterior: conservar la clave correspondiente y verificar el certificado antes de actualizar; no desinstalar para resolver una diferencia de firma. Reiniciar un túnel temporal cambia el origen y requiere volver a empaquetar la APK con la nueva URL.

## Aceptación obligatoria en dispositivo e Internet

Con datos ficticios y datos móviles (Wi-Fi del PC apagado), registrar cuenta e iniciar sesión. Guardar ingreso de **50.000 COP**, cerrar completamente, abrir y comprobar una sola fila y saldo. Entrar desde web del servidor con esa cuenta y comparar; iniciar otra cuenta y comprobar aislamiento. Cortar conexión al guardar, conservar el formulario y reintentar la misma intención; si la respuesta se perdió después del COMMIT debe recuperarse, sin crear otra fila. Nunca interpretar un timeout como rollback.

Instalar un APK actualizado sobre el anterior con `adb install -r`, misma clave/identificador y `versionCode` superior; recuperar sesión vigente o reautenticar y comprobar datos. Probar expiración/revocación, logout, botón Atrás, giro, descargas CSV/JSON/PDF/XML y restauración. El servidor mantiene expiración absoluta/inactividad: una cookie persistente no promete sesión indefinida.

**Recuperación por código implementada, activación SMTP pendiente.** Registro y recuperación comparten el correo transaccional del servidor. Ver [VERIFICACION_CORREO.md](VERIFICACION_CORREO.md) para esquema explícito, secretos y pruebas con buzón ficticio. Falta comprobar entrega real y Android instalado.

Para edición offline futura: SQLite nativo, migraciones versionadas, protección de datos, cola persistente de intenciones por cuenta, idempotencia compartida, resolución explícita de conflictos, cierre de sesión y reanudación seguros. No convertir el caché del navegador en un segundo almacén financiero. Ver `ALMACENAMIENTO_LOCAL_Y_NUBE.md` como evolución, no como arquitectura ya implementada.

## Google Play: preparación, sin publicación

En Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle**. Crear una clave de carga con el asistente en una carpeta privada fuera del repositorio, contraseña en gestor seguro y copia de recuperación. `.jks`, `.keystore` y archivos de propiedades de firma están ignorados. No compartir contraseñas ni imprimirlas en registros. Configurar **Play App Signing** en Play Console y conservar la clave de carga separada de la firma administrada por Google. El AAB firmado se entrega primero a **Pruebas internas**; instalar desde Play, ejecutar la aceptación anterior y revisar el informe previo al lanzamiento antes de solicitar producción.

La política consultada el 3-12-2026 exige API 36 para nuevas apps/actualizaciones de teléfonos. Las cuentas personales creadas después del 13-11-2023 sujetas a esa política necesitan al menos 12 participantes inscritos continuamente 14 días y solicitar acceso a producción. Confirmar condiciones en la cuenta real; no se conoce su tipo ni se accedió a Play Console.

Pendientes de tienda: nombre/identificador definitivos, iconos y lanzamiento propios, ficha/capturas/contacto, política de privacidad pública enlazada dentro de la app, declaración exacta de Seguridad de los datos (cuentas, información financiera, respaldos, terceros, retención y borrado), clasificación/contenido y declaración de funciones financieras. No declarar conexión bancaria ni préstamos que no existan. Crear cuenta ficticia de revisión y proporcionar instrucciones de acceso en el área privada de Play Console; no versionar sus credenciales.

**Eliminación de cuenta pendiente:** implementar recorrido dentro de la app y página pública externa para solicitar eliminación, con reautenticación, revocación, borrado de datos asociados y política documentada de retención de respaldos/obligaciones. Archivar datos o cerrar sesión no es eliminar una cuenta. No afirmar cumplimiento hasta probarlo. Publicar hosting, migrar datos reales y enviar a producción en Play requieren autorización separada.

## Fuentes oficiales

- [Capacitor: configuración](https://capacitorjs.com/docs/v8/config)
- [Android: CookieManager](https://developer.android.com/reference/android/webkit/CookieManager)
- [API objetivo de Google Play](https://support.google.com/googleplay/android-developer/answer/11926878)
- [Pruebas para cuentas personales](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Datos de usuario y privacidad](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Eliminación de cuentas](https://support.google.com/googleplay/android-developer/answer/13327111)
- [Declaración de funciones financieras](https://support.google.com/googleplay/android-developer/answer/13849271)
- [Firma de apps](https://developer.android.com/studio/publish/app-signing)

## Evidencia de esta entrega

Actualización de pruebas del 7 de diciembre de 2026: `dist/apk/MiBolsillo-corregido-20261207.apk`, firmada con la clave de depuración de Android Studio para conservar compatibilidad con la instalación anterior. Incluye correcciones de cronología y espera HTTP 429 y un origen HTTPS temporal renovado. Está compilada y verificada, pendiente de instalar y repetir en Android. El iniciador centrado abre la APK instalada y no instala esta actualización por sí mismo.

Ver [ANDROID_VALIDACION.md](ANDROID_VALIDACION.md) para ejecuciones, resultados, limitaciones y pruebas pendientes.
