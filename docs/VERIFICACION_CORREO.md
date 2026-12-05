# Registro verificado y recuperación por correo

Implementación del 3 de diciembre de 2026. Cada usuario escribe su correo personal (Gmail u otro proveedor) y recibe allí el código cuando el servicio SMTP está disponible. Es correo y contraseña, no OAuth «Continuar con Google». Remitente elegido: `mibolsillonotificaciones@gmail.com`.

El 5 de diciembre de 2026 se autorizó y preparó la instalación local habitual: migración 007-001 con respaldo privado, ensayo y recuperación verificados, conservación de todos los datos preexistentes y activación del arranque. La configuración cifrada existente se reutiliza; no se cambió su clave. El servidor y las pantallas públicas de PC/móvil confirman correo habilitado. **No se enviaron correos reales**: la comprobación SMTP de esta ejecución terminó en timeout y ambos puertos 465/587 agotaron el tiempo de conexión. Esto no demuestra una contraseña incorrecta ni acredita una entrega al buzón.

## Arranque local con la configuración guardada

`scripts/local-email-config.cjs` lee la activación privada `private/email-runtime.json` únicamente para la base exacta autorizada y un host loopback. El arranque CLI y el runtime de escritorio lo usan; las pruebas y otras bases no heredan el correo. Las variables explícitas del entorno prevalecen. `read-local-email-secret.ps1` descifra DPAPI en una tubería privada, sin escribir claves en claro, argumentos o registros. Su política de ejecución se habilita solo para el proceso hijo, sin cambiar la política de Windows.

El arranque no ejecuta migraciones. La activación administrativa usa `scripts/activate-email-schema.cjs --db <base-autorizada> --apply`, con escritores detenidos, ACL privada de los respaldos y autorización previa. El CLI de fase 6 conserva su restricción a tmp. Los snapshots previos, de ensayo y de recuperación quedan en `database/backups/email-activation/`; nunca se sustituyen archivos SQLite abiertos. Desactivar el marcador local permite volver al arranque sin correo, conservando las tablas aditivas y los datos.

## Flujos

- `GET /api/auth/options` informa si está habilitada la verificación, sin divulgar SMTP.
- `POST /api/auth/email-code`, con `email` y `purpose` (`register` o `reset`), solicita código de seis dígitos. No lo devuelve por HTTP. La respuesta y el envío de recuperación son iguales para correos con/sin cuenta; un código para correo sin cuenta no permite crearla ni restablecer credenciales.
- Registro: datos → enviar código → verificar → `POST /api/auth/register` con `nombre`, `email`, `password`, `code`. Cuando está habilitado el servicio, el servidor rechaza omitir el código aunque no se use la interfaz. No crea cuenta/sesión ni persiste contraseña pendiente antes de verificar. La contraseña se elige al confirmar.
- «Olvidé mi contraseña»: correo → solicitar código → código/nueva contraseña/confirmación → `POST /api/auth/reset-password` con `email`, `code`, `newPassword`. Actualiza Argon2id y revoca todas las sesiones en la misma transacción, sin cambiar datos financieros ni iniciar sesión automáticamente.
- Caduca en 10 minutos. Cinco intentos por emisión, reenvío tras 60 segundos; reenvío invalida anterior. Se mantienen límites de autenticación por IP, identidad y global. Códigos y contadores sobreviven al reinicio.
- Solo se persiste HMAC ligado a correo/propósito/identificador; secreto fuera de SQLite. Recuperación también se vincula a la credencial vigente: cambiar correo/contraseña invalida códigos anteriores. Se revalida y consume dentro de la transacción de cuenta/contraseña para impedir dos confirmaciones.
- Fallar SMTP no activa el código ni crea la cuenta. SMTP aceptado no garantiza llegada al buzón: revisar spam, cuotas y políticas del proveedor. No se registran códigos, contraseñas, destinatarios ni tráfico SMTP.
- Las cuentas anteriores conservan acceso/datos: no se marca retroactivamente su correo como verificado. Exigir verificación al cambiar el correo del perfil requiere otro caso de uso.

