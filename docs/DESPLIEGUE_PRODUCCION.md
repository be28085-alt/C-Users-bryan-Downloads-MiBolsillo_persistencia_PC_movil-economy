# Despliegue de MiBolsillo con SQLite

Preparación local: 5 de diciembre de 2026. Este procedimiento corresponde a una sola instancia Node.js en Linux, con disco persistente y Nginx delante. PC y móvil usan el mismo servidor y la misma base privada. Un alojamiento estático o un sistema de archivos efímero no conserva esta instalación SQLite. Android necesita además configurar y validar su API remota; construir este paquete no publica la app Android.

## Preparar y verificar la entrega

Versiones probadas: Node.js **26.13.1**, pnpm **11.25.0**. `.node-version` y `packageManager` fijan las herramientas del repositorio. La comprobación de producción acepta Node 26 desde 26.13.1; volver a validar antes de cambiar de versión mayor.

```sh
pnpm install --frozen-lockfile
npm run quality
npm test
npx playwright install chromium
npm run test:personal:browser
npm run test:planning:browser
npm run test:accounts:browser
npm run test:email:browser
npm run test:browser
npm run build:server
```

`build:server` devuelve la carpeta `dist/server-release-<huella>`. Incluye entradas activas, sus recursos locales, dependencias del servidor, herramientas administrativas y plantillas. No incluye Git, datos, credenciales, respaldos, pruebas, `node_modules`, Android ni implementaciones archivadas. Una referencia a un recurso no permitido o un enlace simbólico/duro en las fuentes detiene la entrega. No se sobrescriben carpetas de entregas anteriores. Si una construcción quedó incompleta, conservarla e inspeccionarla antes de apartarla manualmente.

```sh
node scripts/release/manifest.cjs dist/server-release-<huella>
tar --exclude=node_modules -czf dist/server-release-<huella>.tar.gz -C dist/server-release-<huella> .
```

El manifiesto verifica el conjunto exacto de archivos, tamaños y SHA-256; detecta corrupción, no es una firma. Los mismos bytes de entrada producen el mismo identificador. El comprimido puede variar por metadatos de tar. Guardar la huella completa por un canal de confianza. Verificar el paquete recibido antes de instalar sus dependencias.

**No publicar el repositorio completo:** una entrega limpia no retira datos privados del historial Git. El plan de exposición histórica, documentado en `docs/PLAN_RESPUESTA_EXPOSICION.md` del repositorio privado, sigue pendiente de una intervención separada antes de compartir ese historial.

## Servidor y archivos privados

Preparar un usuario de servicio `mibolsillo` sin inicio de sesión y estas ubicaciones, con las herramientas administrativas de la distribución:

| Ruta | Uso y permisos |
|---|---|
| `/opt/mibolsillo/releases/<huella>` | Código verificado, propiedad del administrador; el servicio solo lee. Instalar dependencias aquí como usuario de preparación sin privilegios. |
| `/opt/mibolsillo/current` | Enlace a la entrega elegida, administrado fuera del proceso Node. |
| `/var/lib/mibolsillo` | Disco persistente, propietario `mibolsillo`, directorio 0700. SQLite, WAL, SHM y copias internas. |
| `/etc/mibolsillo/environment` | Variables privadas, propietario root, 0600. No guardar en Git ni en la carpeta pública. |
| Destino de copias externo | Almacenamiento privado cifrado fuera del servidor; responsable, frecuencia y retención por definir. |

En la carpeta de entrega, instalar Node y pnpm de las versiones indicadas y ejecutar:

```sh
node scripts/release/manifest.cjs .
pnpm install --prod --frozen-lockfile --ignore-scripts
```

Se conserva el manifiesto original y el lockfile completo para instalar versiones resueltas; `node_modules` queda fuera de la verificación posterior. La instalación productiva usa `scripts/release/start.cjs`, no el lanzador local Qt ni DPAPI.

Adaptar `deploy/production.env.example` y copiar su contenido al archivo privado. Completar dominio real, credenciales SMTP y un secreto de códigos aleatorio de al menos 32 caracteres. No reutilizar las claves de ejemplo. No imprimir el entorno ni incluir contraseñas en comandos del historial. La plantilla es compatible con `node --env-file=/etc/mibolsillo/environment` y `EnvironmentFile` de systemd; usar valores entre comillas si contienen espacios o `#`.

El proceso solo escucha en `127.0.0.1`; `MIBOLSILLO_TRUSTED_PROXIES` identifica explícitamente al proxy local. `MIBOLSILLO_PUBLIC_ORIGIN` debe coincidir exactamente con el origen HTTPS utilizado por los navegadores.

## Elegir la base y comprobar el inicio

**Instalación vacía:** solo si se desea una instalación nueva sin usuarios ni finanzas, ejecutar como el usuario del servicio:

```sh
node scripts/release/init.cjs --db /var/lib/mibolsillo/mibolsillo.sqlite
```

El inicializador rechaza cualquier archivo existente, aunque esté vacío. Crea las tablas actuales y el esquema de códigos `007-001-email-codes`; no importa datos ni migra instalaciones existentes. Ante un fallo conserva el archivo para diagnóstico y rechaza reutilizarlo automáticamente.

