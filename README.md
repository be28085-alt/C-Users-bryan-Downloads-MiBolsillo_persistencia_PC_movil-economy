# MiBolsillo

Aplicación de Finanzas Personales y Mi Negocio con acceso por cuenta y SQLite local. Comparte reglas y datos entre sus distribuciones de PC y móvil. La entrada se adapta al ancho sin selector de plataforma ni recargas al redimensionar. Cada usuario tiene su propio estado persistente; consulte [Cuentas y migración](docs/CUENTAS_Y_MIGRACION.md).

## Abrir la aplicación

Para guardar en SQLite, instale Node.js 24.22 o posterior, instale las dependencias del proyecto y ejecute desde la raíz:

```sh
npm start
```

Abra [MiBolsillo adaptable](http://127.0.0.1:5500/), que carga `desktop.html` y adapta el mismo documento al ancho, o las entradas directas [PC](http://127.0.0.1:5500/desktop.html) y [móvil](http://127.0.0.1:5500/mobile.html). `npm run start:sqlite` inicia el mismo servidor. La información se guarda en `database/mibolsillo.sqlite`, compartida por ambas interfaces, y puede inspeccionarse en DB Browser for SQLite. Mantenga el servidor funcionando durante el uso. Consulte [la guía de SQLite](docs/SQLITE.md) para migrar datos, consultar la base y crear respaldos.

Al abrir aparece Iniciar sesión / Crear cuenta; una sesión válida entra directamente. Live Server, un servidor estático y `file://` no proporcionan la API de cuentas y no permiten cargar las finanzas privadas. Los datos antiguos del navegador se conservan, pero se deben migrar después de identificar al propietario.

No hay sincronización con la nube ni entre dispositivos. El paquete Android independiente aún requiere integrar acceso/SQLite nativo o una API segura; no se presenta como listo para utilizar cuentas sin un backend. Desde el perfil puede cerrar sesión y cambiar sus preferencias; se retiró el apartado de gestión y respaldo. Ante un error de persistencia, conserve la pestaña y use las opciones de recuperación del aviso de guardado.

## Dónde está cada cosa

Para preparar una instalación pública con disco persistente, consulte [Despliegue de producción](docs/DESPLIEGUE_PRODUCCION.md). `npm run build:server` genera una entrega verificable sin bases ni credenciales. El inicio productivo requiere configuración explícita y HTTPS; la guía incluye las comprobaciones pendientes en el servidor real.

| Ruta | Contenido |
|---|---|
| `index.html`, `desktop.html`, `mobile.html` | Entrada adaptable e interfaces web activas completas |
| `src/utils/desktop.js`, `src/utils/mobile.js` | Controladores activos de PC y móvil |
| `src/domains/` | Reglas personales, empresariales y de usuario |
| `src/services/`, `src/storage/` | Fachada y normalizador del agregado, exportaciones, unidades de trabajo personal/empresarial y adaptadores de persistencia |
| `src/invoicing/` | Facturación simulada y exportación de documentos |
| `src/ui/`, `styles/` | Vistas compartidas, avisos y estilos de las interfaces |
| `android/`, `capacitor.config.json` | Proyecto Android de desarrollo y configuración de Capacitor |
| `scripts/build-android-web.cjs` | Empaqueta las entradas activas para Android en `dist/android-web/` |
| `scripts/serve-sqlite.cjs`, `scripts/backend/` | Composición del servidor local, adaptadores HTTP y repositorio SQLite; seguridad y repositorio por cuenta en módulos privados de `scripts/` |
| `database/mibolsillo.sqlite` | Base local generada al iniciar el servidor; datos privados, excluidos de Git |
| `tests/`, `test_shared.js`, `test_dates.js` | Pruebas automatizadas; `test_shared.js` conserva cobertura del núcleo histórico |
| `docs/` | Guías actuales; las revisiones anteriores están en `docs/historial/` |
| `legacy/web/` | Implementaciones web anteriores y puentes CSS, conservados sin cargarlos en las páginas activas |
| `legacy/modular/` | Módulos y estilos alternativos que las páginas actuales no cargan |
| `legacy/console/` | Dos programas C++ independientes, conservados completos |
| `qt_app/` | Lanzador Qt de la aplicación HTML completa; conserva el prototipo QML independiente como opción |
| `database/gestor_financiero.sql` | Esquema MySQL histórico independiente y conservado |
| `tmp/` | Capturas y exportaciones generadas por las pruebas de navegador; ignoradas por Git |

El orden de carga de los scripts está declarado en cada HTML. Mantenga las funciones equivalentes en PC y móvil y la separación de Finanzas Personales y Mi Negocio. Las nuevas correcciones de la web deben realizarse en los archivos activos de `src/`.

## Verificar cambios

Desde la raíz, con Node.js y las dependencias del proyecto instaladas (por ejemplo, `pnpm install --frozen-lockfile`):

```sh
node --test tests/*.test.cjs
node test_shared.js
node test_dates.js
```

`npm test` ejecuta los mismos comandos. Para verificar los flujos reales de PC y móvil con Playwright disponible:

```sh
npm run test:browser
npm run test:personal:browser
```

Las pruebas de navegador admiten `PLAYWRIGHT_MODULE` para localizar Playwright y `PLAYWRIGHT_CHROME` para indicar el ejecutable del navegador. Generan sus resultados en `tmp/`.

Para revisar el código propio con las dependencias de desarrollo instaladas:

```sh
npm run quality
npm run quality:metrics
```

`quality` ejecuta ESLint y la comprobación de formato de Prettier. Las métricas analizan sintaxis sin ejecutar la aplicación ni abrir SQLite; `npm run quality:metrics -- --ref <commit>` permite medir una revisión anterior con el mismo criterio. Para aplicar correcciones revisables están `npm run lint:fix` y `npm run format`. Estos controles excluyen datos privados, código de terceros, archivos generados y versiones archivadas; no sustituyen las pruebas funcionales. Consulte los estándares antes de introducir módulos o cambiar contratos.

La regresión personal comprueba los formularios de movimientos, metas, aportes, deudas, abonos, presupuesto y perfil en PC y móvil. Simula errores de escritura, conserva los campos para reintentar y comprueba SQLite después de recargar y reiniciar el servidor. Los resúmenes de ingresos, gastos y presupuesto usan el mes seleccionado; el saldo disponible conserva todos los movimientos. El correo editado en Perfil pasa a ser el correo de inicio de sesión después de confirmar el guardado.

## Alcance y documentación

Para aprender a registrar tus finanzas personales y operar Mi Negocio con ejemplos, consulta el [Manual de uso](docs/MANUAL_USUARIO.md).

Las mediciones locales de fase 7 están en [Rendimiento](docs/RENDIMIENTO.md) y [Pruebas de carga](docs/PRUEBAS_CARGA.md). Los scripts `perf:*` requieren una salida bajo `tmp/` y crean únicamente bases/cuentas sintéticas locales. No son pruebas contra el hosting ni una garantía de capacidad de producción. Consulte la [auditoría de fase 7](docs/AUDITORIA_FASE_7.md).

Para inspeccionar o planificar cambios de esquema sobre una base ficticia existente:

```sh
npm run db:inspect -- --db tmp/ensayo/synthetic.sqlite
npm run db:migrations -- --db tmp/ensayo/synthetic.sqlite
```

El diagnóstico es de lectura y no publica registros. La herramienta de migraciones solo planifica por defecto; `--apply` admite exclusivamente copias aisladas bajo `tmp/`, conserva una instantánea previa y no se ejecuta al iniciar la aplicación. La fase 6 no aplica migraciones ni reparaciones a los datos reales. Consulte las guías de integridad y migraciones antes de usar estas herramientas.

Mi Negocio incluye inventario, ventas, compras, contactos, cartera, gastos, empleados, producción, informes y facturación simulada. Los PDF y XML de facturación son de simulación; la integración DIAN, autenticación remota, sincronización entre equipos y nómina legal requieren trabajo adicional.

Desde Inventario, «+ Producto» permite registrar una compra y crear sus productos y proveedores sin perder los datos del formulario. Informes reúne el historial de compras y el directorio de proveedores en «Compras y proveedores», y el directorio de clientes en «Ventas y clientes».

Los importes de Mi Negocio se muestran como `10.490.00 COP`, siempre con dos decimales para los centavos. Al escribir un precio, `10.490` equivale a 10490 pesos; también se aceptan `10.490.00` y `10.490,00`. Las cantidades admiten punto o coma decimal y hasta cuatro decimales. Cada producto tiene una unidad seleccionable (unidades, kg, g, l, ml, m, m², m³, piezas, paquetes, cajas o pares) y admite unidades personalizadas. Las existencias se resumen por unidad; cambiar la etiqueta no convierte cantidades ni modifica los documentos históricos.

- [Arquitectura, contratos y desarrollo de módulos](docs/ARQUITECTURA.md)
- [Estructura y responsabilidades del código](docs/ESTRUCTURA_PROYECTO.md)
- [Estándares de código y herramientas de calidad](docs/ESTANDARES_CODIGO.md)
- [Convenciones de desarrollo y revisión de cambios](docs/CONVENCIONES_DESARROLLO.md)
- [Auditoría de calidad de fase 5](docs/AUDITORIA_FASE_5.md)
- [Base de datos y límites de SQLite](docs/BASE_DE_DATOS.md)
- [Modelo real y diccionario de datos](docs/MODELO_DATOS.md)
- [Integridad financiera y diagnóstico](docs/INTEGRIDAD_FINANCIERA.md)
- [Migraciones explícitas y recuperación](docs/MIGRACIONES.md)
- [Ensayos de respaldo y restauración](docs/RESPALDOS_RECUPERACION.md)
- [Auditoría de persistencia de fase 6](docs/AUDITORIA_FASE_6.md)
- [Auditoría de arquitectura de fase 4](docs/AUDITORIA_FASE_4.md)
- [Seguridad y pendientes operativos](docs/AUDITORIA_SEGURIDAD_FASE_3.md)
- [Proyecto Android y preparación para Google Play](docs/ANDROID.md)
- [Uso de SQLite y DB Browser](docs/SQLITE.md)
- [Acceso, aislamiento por usuario y migración con respaldo](docs/CUENTAS_Y_MIGRACION.md)
- [Plan de almacenamiento local y en la nube](docs/ALMACENAMIENTO_LOCAL_Y_NUBE.md)
- [Registro de la limpieza y archivos conservados](docs/AUDITORIA_LIMPIEZA.md)
- [Auditoría de Mi Negocio y reglas de persistencia](docs/MI_NEGOCIO_AUDITORIA.md)
- [Alcance, reglas y límites de la facturación simulada](docs/FACTURACION_SIMULADA.md)
- Historial: [documentación técnica](docs/historial/Documentation.md), [informe académico](docs/historial/INFORME_ACADEMICO.md), [corrección de navegación](docs/historial/CORRECCION_NAVEGACION_NEGOCIO.md) y [README anterior](docs/historial/README_ANTERIOR.md).

El destino predeterminado de Qt inicia esta misma aplicación HTML completa, con su servidor y su base SQLite original, y la abre en una ventana de aplicación de Edge o Chrome. Es un lanzador, no un WebView incrustado. Abra `qt_app/CMakeLists.txt` en Qt Creator y consulte [la guía de Qt y HTML](qt_app/README.md). El prototipo QML reducido queda como opción independiente; los programas de consola y el MySQL histórico tampoco sustituyen la aplicación web. Android reutiliza el HTML mediante el proyecto Capacitor existente y aún requiere configurar su entorno para compilar.
