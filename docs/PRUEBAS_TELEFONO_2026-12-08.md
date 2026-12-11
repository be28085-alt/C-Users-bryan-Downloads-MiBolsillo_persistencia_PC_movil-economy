# Pruebas de funcionamiento en teléfono físico — 8 de diciembre de 2026

Estado: pruebas ejecutadas en el Motorola físico. **20 grupos funcionales aprobados y 4 descargas fallidas** (JSON, CSV, XML y PDF). No se afirma que todas las opciones o combinaciones del programa estén aprobadas. Resultados consolidados en `tmp/android-phone-resultados-consolidados.json`.

## Preparación verificada

- ADB detectó y autorizó un Motorola edge 50 fusion físico.
- Se verificó el certificado de la instalación anterior y se conservó la firma de depuración de Android Studio. Actualización mediante `adb install -r`: Success, sin desinstalar ni borrar datos.
- APK `dist/apk/MiBolsillo-telefono-20261208.apk`; SHA-256 `0c8d44856f28418617a8fbdd6379cb7f28b693266f290f5cd938898045561620`. Incluye la Fase 1 de servicios y ventas mixtas. Gradle aprobado en 59 segundos, 93 tareas.
- Se inició otro servidor HTTPS temporal, con una base SQLite nueva y ficticia bajo `tmp/android-device-session-NkLzBA/`. El marcador local es `tmp/android-device-current-20261208.json`. No se usó la base financiera real ni se alteró el servidor de pruebas anterior. Este entorno no envía correo.
- Se abrió la app y se conectó al WebView real mediante CDP sobre ADB. El documento activo fue `https://localhost/`, título MiBolsillo, con el formulario de acceso de la APK.

## Incidencia inicial superada

La primera pulsación sobre Crear cuenta no se pudo completar. La comprobación posterior mostró `mWakefulness=Dozing` y la pantalla de bloqueo de Android. El propietario desbloqueó el teléfono y se continuó. No se clasifica como defecto de MiBolsillo ni se intentó eludir el bloqueo.

## Batería ejecutada

Arnés: `tmp/android-phone-functional.cjs`. Crea una cuenta ficticia en el entorno aislado y opera sobre el WebView instalado, sin sustituirlo por Chrome de escritorio. Reutiliza los recorridos de formularios de la simulación comercial. Las lecturas de negocio se filtran al negocio activo únicamente para comparar cantidades; las escrituras y confirmaciones se realizan contra SQLite del servidor.

- Registro/acceso y comprobación del modo SQLite del servidor.
- Finanzas personales: ingreso, gasto, presupuesto, meta, deuda y abono; saldo esperado e independencia respecto a negocio.
- Piscinas: catálogo, dos proveedores, compras con saldos, ventas con varios artículos, cobros y gastos.
- Almacén: cantidades fraccionarias, compras, ventas y pago de personal.
- Comidas rápidas: insumos, recetas, producción, cocina, meseros, ventas y costos sin duplicación.
- Servicios y venta mixta sin existencias ficticias; repetición de un cobro con clave estable.
- HTTP 503 durante el guardado, formulario conservado y reintento sin duplicar el gasto.
- Navegación por los dos espacios y consultas de gestión e informes.
- Cierre forzado, reapertura, sesión, última pantalla y comparación del documento confirmado.

El arnés mantuvo temporalmente la pantalla activa durante alimentación USB y volvió a desactivar esa opción al terminar. No desactivó PIN/huella ni eludió el bloqueo.

Esta batería no certifica todas las combinaciones ni funciones futuras. El servidor requiere mantener encendido el PC y el túnel; no es hosting productivo ni SQLite nativo Android. Las pruebas operaron el WebView real de la APK mediante CDP/ADB, con capturas de la pantalla nativa; no sustituyen una aceptación táctil manual prolongada.

## Resultados financieros comprobados

Todos los importes son COP y los registros son ficticios. Se trabajó en negocios distintos de una misma cuenta de ensayo, sin mezclar movimientos personales.

| Recorrido | Resultado |
| --- | --- |
| Personal | Ingreso 700.000, gasto 125.000, abono de deuda 10.000: saldo 565.000. Presupuesto 300.000, meta 20.000 y deuda pendiente 40.000. Después se probó saldo inicial de 5.000 desde Perfil. |
| Piscinas | Ventas 440.000, utilidad 148.000, flujo −570.000; proveedores y cartera saldados. |
| Almacén | Ventas 604.500, utilidad 208.500, flujo −655.500; cable fraccionario y pago al bodeguero correctos. |
| Comidas rápidas | Fabricación de 20 hamburguesas y 30 porciones; ventas de 15 hamburguesas, 18 porciones y 14 gaseosas. Ventas 326.000, utilidad 143.900, flujo −155.000. Cocina y meseros sin duplicar costos. |
| Servicios y venta mixta | Venta 320.000, costo 135.000, cobro de 100.000 y pendiente 220.000. Repetir la misma clave de cobro conservó un solo pago. El servicio no generó movimientos de inventario. |

El flujo negativo de los negocios de mercancías refleja compras pagadas de existencias aún no vendidas; no se interpretó como utilidad ni saldo bancario. Las ventas facturadas de estos ejemplos utilizaron impuesto 0 para aislar la simulación, sin establecer un tratamiento tributario real.

## Otros controles aprobados