**Conservar la instalación actual:** no ejecutar el inicializador. Crear una instantánea consistente con el comando del apartado siguiente, verificarla y ensayar la recuperación en un destino nuevo. Transferir por un canal privado la copia y su manifiesto. La sustitución real requiere una ventana sin escritores y una ruta comprobada; no copiar solamente un SQLite abierto ignorando su WAL. La entrega no migra esquemas históricos al iniciar. Si la comprobación rechaza el esquema, preparar una migración explícita con respaldo y ensayo; no modificar tablas a mano.

Para exportar desde la instalación local que guarda en `database/`, ejecutar la herramienta de la **carpeta de entrega generada**, por ejemplo `node dist/server-release-<huella>/scripts/release/snapshot.cjs backup --db <ruta-absoluta-a-la-base-local> --out <ruta-absoluta-privada-nueva>`. Las rutas deben existir fuera de esa carpeta de entrega; el archivo de destino aún no debe existir. Esto prepara una copia, sin sustituir la instalación local.

```sh
node --env-file=/etc/mibolsillo/environment scripts/release/check.cjs
node --env-file=/etc/mibolsillo/environment scripts/release/check.cjs --smtp
```

La primera comprobación abre la base en lectura y valida integridad, tablas, esquema de códigos y configuración. La segunda comprueba conexión TLS y autenticación SMTP, sin enviar mensajes. No acredita entrega a la bandeja de entrada: probar después un registro y recuperación con una cuenta controlada. En este equipo la prueba previa de Gmail agotó el tiempo de conexión; comprobar salida SMTP desde el servidor elegido antes de abrir el registro al público.

## HTTPS y servicio

Adaptar `deploy/nginx.conf.example` al dominio y certificados reales. Obtener y renovar el certificado con el mecanismo de la distribución. Antes de habilitar, ejecutar `nginx -t`. Abrir únicamente HTTP/HTTPS en el firewall público; el puerto Node permanece privado.

El proxy **sobrescribe** `Host`, `X-Forwarded-Proto` y `X-Forwarded-For` con valores propios. El backend requiere una única IP reenviada; no usar `$proxy_add_x_forwarded_for`. La plantilla desactiva caché y compresión de Nginx para estas rutas; el backend comprime únicamente JS/CSS públicos según su política existente. No configurar un `root` que exponga el repositorio.

Adaptar e instalar `deploy/mibolsillo.service` en `/etc/systemd/system/`, comprobando la ubicación real de Node. El servicio usa directorio persistente, umask 0077, permisos de escritura limitados y cierre ordenado. Revisar la configuración efectiva con `systemd-analyze verify` antes de habilitar:

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now mibolsillo
sudo systemctl status mibolsillo
```

Las plantillas Linux se verifican por sus contratos en pruebas locales; requieren validación real de Nginx, systemd, DNS, TLS y permisos en el servidor elegido. No se han instalado ni ejecutado servicios Linux desde Windows.

## Copias y ensayo de recuperación

Ejecutar los comandos como usuario con acceso a las rutas privadas. Los directorios deben existir y quedar fuera de la entrega. Cada destino es nuevo; no se reemplazan copias ni bases.

```sh
node scripts/release/snapshot.cjs backup --db /var/lib/mibolsillo/mibolsillo.sqlite --out /var/lib/mibolsillo/operacion-20261205.sqlite
node scripts/release/snapshot.cjs verify --backup /var/lib/mibolsillo/operacion-20261205.sqlite
node scripts/release/snapshot.cjs restore --backup /var/lib/mibolsillo/operacion-20261205.sqlite --out /var/lib/mibolsillo/ensayo-20261205.sqlite
```

La instantánea usa `VACUUM INTO`, incluye cambios confirmados en WAL y se valida con SHA-256, `integrity_check` y claves foráneas. Conservar también el archivo `.manifest.json`. Las copias contienen cuentas y credenciales derivadas: mantenerlas privadas. La herramienta no programa transferencias externas ni aplica retención; las copias internas existentes del servidor tampoco sustituyen una copia externa. La restauración deja un archivo nuevo; no conecta ni sustituye producción.

Antes de un cambio real: comprobar la última copia externa, ensayar en un entorno aislado con correo desactivado o simulado, validar saldos personales y de negocio y conservar el código compatible. Si hay que volver atrás, detener el servicio, preservar la base fallida, verificar la copia, seleccionar explícitamente la base recuperada y la entrega compatible y volver a comprobar antes de iniciar. No abrir una base de esquema nuevo con código antiguo sin verificar compatibilidad. No eliminar la única copia recuperable.

## Aceptación antes de abrir al público

1. Configuración y SMTP aprobados; dominio, TLS y renovación comprobados desde fuera del servidor.
2. Registro, código y recuperación de contraseña con cuenta controlada; sesiones y cierre de sesión comprobados.
3. PC y móvil: crear un movimiento personal y una operación de negocio, recargar y confirmar el mismo resultado desde otra pestaña; sin datos de demostración en cuentas reales.
4. Errores de guardado visibles, recuperación del formulario y confirmación solo después de SQLite.
5. Copia externa cifrada y ensayo recuperable verificados; responsable de incidencias y monitoreo definidos.
6. Historial privado revisado antes de cualquier publicación del repositorio.

La automatización `.github/workflows/verify.yml` verifica código, pruebas, navegación y empaquetado sin publicar ni usar secretos de producción. Habilitarla en un repositorio privado ya revisado. La entrega de servidor incluye únicamente las herramientas de ejecución y administración; las suites de desarrollo se ejecutan en el repositorio.
