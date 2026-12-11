# Manual de uso de MiBolsillo

Esta guía explica las funciones activas de **Finanzas Personales** y **Mi Negocio** en PC y móvil. Los nombres de los botones pueden cambiar ligeramente según el ancho de pantalla, pero ambas interfaces usan los mismos datos y reglas.

## 1. Abrir la aplicación y entrar

Para usar la versión web con cuentas y base de datos SQLite:

1. Inicia el servidor de la aplicación como se indica en [Abrir la aplicación](../README.md#abrir-la-aplicación).
2. Abre `http://127.0.0.1:5500/` en el navegador. No abras los HTML con `file://` ni uses Live Server: esos modos no proporcionan el acceso privado ni la API de almacenamiento.
3. Elige **Crear cuenta** si es tu primer uso, o **Iniciar sesión** si ya tienes una. Las cuentas nuevas empiezan sin movimientos ni datos de demostración.
4. Mantén funcionando el servidor mientras utilizas la aplicación.

La base de datos de esta instalación local no se sincroniza con la nube ni con otros computadores. Para probar, usa datos ficticios y, si necesitas mantener tu información real separada, una cuenta y base de prueba. Un negocio que ya tenga operaciones conserva su historial y no se puede borrar como si nunca hubiera existido.

## 2. Navegación básica

La aplicación recuerda por cuenta el espacio y la última sección abierta. Si cierras estando en **Mi Negocio → Inventario**, al volver a entrar continúas allí. También conserva las pestañas de Gestión/Receta e Informes y las secciones personales, como Movimientos, Metas o Deudas. En PC y móvil abre la vista equivalente disponible. No se guardan los formularios sin enviar como parte de esta preferencia.

El cambio de pantalla espera la confirmación del almacenamiento. Si falla, se conserva la pantalla anterior y aparece un aviso para reintentar. Si tienes varias pestañas, la última navegación confirmada determina dónde abrirá una nueva ventana; las ventanas que ya están abiertas conservan su pantalla. Los accesos con `?modulo=PERSONAL` o `?modulo=EMPRESARIAL` eligen ese espacio una vez y después se respeta tu navegación más reciente.

La aplicación tiene dos espacios independientes:

- **Personal**: organiza ingresos, gastos, presupuesto, metas y deudas personales.
- **Mi Negocio**: registra la operación de un negocio, sin mezclarla con las finanzas personales.

En PC la navegación aparece en el menú lateral. En móvil se adapta a la pantalla y utiliza la navegación inferior y las opciones del espacio activo. En **Perfil y ajustes** / **Tu espacio** puedes cambiar entre Personal y Mi Negocio. Si aún no tienes un negocio, entra en Mi Negocio y créalo desde **Gestión**.

Los importes son en pesos colombianos (COP). Guarda cada formulario y espera el mensaje de confirmación. Si aparece un error de guardado, conserva la pantalla y sigue las opciones de recuperación del aviso; no repitas el registro a ciegas.

## 3. Finanzas Personales

### Inicio

El resumen presenta los ingresos, gastos, saldo disponible y avance del presupuesto del período. El saldo inicial se configura en el perfil; no lo registres como si fuera un ingreso nuevo.

**Ejemplo:** si al empezar a usar la aplicación ya tienes $800.000 en tu cuenta, registra ese valor como saldo inicial en el perfil. Luego registra cada ingreso y gasto real.

### Registrar ingresos y gastos

1. Abre **Registrar movimiento** (en móvil, el botón de registro).
2. Elige **Ingreso** o **Gasto**.
3. Escribe el valor en COP, el concepto, la categoría, la cuenta y la fecha.
4. Guarda el movimiento y confirma que aparezca en la lista.

**Ejemplo personal:** registra un ingreso de `$3.200.000` con concepto “Salario de noviembre”, la categoría de ingreso disponible y la fecha de pago. Después registra un gasto de `$1.100.000` como “Arriendo”, con la categoría de vivienda. El resumen del mes reflejará ambos movimientos.

En **Movimientos** puedes buscar por concepto, filtrar ingresos o gastos y revisar los registros. En PC y móvil hay filtros por categoría y opciones de búsqueda; desde las vistas de informes puedes imprimir o exportar los datos disponibles.

### Presupuesto mensual

En **Mi plan** define el límite de gasto del mes. El presupuesto sirve para comparar lo gastado con el tope; no registra una transacción ni cambia el saldo.

**Ejemplo:** establece un límite mensual de `$2.000.000` y registra normalmente cada gasto. El resumen mostrará cuánto llevas consumido y si te acercas al límite. Si activas la alerta, la aplicación avisa al superar el 85%.

### Metas de ahorro

1. Entra en **Metas de ahorro** y crea una meta con nombre, objetivo, ahorro inicial y plazo estimado.
2. Usa **Aportar** para registrar avances posteriores.

**Ejemplo:** crea “Viaje familiar” con objetivo de `$2.500.000`, ahorro inicial de `$500.000` y plazo “abril del próximo año”. Al ahorrar otros `$100.000`, registra ese aporte en la meta para actualizar su progreso.

La meta es un seguimiento de ahorro. No reemplaza el registro de los movimientos reales de tus cuentas.

### Deudas personales

1. En **Deudas**, registra el nombre, monto inicial, saldo pendiente actual, cuota mensual, condiciones y próximo vencimiento si lo conoces.
2. Usa **Abonar** al hacer un pago e indica monto, cuenta de salida y fecha.
3. Revisa el saldo pendiente y el historial de abonos.

**Ejemplo:** registra una tarjeta con monto inicial de `$1.200.000`, saldo pendiente de `$800.000` y cuota mensual de `$100.000`. Cuando pagues `$100.000`, registra el abono; el sistema reduce el saldo pendiente.

Las deudas personales son distintas de las cuentas por pagar de Mi Negocio.

### Informes y perfil personal

- **Informes** resume los ingresos y gastos del período y permite consultar la evolución y distribución por categorías. El período seleccionado afecta los totales del informe.
- En **Perfil y ajustes** puedes editar tus datos, cambiar el saldo inicial, ocultar los saldos y activar o desactivar alertas.
- Los avisos de deudas aparecen dentro de la aplicación; no son notificaciones enviadas por correo o SMS.
- Desde el perfil puedes cerrar sesión. Cerrar sesión no borra los datos guardados.

## 4. Mi Negocio

### Crear y seleccionar un negocio

1. Cambia al espacio **Mi Negocio**.
2. Entra en **Gestión** y abre la pestaña **Mi negocio**.
3. Pulsa **Crear mi negocio** o **+ Crear negocio** y completa el nombre, actividad, identificación/NIT, correo, teléfono y dirección.
4. Si tienes más de un negocio, usa **Cambiar negocio** para seleccionar cuál estás consultando.

Cada negocio mantiene sus propios clientes, proveedores, inventario y operaciones.

### Inventario y catálogo

El catálogo también permite **Servicio** y **Producto fabricado**. Desde Inventario, pulsa **+ Servicio**; indica nombre, categoría, unidad de cobro, precio fijo o variable, costo operativo y mano de obra por unidad. Puedes añadir duración estimada y una unidad personalizada como hora, sesión o trabajo. Un servicio no pide stock y no genera movimientos de inventario.

En Ventas puedes combinar productos y servicios. El precio de un servicio variable se acuerda en esa venta; el fijo usa la tarifa del catálogo. Cada venta conserva sus costos históricos. Los costos de servicio declarados crean obligaciones en **Por pagar**: registra allí el desembolso para no volver a crear el mismo costo como gasto independiente. La utilidad y la caja cambian por motivos diferentes.

Los productos fabricados mantienen las recetas y lotes existentes. Fabricar con consumo de materias primas requiere control de inventario; fabricar por encargo sin existencias o gestionar horas reales por trabajo no se presenta como una orden de trabajo implementada en esta fase.

### Productos físicos y materias primas

En **Inventario** registra productos terminados y materias primas. Completa nombre, código/SKU si aplica, tipo, unidad, costo unitario, precio de venta, existencia mínima y proveedor asociado.

Las unidades disponibles incluyen unidades, kg, g, l, ml, m, m², m³, piezas, paquetes, cajas y pares; también se puede indicar una unidad personalizada. La unidad solo etiqueta la cantidad: cambiarla no convierte el inventario existente.

**Ejemplo:** crea “Resina poliéster” como **Materia prima**, con unidad `kg`, costo estimado y mínimo de reposición. Crea “Piscina estándar” como **Producto**, con unidad `unidades` y su precio de venta.

Para documentar el ingreso habitual de mercancía, registra una **Compra**. El campo de existencia inicial es útil para cargar un saldo de partida; evita sumar la misma mercancía como saldo inicial y como compra, pues duplicarías el inventario.

En la lista de inventario puedes consultar o editar artículos, revisar existencias y costos, buscar, filtrar y registrar un movimiento. Usa **Movimiento de inventario** para una entrada, salida o ajuste justificado; no lo uses en lugar de una compra o venta normal. Las existencias no pueden quedar negativas.

### Proveedores, compras y cuentas por pagar

1. En Inventario pulsa **+ Producto** o elige **Agregar productos al inventario** desde las acciones rápidas para iniciar una compra.
2. Selecciona o registra el proveedor y agrega los artículos, cantidades y costos.
3. Indica fecha, condición **Contado** o **Crédito**, medio de pago y monto pagado inicialmente.
4. Confirma la compra. El inventario aumenta y, si queda saldo, se registra la obligación con el proveedor.
5. Consulta el detalle en **Informes → Compras y proveedores** o **Gestión → Por pagar**. Usa **Registrar pago** para aplicar abonos.

**Ejemplo:** compras 10 kg de resina a `$12.000` por kg: la compra suma `$120.000`. Si pagas `$70.000` al recibirla, quedan `$50.000` por pagar. El movimiento de inventario y el saldo del proveedor se generan a partir de esa compra.

### Clientes, ventas y cartera

1. Abre **Ventas** y elige **+ Confirmar venta**.
2. Selecciona un cliente existente o regístralo desde el formulario.
3. Indica fecha, vencimiento, productos, cantidades, descuentos o impuestos aplicables.
4. Selecciona contado o crédito, medio de pago y pago inicial.
5. Revisa el total y confirma. La venta descuenta del inventario y, si queda saldo, crea una cuenta por cobrar.
6. Desde la venta puedes consultar o imprimir el comprobante y registrar pagos posteriores.

**Ejemplo:** confirmas una venta de piscina por `$15.000.000`, registras un abono de `$5.000.000` y acuerdas el saldo a crédito: quedan `$10.000.000` en cartera. Cuando el cliente pague otra parte, registra el cobro desde la venta o desde **Gestión → Por cobrar**. Esto es un pago de una venta ya confirmada; los anticipos anteriores a una venta corresponden a una fase posterior.

Una venta confirmada conserva su historial. Para corregir una venta normal, usa la acción de anulación y registra el motivo; no intentes borrar el documento. Si se trata de una factura simulada, las correcciones se tramitan mediante sus notas de ajuste.

### Gastos, ingresos adicionales y caja

- **Gastos del negocio** registra costos operativos como transporte, servicios o alquiler. Completa descripción, categoría, monto y fecha. Para un gasto a crédito se requiere proveedor; sus pagos pendientes aparecen en cuentas por pagar.
- **Ingresos** registra entradas que no provienen de una venta, como un ingreso adicional. No registres una venta también como ingreso adicional, porque duplicarías el resultado.
- **Caja / flujo de efectivo** muestra cobros y pagos registrados, agrupados por período y medio de pago. No es una conciliación bancaria ni incluye un saldo bancario inicial.

**Ejemplo:** registra `$80.000` de transporte como gasto si no es un costo ya vinculado a una venta. Un servicio prestado se registra desde **Ventas**, incluso si no incluye productos. Los cobros se anotan como pagos de esa venta, sin repetirlos como ingreso adicional. Si el costo ya aparece como obligación del servicio, paga esa obligación en lugar de crear otro gasto.

### Empleados

Desde **Gestión → Empleados** registra nombre, cargo, fecha de ingreso, estado y salario de referencia. Usa **Registrar pago** para guardar un pago administrativo con monto, período, fecha y medio de pago.

**Ejemplo:** registra a “Ana Pérez” como ayudante de producción y guarda un pago de `$500.000` correspondiente a noviembre con su fecha real.

Esto conserva un registro administrativo; **no** calcula nómina legal, prestaciones ni seguridad social.

### Producción: recetas y lotes

1. Asegúrate de tener en inventario el producto terminado y todas sus materias primas.
2. En **Gestión → Receta**, pulsa **+ Receta**.
3. Escribe el nombre de la receta, selecciona el producto que fabricarás, fija la cantidad base y agrega los insumos y cantidades para esa producción base.
4. Guarda la receta. Elige **Crear orden** para ajustar consumos reales antes de finalizar, o usa **Producir** para confirmar directamente un lote.
5. La aplicación comprueba el stock de todos los insumos antes de confirmar: consume materias primas, incorpora el producto terminado y conserva el costo y la receta del lote.

**Ejemplo ficticio para una piscina estándar:**

| Insumo | Cantidad por piscina |
|---|---:|
| Resina poliéster | 80 kg |
| Fibra de vidrio | 35 kg |
| Gelcoat | 20 kg |
| Kit de accesorios | 1 kit |

Si produces una unidad, la receta consume esas cantidades y registra un lote de “Piscina estándar”. Usa siempre las cantidades y unidades reales de tu proceso: el ejemplo no es una especificación técnica ni una recomendación de fabricación. Si no alcanza algún insumo, la producción no debe completarse; registra primero la compra correspondiente.

La producción disponible registra recetas y lotes. No es un tablero de proyectos por cliente: no gestiona etapas de instalación, visitas, cronogramas ni tareas de obra. La ampliación permite incluir mano de obra y costos adicionales por unidad o por lote; sus obligaciones y abonos se integran con Empleados y Caja sin duplicar pagos.

### Informes, búsquedas y comprobantes

- **Inicio** muestra indicadores, alertas de inventario bajo, cartera, obligaciones y ventas recientes.
- **Ventas**, **Inventario**, **Productos / utilidad**, **Caja / flujo de efectivo**, **Gastos del negocio** e **Informes** ayudan a revisar cada parte de la operación.
- En las tablas empresariales puedes buscar, filtrar activos o archivados, cambiar de página, consultar detalles y exportar a CSV cuando esté disponible.
- Los informes permiten seleccionar el período y consultar ventas, compras, gastos, cobros, pagos, cuentas pendientes, personal, producción e inventario. La cartera y las cuentas por pagar representan saldos actuales; no son solo del período elegido.
- Los documentos de venta y los archivos PDF/XML de facturación simulada son comprobantes internos. No son facturas electrónicas válidas ante la DIAN ni se envían a un proveedor fiscal.

## 5. Recorrido de ejemplo: negocio de piscinas de fibra

Este ensayo usa valores ilustrativos. No representa precios de mercado, una cotización ni costos completos de fabricación.

1. Crea el negocio “Piscinas Fibra Demo”.
2. Registra un proveedor de materias primas y un cliente ficticio.
3. Crea los productos “Resina poliéster” (kg), “Fibra de vidrio” (kg), “Gelcoat” (kg), “Kit de accesorios” (kit) y “Piscina estándar” (unidades).
4. Registra una compra de materiales para cargar las existencias. Usa costos ficticios y deja una parte a crédito si quieres probar cuentas por pagar.
5. Crea la receta de una piscina con las cantidades del ejemplo anterior.
6. Fabrica un lote de una piscina y revisa que bajaron los insumos, aumentó el producto terminado y aparece el costo del lote.
7. Registra la venta al cliente por `$15.000.000`, con anticipo de `$5.000.000` y el resto a crédito.
8. Revisa **Ventas** y **Gestión → Por cobrar**: deben mostrar la venta y el saldo de `$10.000.000`.
9. Registra un abono del cliente, por ejemplo `$2.000.000`; el saldo pendiente debe quedar en `$8.000.000`.
10. Registra el transporte como gasto, registra pagos a proveedores si corresponde y consulta los informes del período.

Para probar el flujo sin tocar operaciones reales, utiliza otra cuenta de prueba o una instalación aislada. Los negocios con movimientos guardados conservan su historial y no se eliminan por completo.

## 6. Correcciones, errores y límites importantes

- Si una escritura confirma un error, espera el resultado antes de reintentar. El formulario puede conservar los datos para recuperar o volver a enviar la operación.
- Las ventas y compras confirmadas conservan el historial. Las ventas se corrigen mediante anulación (o notas de ajuste para facturación simulada); una compra solo puede anularse cuando la reversión de existencias es válida.
- Si un contacto, empleado, producto o receta ya tiene operaciones relacionadas, se archiva para conservar el historial en lugar de eliminarlo.
- Las compras de inventario aumentan existencias; no las registres otra vez como gasto operativo. Los informes distinguen las compras y pagos del costo de los productos vendidos.
- La aplicación no se conecta a bancos, no concilia extractos ni sincroniza datos entre dispositivos.
- La facturación electrónica es simulada, sin validez fiscal ni integración DIAN. Los pagos a empleados no sustituyen una nómina legal.
- La guía de SQLite y cuentas describe las diferencias entre la versión web local, el navegador estático y Android: [Cuentas y migración](./CUENTAS_Y_MIGRACION.md) y [SQLite](./SQLITE.md).


## Receta: fabricación, costos y órdenes

**Gestión → Receta** reemplaza el nombre anterior Producción. Desde allí puedes trabajar con la receta, costos y precios y órdenes e historial. **Productos / utilidad → Receta** usa la misma fuente de datos; no hay recetas duplicadas.

1. Crea una receta y selecciona el producto terminado. **Crear producto terminado** abre el formulario habitual y vuelve a la receta conservando lo escrito.
2. Indica cantidad base, referencia, categoría, tiempo y descripción. La unidad procede del producto del inventario. Añade componentes con cantidad para esa base y desperdicio opcional. Crear o editar una receta no cambia existencias.
3. Añade actividades de mano de obra: empleado opcional, trabajador ocasional o actividad todavía sin asignar. Las modalidades incluyen unidad, producto, hora, día, lote, actividad y personalizada. Escribe cantidad y tarifa; indica si corresponden a cada unidad o a todo el lote. El pago fijo por lote se aplica una sola vez.
4. Añade energía, agua, empaques, transporte u otros conceptos como costos adicionales por unidad o por lote. Selecciona pago pendiente, pagado o parcial. El pago inicial parcial es un importe total para esa línea del lote, no un abono por cada unidad.
5. Revisa el desglose automático. En precio elige ganancia sobre costo, margen sobre venta o precio manual. Un margen de 100 % no es válido. Si el precio queda bajo costo se muestra un aviso.
6. Guarda. **Costos y precios** compara el costo al guardar la receta con la estimación actual. El costo cambia al cambiar materias primas, pero el precio definitivo solo cambia con **Aplicar precio sugerido** y su confirmación. Si los costos cambian mientras está abierta la confirmación, vuelve a abrirla para revisarlos.

### Receta y Costos y precios

- **Receta** reúne composición, cantidad base y acciones para editar, duplicar, archivar, producir o crear una orden. Abre **Ver composición** para consultar sus componentes y **Ver detalle** para el desglose completo.
- **Costos y precios** muestra costo estimado por unidad, precio vigente, precio sugerido, ganancia estimada y margen. **Ver costos y comparación** despliega el total de la base, materiales, mano de obra, adicionales y variaciones. El CSV incluye el desglose aunque esté plegado.
- **Configurar precio** permite cambiar la modalidad y el porcentaje o precio manual, con vista previa. Guardar esta configuración conserva el precio vigente y el costo de referencia del último guardado de la receta. Para actualizar el precio del producto usa **Aplicar precio sugerido** y confirma.
- Un porcentaje de 0 % propone vender al costo, sin ganancia. Un precio sugerido inferior al costo muestra una advertencia. Estas cifras son estimaciones; los lotes y ventas conservan sus valores históricos.
- PC y móvil usan las mismas recetas y cálculos. En móvil los registros se presentan como tarjetas con detalles desplegables.

### Órdenes y consumos reales

Desde una receta pulsa **Crear orden** o usa **Historial de producción → Orden de producción**. Guarda como Borrador, Pendiente o En producción. Estas etapas todavía no consumen inventario ni registran pagos.

Antes de finalizar, edita la orden y ajusta mano de obra, horas, tarifas y adicionales. Para materiales reales activa **Introducir consumos reales para todo el lote**: se proponen las cantidades calculadas para la fabricación completa. Modifícalas según lo utilizado. Se admite la unidad registrada en inventario, sin conversiones automáticas entre unidades.

**Finalizar fabricación** comprueba todos los insumos y guarda juntos su consumo, los productos terminados, el costo real, las obligaciones y los pagos iniciales. El estimado inicial de la orden se conserva para comparar. El producto terminado usa costo promedio ponderado, incluyendo materiales, mano de obra y adicionales; al vender conserva ese costo en la venta.

Si falla SQLite, el formulario muestra el error y permanece disponible. Reintenta desde ese formulario. No vuelvas a crear la fabricación para intentar recuperar una confirmación dudosa.

### Pagos y reversión

Consulta **Obligaciones de fabricación** en el historial y registra abonos hasta liquidar el saldo. En **Gestión → Empleados → Registrar pago**, selecciona la obligación de fabricación del empleado cuando el pago corresponda a ese trabajo. Se guarda en el mismo historial de abonos, sin crear un segundo pago de nómina. Un pago independiente corresponde a otra obligación; no registres de nuevo allí una fabricación ya pagada.

Los pagos aparecen una vez en caja. El costo de fabricación se capitaliza en inventario y se reconoce en el costo vendido; no se suma otra vez como gasto operativo. Informes → Operación permite consultar los pagos de fabricación y pendientes por empleado por separado de los pagos empresariales independientes.

Puedes cancelar una orden aún no fabricada. **Revertir lote** o **Cancelar y revertir** conserva el historial y revierte inventario y obligaciones solo si no hubo movimientos posteriores ni cambios de costo en los productos afectados. Los lotes históricos anteriores a esta ampliación requieren revisión y no se revierten automáticamente. Esto es un control administrativo, no un sistema de nómina legal ni una gestión de obras por etapas.

### Consultas y exportación

Filtra recetas y fabricación por producto, receta, trabajador y fechas, dentro del negocio activo. El historial muestra costos por lote, consumos, mano de obra y obligaciones pendientes; **Detalles** conserva los valores originales. **Exportar informe CSV** incluye los lotes, consumos, trabajos y obligaciones seleccionados. Las filas anuladas se identifican por su estado para no sumarlas como fabricación vigente.

La pestaña Rentabilidad usa ventas netas después de descuentos y antes de impuestos, con el costo histórico vendido; ordena de mayor a menor ganancia. Cambia el período en Productos y usa las fechas para un intervalo específico. El filtro de trabajador selecciona productos de sus recetas, no atribuye una venta a una persona concreta ni sustituye el método de costo promedio.


### Ejemplos exclusivamente ficticios

Las pruebas incluyen una piscina con materiales de 2.000.000 COP, mano de obra de 500.000 COP y adicionales de 100.000 COP: costo 2.600.000 COP; ganancia sobre costo de 40 %: precio sugerido 3.640.000 COP y ganancia de 1.040.000 COP. La camisa ilustrativa cuesta 36.000 COP; con 30 % sobre costo su precio es 46.800 COP; fabricar 20 cuesta 720.000 COP. Son casos de prueba, no precios ni especificaciones comerciales, y no se precargan en tus cuentas.


## Papelera de Mi Negocio

**Papelera** es la última opción del menú empresarial, después de **Tu espacio** en PC. En PC estrecho está al final de **Más secciones**; en móvil aparece al final de las opciones del negocio y de la navegación de sus secciones. Utiliza los mismos colores y datos de Mi Negocio.

Al eliminar/archivar un producto, cliente, proveedor, empleado o receta se conserva en esta papelera y deja de aparecer en las listas de trabajo. Las órdenes Borrador, Pendiente o Cancelada también se pueden enviar allí desde su historial. Las órdenes en fabricación o finalizadas utilizan primero su cancelación/reversión segura.

Busca por nombre, referencia, identificación u otra información del registro y filtra por tipo. **Consultar** muestra los datos; **Restaurar** devuelve el registro a su estado anterior sin modificar cantidades, costos ni precios. Un archivo antiguo sin estado anterior vuelve al estado activo correspondiente. Una orden cancelada se restaura como Cancelada; no se fabrica nuevamente.

**Eliminar definitivamente** requiere confirmar. Solo elimina registros archivados sin existencias ni vínculos con compras, ventas, pagos, recetas, órdenes o copias históricas. La auditoría permanece. Si hay vínculos, conserva el registro en la papelera o restáuralo. Los documentos financieros se anulan o revierten mediante sus operaciones, conservando el historial; Finanzas Personales no forma parte de esta papelera.

El servidor SQLite confirma cada archivo, restauración o borrado antes del mensaje de éxito. Ante un error, el formulario conserva la operación para reintentar. Los registros archivados anteriormente aparecen también; los borrados físicamente antes de incorporar la papelera no se reconstruyen automáticamente.


La vista de Receta, Costos y precios y Órdenes e historial muestra el contenido sin el bloque superior de filtros de producto, receta, trabajador y fechas. Se conservan la búsqueda de las tablas, las acciones y la exportación.


## Selección del menú y comprobación de movimientos

Los botones del menú se resaltan únicamente al seleccionar su sección, incluido **Registrar movimiento**. El color de los botones que abren formularios se conserva como acción, sin aplicarlo automáticamente a la navegación.

El historial de movimientos utiliza el período seleccionado y los filtros de tipo, categoría y búsqueda. Un movimiento registrado con fecha de otro mes se conserva en SQLite y se consulta seleccionando ese mes; no se modifica su fecha ni se duplica para hacerlo visible. El guardado, la recarga y el reinicio de sesión/servidor se verifican con bases temporales en PC, vista compacta y móvil.

Si el lanzador indica que el puerto 5500 está ocupado, **Reintentar inicio** vuelve a comprobarlo. El inicio predeterminado puede abrir otro puerto libre manteniendo la misma base SQLite. Un puerto configurado expresamente permanece fijo. Ningún otro servicio se cierra automáticamente.


## Categorías y valores habituales del plan personal

En **Mi plan → Editar categorías y valores mensuales** puedes cambiar nombres y límites, añadir categorías y retirar propuestas. El límite es un importe previsto, no un gasto real. El movimiento se registra desde Registrar movimiento; solo después de confirmarse en SQLite se vacían importe y concepto, se limpia el filtro anterior del historial y se muestra el mes de la fecha registrada. Si falla el guardado, conserva los valores para reintentar.

Al guardar el plan, la opción **Usar la suma de categorías como presupuesto mensual** asigna ese total. Si la desmarcas, conserva el presupuesto global del mes para configurarlo por separado. Los límites se reutilizan en meses posteriores; el consumo de cada mes incluye únicamente sus movimientos reales y comienza en cero sin borrar el mes anterior. Cada mes nuevo visitado o usado en un registro fija una copia del plan aplicable. Cambiar un mes no reescribe los planes ya fijados de otros meses.

Quitar una categoría la retira del selector de nuevos gastos; las operaciones anteriores se conservan y aparecen en informes y consultas históricas. Debe quedar al menos una categoría. Los nombres no pueden repetirse y los importes usan hasta dos decimales.

## Consultar por mes, semana o fechas

**Movimientos** e **Informes** incorporan Mostrar: mes seleccionado arriba, otro mes, semana ISO (lunes a domingo), intervalo inclusivo Desde/Hasta y todo el historial. Selecciona el modo, completa sus campos y pulsa **Aplicar filtro**. La consulta cambia los registros y totales mostrados, sin modificar movimientos ni duplicar gastos. El presupuesto sigue siendo mensual; un intervalo no lo convierte en presupuesto semanal.

**Exportar consulta CSV** descarga los movimientos del intervalo seleccionado. El informe se calcula a partir de los gastos confirmados: los valores habituales del plan no se cargan automáticamente como gastos ni se suman dos veces. Las fechas se interpretan como fechas de negocio, sin desplazar registros por zona horaria.

Para activar el nuevo modelo de planes en la aplicación SQLite, reinicia su servidor y recarga MiBolsillo. No es necesario importar datos ficticios ni ejecutar migraciones SQL.

## Escribir números en PC y móvil

Los campos numéricos se organizan mientras escribes: `5000` se muestra como `5.000`, sin añadir `,00`. Pulsa coma para introducir una fracción real, como `5.000,25`. Puedes seleccionar, borrar, corregir en medio del valor o pegar un número localizado.

El formato se aplica a movimientos, presupuesto y Mi plan, metas, aportes, deudas, abonos, saldo inicial y formularios numéricos de Mi Negocio, fabricación y facturación, incluidas cantidades, existencias y porcentajes. Las cantidades y los costos y precios empresariales conservan hasta cuatro decimales. Documentos, teléfonos, códigos y fechas mantienen su escritura propia porque identifican registros o fechas, no magnitudes. Guardar sigue requiriendo la confirmación del almacenamiento; el formato no crea movimientos ni cambia el valor por añadir separadores.

## Primeros pasos, formularios y guardado

Si aún no tienes movimientos, metas ni deudas personales, Inicio ofrece una guía para revisar el saldo inicial, registrar un movimiento y definir el presupuesto. Puedes ocultarla durante la sesión. Abrir un formulario no registra ninguna operación. El botón central móvil ofrece ingreso, gasto, creación de meta y deuda; cada acción abre su formulario correspondiente.

El **saldo acumulado** incluye todos los períodos; los ingresos y gastos del inicio corresponden al mes seleccionado. Cambiar el mes no convierte el saldo acumulado en un saldo de cierre mensual.

Si editas el mismo movimiento desde dos pestañas, la segunda edición se rechaza cuando otra pestaña ya cambió el registro. El formulario conserva lo escrito para que puedas revisarlo; cierra y vuelve a abrir el editor para trabajar con los datos actuales. Una edición con respuesta de guardado perdida se reintenta desde el mismo formulario, sin volver a registrar la operación.

El presupuesto muestra el mes con el que se abrió. Si otra pestaña cambia el mes seleccionado, Guardar rechaza el intento y conserva el importe, sin modificar el presupuesto de otro mes. Vuelve al mes deseado y abre nuevamente el formulario. La misma comprobación protege el editor de categorías de Mi plan. El mes seleccionado puede seguir sincronizándose entre pestañas; esta protección evita que cambie el destino de un formulario abierto.

Los errores aparecen dentro del formulario y, cuando se identifica un campo, junto a él. Corrige el valor y vuelve a guardar. Los nombres, metas y categorías admiten números, como «Viaje 2027». Mientras se confirma la escritura, el botón indica **Guardando…** y no permite repetir el envío ni cerrar el formulario. Si falla, conserva el contenido y ofrece recuperación; si la respuesta es incierta, reintenta la misma operación sin modificarla ni duplicarla. **Datos guardados** refleja el estado confirmado por el almacenamiento; en modo SQLite la confirmación proviene del servidor. Las versiones que usan almacenamiento del navegador conservan ese modo.

Los diálogos personales se recorren con Tab y Mayús+Tab; Escape, Cerrar o tocar el fondo fuera de la ventana los descartan y devuelven el foco al acceso original cuando está disponible. El cierre exterior también funciona en Mi Negocio y facturación; si estabas creando un producto o proveedor dentro de una compra, vuelve a esa compra conservando sus campos. Un gesto que empieza dentro de un campo y termina fuera no cierra la ventana. El cierre voluntario descarta el formulario sin guardar y queda bloqueado mientras haya una operación pendiente o incierta. Al volver a abrir un movimiento, la fecha vacía se propone nuevamente como hoy.

Durante una espera aparece un indicador animado con «Procesando, espera un momento…». Se muestra después de una breve demora para evitar parpadeos en acciones rápidas y desaparece al terminar, tanto si la operación se confirma como si devuelve un error. El indicador no sustituye la confirmación del guardado. Respeta la preferencia del dispositivo para reducir animaciones.

## Registro y recuperación por correo

Si el servicio tiene habilitada la verificación, escribe tu nombre, correo personal y contraseña; pulsa **Enviar código de verificación**. Revisa el correo y spam, escribe el código de seis dígitos y pulsa **Verificar y crear cuenta**. Caduca en 10 minutos; puedes pedir otro tras un minuto. Nunca compartas el código ni tu contraseña de Gmail.

Para recuperar acceso, pulsa **Recuperar contraseña** desde Iniciar sesión o Crear cuenta, escribe el correo de la cuenta y solicita el código. Introduce el código y una nueva contraseña dos veces; después inicia sesión de nuevo. Puedes mostrar u ocultar las contraseñas al escribir. El correo queda fijo durante la verificación; **Cambiar correo** permite corregirlo y solicitar un código nuevo. **Reenviar código** muestra el tiempo restante de espera y no permite repetir el envío antes de un minuto. Se cierran las sesiones anteriores y se conservan tus movimientos y negocios. El servicio debe tener configurado el envío: no todos los entornos locales lo tienen activo. Si no está habilitado, el formulario lo explica y no simula un envío exitoso.
