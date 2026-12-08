# Segunda prueba compleja de negocios — 7 de diciembre de 2026

Se repitió la auditoría después de las correcciones y se amplió con concurrencia entre tres cajas, navegadores independientes, respuestas perdidas después del COMMIT y reapertura del servidor. **No se reprodujeron defectos nuevos de la aplicación en esta ejecución.** Se utilizaron datos ficticios, cuentas aisladas y archivos nuevos bajo `tmp/`; no se modificó código de la aplicación ni la base financiera real.

## Resultados

| Verificación ejecutada | Resultado | Evidencia local |
| --- | --- | --- |
| Repetición adversaria de dominio | 54/54 | `tmp/negocios-adversarios-domain-DfXcB9/resultados.json` |
| Repetición adversaria con SQLite y navegador | 36/36 | `tmp/negocios-adversarios-browser-rxYJOe/resultados.json` |
| Formularios que antes admitían cobros anteriores a emisión | 2/2 | `tmp/negocios-adversarios-browser-Ji1Q0x/resultados.json` |
| Casos nuevos: siete escenarios en PC y móvil | 14/14 | `tmp/segunda-compleja-RkAEwl/resultados.json` |
| Dispositivos independientes, PC y móvil | 2/2 | `tmp/segunda-compleja-qds7en/resultados.json` |
| Cálculo fraccionario con tres semillas por entrada | 6/6 corridas, 1.200 operaciones nuevas | `tmp/segunda-decimal-MAPUFE/resultados.json` |
| Inspección directa después de cerrar los servidores nuevos | 16/16 bases, 18 cuentas | `verificacion-sqlite.json` en ambos directorios `segunda-compleja` anteriores |
| Suite de persistencia entre pestañas | PC y móvil aprobados | `tmp/cross-tab-persistence-iqQZQO/results.json` |
| Suite de fabricación, pagos y recuperación | PC y móvil aprobados | `tmp/production-browser-M98gGt/`, `tmp/segunda-produccion.log` |
| Suite de cronología y recuperación HTTP 429 | PC y móvil aprobados | `tmp/business-recovery-wfT4Aw/`, `tmp/segunda-recuperacion.log` |
| `npm test` | 275/275; compartidas y fechas aprobadas | `tmp/segunda-general.log` |

Las primeras cinco filas reúnen **108 comprobaciones de negocios**: 92 repetidas y 16 nuevas. Las corridas decimales y suites adicionales se informan por separado para evitar confundir operaciones, aserciones y recorridos completos.

## Escenarios nuevos y resultados financieros

Se ejecutaron en `desktop.html` a 1366 px y `mobile.html` a 390 px, contra SQLite real del servidor de ensayo.

| Escenario | Resultado comprobado en ambas entradas |
| --- | --- |
| Tienda: tres cajas venden tres unidades cada una de un stock de cinco | Una venta confirmada, dos rechazos; existencias finales: 2. |
| Piscinas: tres cajas intentan cobrar 20 COP cada una de una venta de 30 COP | Un cobro de 20, dos rechazos; pendiente: 10. |
| Piscinas: cobrar y anular la misma venta simultáneamente | En esta ejecución, el cobro de 10 precedió a la anulación; devolución de 10, pendiente cero e inventario repuesto a 5. No se perdió el cobro ni se duplicó la devolución. |
| Costura: tres cajas finalizan la misma orden con claves distintas | Una fabricación; consumo de 2,5 unidades; materia prima final: 2,5; terminados: 2. |
| Distribuidora: compra de dos unidades confirmada cuya respuesta se pierde, seguida de otra compra y reapertura del servidor | Dos compras conservadas; stock final 8. Repetir la intención original antes y después de recargar no creó otra compra. |
| Tienda: devolución confirmada cuya respuesta se pierde y reapertura del servidor | Una devolución de 30 COP; stock repuesto a 5. Reintentar y recargar no duplicaron la devolución. |
| Multiempresa: otra cuenta intenta usar identificadores ajenos y declarar otra cuenta activa | Lectura manipulada rechazada con HTTP 401; venta con producto ajeno rechazada; ambos documentos financieros intactos. |
| Tres dispositivos independientes compran sobre la misma revisión | Se retuvieron las tres solicitudes PATCH hasta que llegaron juntas. Un escritor confirmado y dos conflictos; reintentos explícitos con las claves originales conservaron tres compras y stock 11. |

Los tres dispositivos son contextos Chromium separados con la misma sesión ficticia, sin compartir WebStorage ni Web Locks entre contextos. Esto fuerza la defensa de revisión del servidor además del bloqueo que se comprueba entre pestañas del mismo contexto. No equivale a tres teléfonos físicos.

Después de cada escenario se recargó la entrada y se compararon productos, ventas, compras, cobros, producciones y devoluciones entre memoria y el documento confirmado. Finanzas Personales permaneció intacta. Con los servidores cerrados, las 16 bases nuevas pasaron `PRAGMA quick_check`, `PRAGMA foreign_key_check` y la validación financiera estricta; no hubo existencias negativas.

## Precisión y recarga

El ensayo adicional usó semillas 42, 98765 y 20261207, con 200 compras/ventas fraccionarias por semilla y por entrada. Cada paso comparó cantidad y costo promedio con un oráculo independiente de enteros escalados BigInt; cada venta comparó su costo histórico. El cálculo respeta el subtotal de compra redondeado a centavos antes del costo promedio a cuatro decimales. Se reabrió el núcleo desde el almacenamiento ficticio cada 50 operaciones: 24 reaperturas en total. No se almacenó BigInt.

PC y móvil produjeron los mismos resultados para cada semilla. Estos son ensayos del dominio y su almacenamiento simulado; las pruebas de navegador y las inspecciones directas anteriores son las que demuestran la persistencia SQLite.

## Incidencias del ensayo

- El primer arnés de aislamiento esperaba HTTP 403 al manipular la cuenta activa. El contrato vigente devuelve 401. Se revisó el controlador, se corrigió exclusivamente esa expectativa del arnés y se repitió la matriz completa: 14/14. El registro inicial permanece en `tmp/segunda-compleja-ncZStD/`; no se contabiliza como defecto de la aplicación.
- El entorno restringido impidió conectar a localhost (`EACCES`) en los primeros intentos de navegador y de suite general. Con la autorización de ejecución correspondiente, las pruebas se repitieron y completaron correctamente. No se cambiaron las guardas ni las cuotas de la aplicación.
- La pérdida de respuesta se inyectó después de comprobar HTTP 200 del servidor. La capa existente pudo reconciliar el resultado y no necesariamente mostró un error al usuario; se verificó la ausencia de duplicación, no la obligación de mostrar un fallo cuando ya existe confirmación recuperada.

## Alcance pendiente

La reapertura de los casos nuevos cerró ordenadamente el servidor y abrió otra conexión al mismo archivo SQLite; no simula un apagón del sistema durante COMMIT. No se ejecutaron teléfono físico, APK instalada, Internet inestable real, SMTP real, certificación fiscal, estrés prolongado ni penetración exhaustiva. La observación anterior sobre cálculo masivo sigue abierta: esta ejecución no establece capacidad de producción ni rendimiento con grandes bases.

Reproducción local de los ensayos nuevos: `node tmp/segunda-prueba-compleja.cjs`, `node tmp/segunda-prueba-decimal.cjs` y `node tmp/segunda-verificar-sqlite.cjs <directorio-del-ensayo> <cantidad-de-bases>`. Requieren Playwright/Chromium disponibles y permiso para conectarse a los servidores localhost ficticios. Los arneses y artefactos bajo `tmp/` están ignorados por Git.
