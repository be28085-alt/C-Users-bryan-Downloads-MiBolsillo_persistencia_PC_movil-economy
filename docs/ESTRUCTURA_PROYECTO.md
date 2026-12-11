# Estructura del proyecto MiBolsillo

Mapa canónico actualizado en fase 4 (27 de noviembre de 2026). La [arquitectura y contratos](ARQUITECTURA.md) y la [auditoría de fase 4](AUDITORIA_FASE_4.md) complementan este inventario.

La organización separa la aplicación web activa, sus pruebas y documentación de las implementaciones anteriores. Los archivos históricos se trasladaron completos para poder consultarlos y recuperarlos; archivar un módulo no elimina las acciones de la aplicación actual.

## Entrega del servidor

`scripts/release/build.cjs` recorre las dependencias activas y genera una carpeta de entrega sin datos privados ni historial. `manifest.cjs` verifica archivos y huellas; `config.cjs`, `check.cjs` y `start.cjs` coordinan la comprobación en lectura y el arranque de producción. `init.cjs` crea exclusivamente bases nuevas y `snapshot.cjs` prepara, verifica y recupera copias a destinos nuevos. Son herramientas privadas; nunca se cargan desde las entradas públicas.

`deploy/` contiene plantillas Linux de entorno, Nginx y systemd; [Despliegue de producción](DESPLIEGUE_PRODUCCION.md) explica configuración, persistencia, copias y límites. `.github/workflows/verify.yml` automatiza verificaciones sin publicar. `tests/release-package.test.cjs` usa paquetes y bases ficticias para comprobar entrega, guardas, integridad y recuperación. Node y pnpm se fijan en `.node-version` y `packageManager`.

## Aplicación web activa

`desktop.html` y `mobile.html` declaran mediante etiquetas `script` los archivos que usa cada interfaz y su orden de carga. Son scripts clásicos del navegador. Los estilos se cargan directamente desde `styles/`. Pueden servirse estáticamente o con el servidor local SQLite de `scripts/serve-sqlite.cjs`; el empaquetado Android usa `scripts/build-android-web.cjs`.

| Capa | Archivos o carpeta | Responsabilidad |
|---|---|---|
| Controladores | `src/utils/desktop.js`, `src/utils/mobile.js` | Navegación, eventos, formularios y presentación propios de PC o móvil |
| Compatibilidad y utilidades | `src/utils/shared.js`, `dates.js`, `formatters.js`, `security.js`, `validators.js` | Instancia global y funciones compartidas para los scripts existentes |
| Fachada financiera | `src/services/finanzasCore.js` | Contratos compatibles, consultas y coordinación de casos de uso y publicación confirmada |
| Normalizador del agregado | `src/services/stateNormalizer.js` | Copia compatible, coordinación de normalizadores personales y esquema empresarial, sin persistencia |
| Servicios | `src/services/businessService.js`, `exportService.js` | Guardar operaciones empresariales y exportar o restaurar datos |
| Persistencia cliente | `src/storage/` | Normalización histórica, sobres, confirmación, unidades de trabajo personal/empresarial y transporte SQLite |
| Comandos personales | `src/domains/personal/personalCommands.js` | Cambios en candidatos explícitos: movimientos, presupuesto, metas y deudas con sus relaciones |
| Reglas personales | `src/domains/personal/` | Movimientos, presupuesto, metas y deudas |
| Aritmética decimal compartida | `src/domains/shared/decimalMoney.js` | Cálculo puro con escala explícita, BigInt temporal y resultados JSON compatibles; se carga antes de los consumidores personales en ambas entradas |
| Reglas empresariales | `src/domains/business/` | Comandos, inventario, productos, caja, métricas, modelos de lectura e informes |
| Usuario | `src/domains/user/` | Datos y operaciones del perfil |
| Facturación | `src/invoicing/` | Importes decimales, documentos simulados, repositorio, interfaz, PDF y XML |
| Interfaz compartida | `src/ui/views/business/`, `src/ui/shared/` | Pantallas y formularios empresariales, informes y aviso de persistencia |
| Estilos | `styles/` | Diseño PC, móvil, espacio empresarial, informes y facturación |
| Dependencias incluidas | `src/vendor/` | Generador QR y su licencia |

