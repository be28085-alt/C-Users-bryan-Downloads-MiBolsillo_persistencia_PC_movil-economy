# Integridad financiera y reconciliación

La persistencia autenticada utiliza un único documento por cuenta en SQLite. Las proyecciones/cachés no constituyen otra base financiera. Los comandos preparan un candidato; el repositorio publica solo cuando confirma la escritura. PC y móvil cargan el mismo módulo decimal y las mismas reglas antes de sus consumidores.

## Dinero y redondeo

`FinanzasDecimal` usa enteros BigInt temporales y escala explícita para sumar, restar, comparar y redondear decimales canónicos. Se corrige 10.075→10.08 y la acumulación de centavos entre magnitudes distintas. COP personal usa dos decimales HALF_UP; las entradas nuevas mantienen el límite personal de 10^12 COP. Los importes JSON siguen siendo números/cadenas según el contrato previo: no se migraron registros reales a centavos ni se persisten BigInt.

Las sumas conservan la precisión de cada entrada hasta el redondeo final, también para fracciones históricas; no redondean cada fila antes de sumarla. Se comprueba el entero escalado seguro y que volver a Number conserve ese entero; un resultado fuera de rango se rechaza en vez de perder centavos silenciosamente. No se recuperan dígitos que un productor ya perdió antes de enviar un Number. Datos históricos de magnitud/representación no segura requieren diagnóstico y decisión, sin conversión automática.

La facturación empresarial conserva InvoiceMoney: cantidad/precio/costo a escala 4, porcentajes a escala 2, bruto/descuento/impuesto/costo de línea con HALF_UP y suma de líneas. Las cantidades del inventario conservan cuatro decimales. Las proyecciones empresariales a Number verifican ahora que volver a su escala conserve exactamente las unidades originales: un costo de 999999999999.0003 se rechaza si el formato compatible perdería su último decimal. No se cambia ese costo a 999999999999.0002. Se aceptan los valores representables y se mantienen las escalas y cálculos actuales. No se igualaron reglas personales y empresariales ni se reinterpretaron separadores locales. La moneda de factura actual es COP; un código de moneda del perfil no implementa conversión FX ni justifica aplicar dos decimales a toda moneda futura.

## Fuentes y relaciones

- Saldo personal global: saldoInicial más ingresos menos gastos de todos los movimientos. Los resúmenes mensuales usan el período seleccionado.
- Saldo por cuenta: base de la cuenta y movimientos por cuentaId/nombre según compatibilidad existente. Bases adicionales o etiquetas ambiguas pueden producir una diferencia frente al global; el diagnóstico la marca para revisión, no inventa transferencias ni redistribuye dinero.
- Presupuestos: presupuestosPorPeriodo con clave AAAA-MM; cambiar un mes no rellena ni modifica meses anteriores. La compatibilidad presupuestal anterior se conserva sin inventar historia no registrada.
- Deuda: un pago actual compone abono, saldo y egreso vinculado en un candidato. Archivar conserva abonos/egresos; los sobrepagos se rechazan. Una deuda importada puede haber iniciado con pendiente menor al principal: principal-pendiente no demuestra por sí solo pagos omitidos.
- Metas: asignación virtual, no una nueva cuenta ni un ingreso adicional. Aportes y monto acumulado se guardan juntos; aportes históricos incompletos generan una diferencia revisable, no una reparación.
- Mi Negocio: comandos de compras/ventas/pagos/inventario y facturación comparten unidad de trabajo. Se mantienen costos históricos, stock no negativo según las reglas existentes, consecutivos y documentación simulada. No se emiten documentos fiscales reales en pruebas.

No se identificó un caso de uso activo de transferencias entre cuentas con doble asiento o cambio de moneda. La etiqueta Transferencia de un medio de pago no implementa esa funcionalidad. Se documenta como no aplicable; no se añadieron transferencias ni pruebas que aparenten ejecutarlas.

## Confirmación, reintentos y concurrencia

```mermaid
sequenceDiagram
    participant UI as PC / móvil
    participant R as Unidad de trabajo
    participant API as API autorizada
    participant DB as SQLite
    UI->>R: Intención y clave estable
    R->>R: Refrescar y mutar candidato bajo lock
    R->>API: PATCH + expectedRevision + operationId
    API->>DB: BEGIN IMMEDIATE
    API->>DB: Comparar, validar y autorizar por sesión
    API->>DB: Estado + perfil + recibo
    alt operación íntegra
      API->>DB: COMMIT
      DB-->>UI: Confirmación antes del éxito
    else error o conflicto
      API->>DB: ROLLBACK
      API-->>UI: Error y recuperación sin sobrescribir
    end
```

Se conserva el bloqueo común personal/negocio, la protección de intenciones inciertas, el rechazo de claves con contenido distinto y la revisión optimista. Los recibos guardan huellas, no cuerpos, por scope y hasta 5000 entradas. No son una garantía de retención eterna: un intento cuyo recibo venció no se rehace automáticamente sobre una revisión posterior. Una operación nueva legítima necesita otra clave. El respaldo restaura con revisión y copia previa; no se presenta como idempotencia PATCH de restauración.