- Registro y conexión autenticada a SQLite del servidor desde la APK.
- Fallo HTTP 503 simulado al guardar el gasto en cada negocio: datos confirmados intactos, descripción conservada y un único gasto tras reintentar.
- Consulta de 24 destinos de navegación entre espacios personales, negocio y pestañas de gestión. Esto acredita apertura de vistas, no cada acción interna de cada pantalla.
- Cierre forzado del proceso Android y reapertura: sesión conservada, documento financiero idéntico y vuelta a Mi Negocio/Inventario.
- Edición y eliminación de un movimiento temporal: saldo final conservado.
- Edición, archivo, recuperación y eliminación de un artículo sin historial.
- Perfil: nombre y saldo inicial confirmados y conservados tras recarga.
- Cierre de formulario al pulsar fuera, sin crear registros.
- Indicador de carga visible durante una lectura retrasada y oculto al terminar.
- Respaldo creado desde Perfil y listado correctamente.
- Restauración confirmada sobre la cuenta ficticia: retiró el gasto temporal de ensayo y conservó exactamente movimientos y ventas respaldados.
- Cierre de sesión ocultó finanzas; una contraseña incorrecta fue rechazada; el acceso correcto recuperó los registros existentes.
- Recuperación mostró correctamente que el envío por correo está deshabilitado en este servidor de prueba. No acredita entrega de códigos ni restablecimiento real.
- Inspección de SQLite en modo de lectura: integridad y claves foráneas correctas; las tres cuentas ficticias del entorno pasaron validación financiera estricta. Se obtuvo snapshot separado en `tmp/android-phone-sqlite-cuJ6Hb/`.

## Hallazgos

### P1 — Descargas canceladas en la APK

Se pulsaron los botones reales y se observaron eventos de descarga cancelados. Se comprobó después la ausencia de los archivos esperados en `/sdcard/Download/`:

- Respaldo JSON: `mibolsillo-respaldo-<id-de-la-copia>.json`.
- Movimientos CSV: `movimientos_gestor_financiero_2026-12-08.csv`.
- XML: `SIM-FV-000002-SIN-VALIDEZ-FISCAL.xml`.
- PDF: `SIM-FV-000002-SIN-VALIDEZ-FISCAL.pdf`.

En PDF/XML se verificó antes que el negocio activo coincidía con el de la factura y que esta podía consultarse. La generación de un Blob/enlace o un mensaje «Copia descargada» no demostró que Android guardara el archivo. Crear/restaurar el respaldo en el servidor sí pasó: el fallo se encuentra en su entrega como archivo al dispositivo. Debe revisarse la integración nativa de almacenamiento/compartir/descarga y confirmar el archivo antes del mensaje de éxito. Las facturas siguen siendo simuladas, sin validez fiscal.

### P2 de claridad — Mensaje de almacenamiento incorrecto

Una captura de la app mostró «Guardado y verificado en el almacenamiento local», aunque el adaptador reportó SQLite del servidor y los registros se confirmaron por HTTPS. El texto procede de `src/ui/views/business/businessWorkspace.js`. No se observó una caída a almacenamiento del navegador; debe corregirse el mensaje para reflejar el backend real.

## Evidencia y separación de incidencias del arnés

| Evidencia | Contenido válido |
| --- | --- |
| `tmp/android-phone-functional-annHj2/` | Registro, personal y piscinas aprobados; luego se interrumpió la conexión de depuración durante almacén. |
| `tmp/android-phone-functional-QW1Zhp/` | Almacén, comidas, servicios/mixta, navegación y cierre/reapertura aprobados. |
| `tmp/android-phone-additional-j4gitl/` | Ocho grupos adicionales aprobados; primer intento de exportaciones. |
| `tmp/android-phone-additional-CjobC3/` | JSON y CSV cancelados y archivos ausentes en Android. |
| `tmp/android-phone-additional-5aCuxq/` | XML/PDF de la factura del negocio correcto cancelados y archivos ausentes. |
| `tmp/android-phone-additional-YasrYD/` | Cuatro controles de sesión/contraseña/disponibilidad de correo aprobados. |

Las capturas `piscinas-android.png`, `almacen-android.png`, `comidas-android.png` y `reapertura-android.png` se obtuvieron con `adb screencap` del dispositivo físico. `tmp/android-phone-final.png` deja evidencia del informe de comidas rápidas seleccionado al terminar.

El primer importador del arnés llegó a ejecutar pruebas de escritorio: se detuvo y corrigió. Esos resultados se excluyen de las pruebas del teléfono. También se corrigieron selectores personales (ID frente a nombre). En la reanudación, un control inicial esperaba cero movimientos aunque ya existían tres de la prueba anterior; ese rechazo era una expectativa incorrecta del arnés, no pérdida de datos. Los primeros intentos de PDF/XML no seleccionaron adecuadamente el negocio y se excluyeron; la reproducción posterior sí llegó a los botones correctos y confirmó la cancelación del archivo. Los registros originales se conservaron y el consolidado selecciona explícitamente las comprobaciones válidas.

Una interrupción dejó una venta de ensayo en otro negocio ficticio. No se borró para ajustar conteos; las verificaciones financieras por negocio se realizaron sobre el recorrido completado y la restauración comparó el documento real respaldado. No se atribuye esa preparación interrumpida a una duplicación accidental de la app.

## Pendientes y límites

No se verificaron envío real de correo, recuperación con código, selector nativo para restaurar un archivo externo, impresión física, rotación/botón Atrás en todos los diálogos, uso offline completo, ejecución prolongada ni todas las combinaciones de filtros/acciones. Los permisos de colaboradores y otras funciones futuras no se marcaron como implementados. Parte de las pruebas usa formularios y parte comandos públicos dentro del WebView; no todo fue una secuencia de toques manuales.

No se modificó código funcional de la app en esta ronda: se actualizó la APK con la Fase 1 ya implementada, se prepararon arneses y se documentaron resultados. La prioridad antes de distribución es resolver las descargas Android y su confirmación, corregir el mensaje del almacenamiento y repetir los casos fallidos. No se inició la Fase 2.