Los controladores activos siguen en `src/utils/` porque sus rutas forman parte de las entradas vigentes. No deben confundirse con los archivos del mismo nombre en `legacy/web/`. `src/utils/shared.js` también sigue activo: es un puente de compatibilidad usado por ambas interfaces.

Finanzas Personales y Mi Negocio conservan dominios y flujos separados. Las operaciones empresariales comparten servicio y repositorio con la facturación. Para una función común a ambas interfaces, prefiera los módulos compartidos antes de duplicar reglas dentro de cada controlador.

## Almacenamiento y entradas

Con `npm start`, PC y móvil usan cuentas autenticadas en el servidor local y el archivo `database/mibolsillo.sqlite`. Cada usuario tiene su propio sobre JSON transaccional en `user_states.raw`; las tablas `auth_users` y `auth_sessions` protegen la identidad y el acceso. El `app_state` anterior queda conservado sin asignación automática. Consulte [Cuentas y migración](CUENTAS_Y_MIGRACION.md) y [SQLite](SQLITE.md).

El modo estático y el paquete Android no incluyen una API de cuentas; el acceso privado permanece bloqueado hasta contar con un backend. La clave histórica `FINANZAS_ETAPA_DATA_V2` se conserva sin importación automática porque no identifica a un propietario. La aplicación no abre el MySQL histórico ni las bases del prototipo C++. SQLite nativo Android y la nube siguen pendientes.

El esquema `database/gestor_financiero.sql` se conserva como recurso independiente; no es la base SQLite ni una dependencia de arranque de la web. Las copias de cuenta y su restauración protegida se gestionan con `scripts/backup-store.cjs`; los contratos históricos de exportación/restauración de cliente siguen en `exportService.js`.

## Servidor y distribución

| Ruta | Responsabilidad |
|---|---|
| `scripts/serve-sqlite.cjs` | Entrada CLI y composición: sesión/origen/cuotas, selección del repositorio, rutas, estáticos y errores centrales. |
| `scripts/backend/sqlite-state-repository.cjs` | Apertura SQLite privada, configuración, `app_state`, vistas históricas y contrato CAS legado. |
| `scripts/backend/storage-controller.cjs` | Adaptador HTTP GET/POST/PATCH sobre el repositorio ya elegido por la sesión. |
| `scripts/backend/http-transport.cjs` | JSON con límites y tiempos, respuestas y encabezados de seguridad. |
| `scripts/backend/state-envelope.cjs` | Validación del contenedor serializado, sin HTTP ni motor de datos. |
| `scripts/auth-store.cjs` | Argon2id, sesiones, identidad y repositorio transaccional por cuenta. |
| `scripts/security-policy.cjs`, `rate-limiter.cjs`, `security-audit.cjs`, `state-authorization.cjs` | Políticas, cuotas, eventos privados y autorización del estado. |
| `scripts/financial-validation.cjs`, `storage-patch.cjs`, `storage-receipts.cjs` | Validación financiera, aplicación de operaciones y recibos idempotentes. |
| `scripts/private-files.cjs`, `backup-store.cjs` | Permisos de archivos nuevos y snapshots/restauraciones privadas. |
| `scripts/persistence/`, `scripts/inspect-data.cjs`, `scripts/migrate-schema.cjs` | Diagnóstico privado de lectura y migraciones administrativas explícitas sobre copias aisladas; no se importan al iniciar el servidor. |
| `scripts/desktop-runtime.cjs`, `open-sqlite.cjs`, `migrate-account-data.cjs` | Integración local y herramientas administrativas compatibles; no migran datos por esta reorganización. |
| `scripts/start-android-centered.cjs`, `android/.run/MiBolsillo_centrado.run.xml` | Vista previa local de la APK instalada: inicia el emulador centrado, mediante Node/ADB y la tarea Gradle `previewCentered`; no modifica datos financieros ni se carga desde la web. |

El servidor queda fuera de `src/`: no se incluye en el paquete web Android ni en recursos públicos. No crear directorios privados, secretos o repositorios SQL dentro de las carpetas estáticas.