Dos conexiones independientes rechazan escrituras obsoletas. SQLITE_BUSY real se prueba con otro escritor en worker; no deja escrituras parciales y permite reintentar al liberar el bloqueo. No se añade un bucle que rebase o repita operaciones financieras sin conocer su resultado.

## Diagnóstico sin reparación

`npm run db:inspect -- --db tmp/ensayo/synthetic.sqlite` requiere una copia existente. Devuelve integridad SQLite, número de documentos y códigos/conteos, sin correos, importes, tokens, IDs ni registros. Reutiliza validadores en modo estricto y revisa duplicación de intenciones personales, pagos sin vínculo, diferencias deuda/historial, meta/aportes, global/cuentas y continuidad/stock final del inventario.

La validación estricta informa un fallo general por documento; no enumera exhaustivamente todos sus defectos. Los códigos de diferencias históricas tienen severidad review, pues puede faltar saldo/aporte inicial o el orden histórico del inventario. Un diagnóstico limpio no certifica toda la contabilidad, autenticidad del documento o trazabilidad externa. No se cambia una relación real para hacerlo pasar.

Procedimiento de reparación: conservar copia consistente, revisar origen y semántica, producir un informe privado de diferencias, preparar el cambio sobre copia, comparar resultados y obtener autorización explícita para cualquier historia real. Registrar reversión y verificación; no ejecutar DELETE/UPDATE automáticos desde el diagnóstico.

## Fechas

Las fechas de negocio son AAAA-MM-DD y se interpretan localmente por sus componentes; no convertirlas a UTC para agrupar por mes. Los eventos técnicos usan ISO UTC o epoch ms. `parseFechaLocal` conserva su parser de compatibilidad; no debe usarse para autorizar entradas sin `esFechaISOValida`, que comprueba el calendario y evita aceptar normalizaciones como 30 de febrero. Se conservan pruebas de fechas inválidas/bisiestos, fin de mes/año, historial y separación personal/negocio. Una zona del perfil no implementa por sí sola conversión multimoneda ni un calendario nuevo.

Los cobros y las anulaciones nuevas no pueden ser anteriores al documento que afectan; el mismo día sí está permitido. La regla de anulación incluye compras, ventas, gastos, ingresos, pagos de empleados y producción. El cobro de facturación usa la fecha local actual y rechaza documentos con emisión futura: este recorrido no representa anticipos. La validación sucede antes de publicar cambios y se repite en el servidor para pagos y anulaciones empresariales, incluso si se intenta cambiar la fecha del documento manteniendo el pago.

Una relación histórica intacta no se reescribe ni bloquea por sí sola una edición ajena. Cambiar sus fechas o vínculos exige una relación válida; la validación estricta de restauración y diagnóstico también revisa las relaciones históricas. No se ejecutó ninguna reparación de datos reales.

## Límites de solicitudes

## Productos, servicios y ventas mixtas

El catálogo compatible conserva la colección `productos` y añade `catalogVersion: 1`, tipos `SERVICIO`/`FABRICADO` y configuración explícita de inventario. Los registros antiguos no se convierten al cargar ni se reclasifican automáticamente. Los servicios siempre tienen cero existencias y mínimos; compras, movimientos y componentes de receta rechazan servicios. Los cambios de tipo o control con existencias, recetas o historial se bloquean para conservar su significado.

Las ventas nuevas guardan `commercialVersion: 1`; cada línea conserva tipo, control de inventario, costo unitario y total. Solo las líneas con inventario generan salida o reversión. `InvoiceMoney` conserva cantidades/precios/costos a cuatro decimales y los totales por línea a dos; no se guarda BigInt. La tarifa fija de un servicio procede del catálogo; la variable se acuerda por venta. Descuentos e impuestos usan el cálculo común.

El costo operativo y la mano de obra del servicio se suman exactamente al costo unitario. La venta reconoce ese costo una vez y genera su obligación pendiente con `esCostoServicio`, `ventaId` y `lineaServicio`; pagarla crea un único egreso vinculado y reduce el pendiente, sin descontar otra vez la utilidad. No registrar un gasto independiente por la misma obligación. Los importes del catálogo son los costos que la persona declara para ese servicio; este recorrido no administra horas reales o asignación de trabajadores de una orden de trabajo.

Anular un servicio sin costos desembolsados anula sus obligaciones pendientes; anular una venta con costos de servicio pagados se rechaza hasta una conciliación explícita. No se inventa una devolución de terceros. Las notas monetarias parciales conservan los costos incurridos; la devolución parcial de cantidades sigue fuera de esta fase. Validadores de servidor y cliente revisan las relaciones sin reemplazar la autorización de cuenta.

## Límites de solicitudes

Ante HTTP 429, el cliente conserva el formulario y muestra la espera de `Retry-After` (segundos o fecha HTTP, predeterminado 60 segundos y máximo una hora). Las llamadas nuevas de esa instancia respetan la espera; no se programa el reenvío de escrituras. Pasado el plazo, la persona reintenta explícitamente. El rechazo por cuota no se clasifica como escritura incierta ni cambia el caché confirmado. Las políticas del servidor permanecen activas.