## Remitente y secretos

El correo personal del usuario es el **destinatario**. MiBolsillo requiere un **remitente** administrado por el servicio para enviar los mensajes. Nunca pedir la contraseña de Gmail de los usuarios.

Para un remitente Gmail compatible, activar verificación en dos pasos y crear una contraseña de aplicación desde su cuenta Google. Usar esa clave en el backend, no la contraseña habitual. Algunas políticas de cuenta impiden contraseñas de aplicación. Gmail tiene cuotas; para producción con volumen considerar un servicio transaccional SMTP.

Configurar mediante el gestor de secretos o `.env` privado del servidor:

```text
MIBOLSILLO_EMAIL_VERIFICATION=1
MIBOLSILLO_SMTP_HOST=smtp.gmail.com
MIBOLSILLO_SMTP_PORT=465
MIBOLSILLO_SMTP_USER=mibolsillonotificaciones@gmail.com
MIBOLSILLO_SMTP_PASSWORD=<contraseña-de-aplicación>
MIBOLSILLO_EMAIL_CODE_SECRET=<secreto-aleatorio-independiente-de-al-menos-32-caracteres>
```

El backend usa por defecto el remitente elegido; `MIBOLSILLO_SMTP_USER` permite cambiarlo en el servidor. No se ha verificado la propiedad ni el envío de esa cuenta. Se admite puerto 587 con STARTTLS obligatorio. TLS verifica certificados. La clave HMAC debe mantenerse entre reinicios; rotarla invalida códigos pendientes. No reutilizar passwords/CSRF/firma Android. Nunca colocar secretos en `src/`, Capacitor, Git ni registros. Nodemailer es dependencia del servidor y no se empaqueta en Android.

Con el servicio habilitado, faltas de SMTP, clave o esquema impiden arrancar; no activan un registro alternativo. Sin `MIBOLSILLO_EMAIL_VERIFICATION=1` se conserva el registro local anterior y no se ofrece recuperación por códigos. **Para desplegar verificación obligatoria hay que activar esa variable**, además de configurar SMTP y esquema.

## Migración explícita

`007-001-email-codes`, en `scripts/persistence/email-code-schema.cjs`, añade `auth_email_codes` y `auth_email_schema` con versión/checksum separados, sin modificar columnas ni JSON financieros existentes. Transaccional y fuera del servidor: no se ejecuta al arrancar ni se importan herramientas administrativas desde páginas.

El CLI mantiene snapshot verificado previo y `--apply` solo sobre copias aisladas existentes bajo `tmp/`:

```powershell
node scripts/migrate-schema.cjs --db tmp/ensayo/synthetic.sqlite --email-codes
node scripts/migrate-schema.cjs --db tmp/ensayo/synthetic.sqlite --email-codes --apply
```

La copia debe tener esquema de cuentas y proceder de un fixture o snapshot autorizado. Las pruebas crean la suya. Para una base real se requiere autorización separada, snapshot privado consistente, ensayo en copia, parada de escritores y recuperación probada. No quitar la restricción del CLI para aplicarlo a datos reales. No se migró ni se activó producción en esta sesión.

## Pruebas

- `tests/email-codes.test.cjs`: buzón en memoria y SQLite temporal. Código obligatorio, HMAC, uso único, cinco intentos, propósito, caducidad, enfriamiento, fallo de envío, sesiones revocadas, contraseña antigua rechazada y finanzas intactas. Reinicio conserva intentos/código; confirmaciones concurrentes crean una cuenta. HTTP verifica origen y ausencia de códigos en respuestas. Migración con snapshot e idempotencia.
- `tests/email-codes.browser.cjs`: formularios a 1366/390 px. Registro no crea cuenta antes del código, recuperación sin login automático, nueva credencial, ingreso de 50.000 COP conservado y reapertura. Capturas: `tmp/email-browser-KFeqKh/`. No usa el correo real del usuario ni acredita entrega Gmail/Android instalado.
- Suite completa: 236/236 aprobadas. `test_shared.js` y `test_dates.js` aprobados. `npm run quality`, métricas y `npm run android:sync` ejecutados. Evidencia de texto: `tmp/email-tests.log`, `tmp/email-quality.log`, `tmp/email-metrics.log`.