```text
economy/
├── index.html, desktop.html, mobile.html
├── src/
│   ├── domains/
│   │   ├── personal/        # movimientos, presupuesto, metas, deudas y comandos
│   │   ├── business/        # inventario, comandos, consultas, caja e informes
│   │   └── user/            # perfil
│   ├── services/            # fachada, normalizador, negocio y exportaciones
│   ├── storage/             # adaptadores y unidades de trabajo
│   ├── invoicing/           # esquema, importes, servicio, UI y exportaciones simuladas
│   ├── ui/                  # vistas compartidas y comportamiento de cuenta/formularios
│   ├── utils/               # controladores activos y utilidades compatibles
│   └── vendor/              # QR y licencia
├── scripts/
│   ├── backend/             # adaptadores privados HTTP/SQLite
│   └── *.cjs                # composición, seguridad, respaldos, build y herramientas
├── styles/                  # sin cambios visuales en fase 4
├── tests/
│   ├── helpers/             # carga real de HTML y fixtures sintéticos
│   ├── architecture.test.cjs
│   ├── phase4-presentation.test.cjs
│   └── otras suites *.test.cjs y *.browser.cjs
├── docs/                    # arquitectura, mapas, guías e informes de cada fase
├── database/                # datos reales, copias y eventos privados; no fixtures
├── android/, qt_app/        # distribución y lanzador; prototipos separados
├── legacy/                  # implementaciones archivadas conservadas
├── dist/                    # salida generada Android
└── tmp/                     # herramientas y resultados de pruebas ignorados
```

El árbol muestra grupos reales; los archivos `.test.cjs` no se movieron a subcarpetas por estética. La entrada de `node --test tests/*.test.cjs` se conserva. Tampoco se trasladaron los controladores, cuyo nombre y ruta siguen siendo parte del contrato de las páginas.

## Código anterior conservado

| Carpeta | Origen y uso |
|---|---|
| `legacy/web/` | Los anteriores `app.js`, `shared.js`, `desktop.js` y `mobile.js` de raíz y los puentes CSS. Las páginas actuales no los cargan. La prueba `test_shared.js` conserva cobertura del núcleo histórico. |
| `legacy/modular/src/` | Árbol alternativo de módulos que no aparece en las dependencias de las páginas activas. Se conserva su estructura relativa para distinguir propuestas anteriores de la implementación utilizada. |
| `legacy/modular/styles/` | Estilos alternativos `base.css` y `layout.css`, sin carga desde las páginas actuales. |
| `legacy/console/` | `main.cpp` y `mibolsillo.cpp`, programas diferentes de consola. Compílelos por separado. |

Los puentes CSS archivados conservan sus importaciones relativas hacia `styles/`. Su presencia permite consultar la compatibilidad anterior, mientras que las interfaces actuales cargan los estilos directamente.

Ejemplo de compilación de cada consola, desde la raíz, con un compilador C++17:

```sh
g++ -std=c++17 -Wall -Wextra legacy/console/main.cpp -o finanzas.exe
g++ -std=c++17 -Wall -Wextra legacy/console/mibolsillo.cpp -o mibolsillo.exe
```

La carpeta `qt_app/` tiene como destino predeterminado un lanzador de la aplicación HTML completa: `WebAppLauncher` inicia o reutiliza el servidor original y abre `index.html` en una ventana de aplicación de Edge/Chrome. Usa el mismo `database/mibolsillo.sqlite`; no duplica las funciones financieras en QML ni impone otro inicio de sesión. `CMakeLists.txt` y `GestorFinanciero.pro` son las entradas Qt. El experimento C++/QML reducido se conserva bajo la opción `MIBOLSILLO_BUILD_NATIVE_PROTOTYPE`, desactivada por defecto, con base independiente. Los servicios históricos MySQL siguen conservados e inactivos. Android completo utiliza el proyecto Capacitor `android/`. Consulte [la guía Qt y HTML](../qt_app/README.md).

## Pruebas y documentación

`tests/*.test.cjs` cubre el núcleo web y reglas empresariales; `tests/helpers/` contiene utilidades de prueba. `test_dates.js` comprueba las fechas y `test_shared.js` el núcleo histórico. Los comandos completos y la verificación de navegador están en [README](../README.md).

Las suites `tests/*.browser.cjs` abren PC y móvil, verifican acciones y resultados y generan capturas o exportaciones en `tmp/`. Esos archivos son salidas de verificación, están ignorados por Git y no forman parte del código de la aplicación.

`tests/business-chronology.test.cjs` comprueba fechas de anulación y la defensa de relaciones del servidor; `tests/rate-limit-client.test.cjs` verifica la espera HTTP 429 sin reenvíos automáticos. `tests/business-recovery.browser.cjs` reproduce cobros futuros rechazados y recuperación por cuota en formularios PC/móvil con SQLite aislado; forma parte de `npm run test:browser`.

Los documentos actuales son [la auditoría de Mi Negocio](MI_NEGOCIO_AUDITORIA.md) y [la guía de facturación simulada](FACTURACION_SIMULADA.md). `docs/historial/` conserva los informes y notas anteriores con un aviso visible: sus referencias, resultados de pruebas y pendientes corresponden a la revisión que describen. Para decidir qué archivo editar, use este mapa y los scripts declarados en los HTML actuales.


## Receta y fabricación

- `src/domains/business/productionCostDomain.js`: estimación decimal y validación compartida con servidor.
- `src/domains/business/productionCommands.js`: órdenes, fabricación, reversión y aceptación explícita de precios, dentro de los comandos existentes.
- `src/ui/views/business/businessProductionView.js`: formularios y consultas comunes a PC y móvil; `businessWorkspace.js` coordina la sección Receta y su navegación.
- `tests/production-expansion.test.cjs`, `tests/production-expansion.browser.cjs`: casos ficticios y flujo autenticado con SQLite temporal.
- [Informe de Receta](AMPLIACION_RECETA.md) y [manual](MANUAL_USUARIO.md): modelo, uso, reglas, verificación y límites.


## Papelera de Mi Negocio

El menú final se declara en `desktop.html`; móvil añade el panel en `mobile.html` y el acceso final en `src/utils/mobile.js`. `businessWorkspace.js` coordina los formularios y `businessWorkspaceScreens.js` muestra la búsqueda, filtro por tipo y acciones. Las reglas se comparten en `businessCommands.js`, con referencias históricas y confirmación del repositorio. Pruebas específicas: `tests/business-trash.test.cjs` y `tests/business-trash.browser.cjs` (`npm run test:trash:browser`).


## Plan personal y filtros de consulta

- `src/domains/personal/planningDomain.js`: configuración mensual, copias de planes y rangos de fechas/semana ISO.
- `src/ui/shared/personalPlanner.js`, `styles/personalPlanner.css`: editor y consultas comunes a ambas interfaces, coordinados por la fachada y los controladores activos.
- `tests/personal-planning.test.cjs`, `tests/personal-planning.browser.cjs`: recurrencia e historial, guardado fallido/reintento, formulario principal y consultas con SQLite temporal.

## Experiencia y accesibilidad de formularios

- `src/domains/user/navigationDomain.js`: destinos permitidos, compatibilidad con cuentas sin preferencia y equivalencias entre PC y móvil, sin DOM ni persistencia propia.
- `src/ui/shared/navigationMemory.js`: coordinación visual de la última pantalla y subpestaña, confirmada por `FinanzasCore.guardarNavegacion` y la unidad de trabajo compartida. La preferencia opcional `navegacion` se conserva por cuenta dentro del agregado SQLite; no existe un almacén de navegación alternativo.
- `tests/navigation-memory.test.cjs`, `tests/navigation-memory.browser.cjs`: orden de cambios, errores y reintentos, reapertura real del navegador y servidor, equivalencia de vistas y aislamiento de cuentas. Ejecutar `npm run test:navigation:browser`.