```powershell
node --test tests/*.test.cjs
node test_shared.js
node test_dates.js
npm run quality
npm run android:sync
$env:PLAYWRIGHT_MODULE = (Join-Path (Get-Location) 'tmp/phase2-tools/node_modules/playwright')
$env:PLAYWRIGHT_BROWSERS_PATH = (Join-Path (Get-Location) 'tmp/phase2-tools/browsers')
npm run test:email:browser
```

Pendientes: envío real, contraseña de aplicación y esquema en el servidor autorizado, cuotas/reputación, comprobar API pública y Android instalado. Los códigos se envían desde la API compartida por Internet, no desde el teléfono.

## Archivos

Backend: `scripts/email-delivery.cjs`, `scripts/email-code-store.cjs`, `scripts/auth-store.cjs`, `scripts/serve-sqlite.cjs`. Esquema/herramienta: `scripts/persistence/email-code-schema.cjs`, `scripts/migrate-schema.cjs`. Interfaz compartida: `src/ui/shared/accountAccess.js`. Configuración/dependencias: `.env.example`, `package.json`, `pnpm-lock.yaml`. Pruebas: `tests/email-codes.test.cjs`, `tests/email-codes.browser.cjs`.

## Referencias

- [Google: contraseñas de aplicación](https://support.google.com/mail/answer/185833)
- [Gmail: SMTP y límites](https://developers.google.com/workspace/gmail/imap/imap-smtp)
- [Nodemailer: SMTP](https://nodemailer.com/smtp)
- [OWASP: recuperación](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)

## Configurar Gmail en este computador

Abrir PowerShell en la raíz del proyecto (sin transcripción de sesión) y ejecutar:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local-email.ps1 -Mode Configure
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local-email.ps1 -Mode Verify
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local-email.ps1 -Mode Test
```

`Configure` solicita la clave de aplicación con entrada oculta y la guarda junto con una clave HMAC aleatoria en `.email-secrets.xml`, cifrada con DPAPI y ACL del usuario Windows. El archivo está ignorado por Git, fuera de recursos públicos y no puede trasladarse a otra cuenta/servidor como configuración portátil. No contiene contraseña en claro. No lo adjuntes al chat. Si existe, no se sobrescribe. En hosting se usará su gestor de secretos, no este archivo.

`Verify` comprueba TLS/autenticación SMTP sin enviar correos. `Test` verifica SMTP y prepara una base nueva de ensayo en `tmp/local-email-test/synthetic.sqlite`, con snapshot previo a su migración. Abre un servicio independiente en `http://127.0.0.1:5502`; regístrate con una cuenta de prueba y comprueba el código recibido. Ahí los correos sí serán reales y consumirán cuota SMTP. Ctrl+C lo detiene. No uses datos financieros reales en ese ensayo.

Configure/Verify/Test no activan por sí solos la base habitual. La activación local autorizada del 5 de diciembre se describe arriba; no se debe repetir Configure si las claves ya están guardadas. Verify reutiliza esas claves y comprueba Gmail sin enviar mensajes. La conectividad pública sigue pendiente: el ensayo solo funciona mientras este computador y su proceso están encendidos.

### Diagnóstico de conexión

`Verify` devuelve códigos sanitizados `SMTP_AUTH`, `SMTP_DNS`, `SMTP_CONNECTION`, `SMTP_TIMEOUT`, `SMTP_TLS` o `SMTP_CONFIG`, sin mostrar respuestas SMTP ni claves. `SMTP_TIMEOUT` no demuestra credencial incorrecta. Comprobar otra conexión (por ejemplo, hotspot del teléfono) y las restricciones de salida SMTP del router/proveedor/equipo; no desactivar TLS ni la validación de certificados. Si el proveedor bloquea ambos puertos se necesita un canal permitido o configurar el envío desde el hosting del backend. La conectividad del entorno del asistente no sustituye la prueba desde la terminal del usuario.