- `src/ui/shared/accessibleDialogs.js`: apertura y cierre de diálogos personales, foco, Escape, recorrido con Tab y fondo inactivo. Se carga antes de ambos controladores.
- El mismo módulo coordina el cierre exterior de diálogos nativos y paneles móviles, reutilizando su cancelación y las protecciones de operación pendiente.
- `src/ui/shared/loadingFeedback.js`, `styles/loadingFeedback.css`: espera animada compartida por las tres entradas. Observa el contador neutro de solicitudes de `MiBolsilloApi`, los eventos de persistencia y el estado ocupado de formularios; no observa datos ni reintenta operaciones.
- `src/ui/shared/formOperations.js`: conserva la identidad del intento, evita doble envío y muestra errores vinculados al campo y estado ocupado. El cierre voluntario no descarta una operación pendiente o incierta.
- `src/ui/shared/personalExperience.js`: guía inicial opcional de Finanzas Personales, sin persistir preferencias ni crear operaciones al abrir formularios.
- `src/ui/shared/persistenceStatus.js`: indicadores y recuperación suscritos al almacenamiento compartido; «Datos guardados» depende de su confirmación.
- `tests/usability.browser.cjs`: acciones rápidas, foco y teclado, validación, guardado ocupado y persistencia tras recarga con SQLite temporal en PC, vista compacta y móvil. Se ejecuta con `node tests/usability.browser.cjs`, usando las mismas variables de Playwright de las otras suites.
- `tests/cross-tab-personal.test.cjs`, `tests/sqlite-async.test.cjs`: precondiciones del editor y mes bajo bloqueo, lecturas HTTP fuera de orden y protección del resultado de PATCH.
- `tests/cross-tab-persistence.browser.cjs`: dos pestañas PC/móvil sobre SQLite ficticio, conflictos de edición y presupuesto, respuestas atrasadas, reintento incierto con la misma clave, recarga y cierre de sesión. `npm run test:cross-tab:browser` lo ejecuta de forma independiente; también forma parte de `test:personal:browser`.

## Escritura de importes

- `src/ui/shared/moneyInputs.js`: edición numérica compartida con miles por puntos y coma decimal, sin añadir decimales cero. Se carga después de `businessNumbers.js`, antes de sus consumidores, en PC y móvil.
- Los importes personales declaran `data-money-scale="2"`; negocio utiliza `data-bm-number="money"` o `data-money-scale="4"`. Cantidades y porcentajes utilizan `data-number-scale`, `data-bm-number="quantity"` o `data-prod-number`, con lectura localizada explícita en la presentación. El lector canónico histórico de cantidades sigue independiente para no reinterpretar modelos persistidos.
- Los controladores personales convierten con `FinanzasMoneyInputs.number`; negocio conserva sus lectores decimales. El formato visible no se guarda como un segundo dato financiero.

## Preparación Android conectada

`src/utils/apiEnvironment.js` y `apiClient.js` configuran y resuelven el transporte compartido. `scripts/backend/android-origin.cjs` aplica CORS específico de Capacitor sin sustituir autorización. `tests/android-api.test.cjs` y `android-api.browser.cjs` verifican guardas y el cliente con un backend sintético; no acreditan un teléfono conectado a Internet.

## Verificación de correo

## Catálogo y ventas mixtas — Fase 1 de evolución

- `src/domains/business/catalogDomain.js`: tipos compatibles, costos de servicio, tarifas y clasificación histórica; usa la aritmética empresarial existente.
- `src/domains/business/catalogValidation.js`: validación pura de catálogo, facturas, ventas y costos relacionados, con índices temporales. No es un repositorio ni conserva estado.
- `src/ui/views/business/catalogView.js`: formulario compartido para productos, servicios, fabricados y materias primas.
- `tests/commercial-catalog.test.cjs`: contratos nuevos, errores atómicos, historial, tarifas y precisión.
- `tests/commercial-catalog.browser.cjs`: servicios y ventas mixtas en PC, tableta y móvil sobre SQLite ficticio; incluido en `npm run test:browser`.

## Verificación de correo

`scripts/email-delivery.cjs` adapta SMTP privado, `email-code-store.cjs` gestiona códigos/límites persistentes. Esquema explícito: `scripts/persistence/email-code-schema.cjs`. La vista compartida `accountAccess.js` integra registro y recuperación. Ver `VERIFICACION_CORREO.md`.

`scripts/local-email-config.cjs` y `read-local-email-secret.ps1` conectan el arranque CLI/Qt con la activación privada y las claves DPAPI, sin migrar ni enviar correo al iniciar. `scripts/activate-email-schema.cjs` es la intervención administrativa explícita con respaldo, ensayo, recuperación y comparación de datos; no se importa desde el runtime ni sustituye la restricción de fase 6. `tests/email-activation.test.cjs` usa únicamente bases y claves ficticias.
