# Simulación operativa de piscinas, almacén y comidas rápidas

Fecha: 7 de diciembre de 2026. **Se aprobaron los seis recorridos finales**, cada negocio en PC (1366 px) y móvil (390 px, entrada móvil directa). Se operaron formularios reales con cuentas ficticias y seis bases SQLite independientes bajo `tmp/`. No se realizaron compras externas, no se modificaron finanzas reales ni se cambió código de la aplicación.

Se crearon 26 registros de productos —13 productos por entrada—, 12 compras con varios artículos, 12 ventas facturadas simuladas, 8 registros de empleados y 4 fabricaciones. Las ventas se cobraron en dos partes; cada compra se registró con pago inicial del 50 % y posteriormente se saldó.

## Resultados por negocio

Importes en COP. PC y móvil devolvieron los mismos resultados. Cada fila representa un negocio, sin sumar las dos ejecuciones equivalentes. Se usó impuesto 0 únicamente para aislar el cálculo de este ensayo; no establece el tratamiento tributario real de los artículos.

| Negocio | Compras | Ventas | Costo vendido | Gastos operativos y personal administrativo | Utilidad | Flujo de caja | Inventario final al costo |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Piscinas Agua Clara | 980.000 | 440.000 | 262.000 | 30.000 | 148.000 | −570.000 | 718.000 |
| Almacén Central | 1.200.000 | 604.500 | 336.000 | 60.000 | 208.500 | −655.500 | 864.000 |
| Comidas Rápidas La Esquina | 410.000 | 326.000 | 127.100 | 55.000 | 143.900 | −155.000 | 298.900 |

Todas las cuentas por cobrar y por pagar terminaron en cero. El flujo de caja negativo corresponde a comprar y pagar existencias que todavía no se vendieron; no es la utilidad del negocio ni un saldo bancario calculado.

## Piscinas

Se registraron los proveedores ficticios Químicos del Agua y Almacén de Accesorios, un cliente y estos productos:

| Producto | Compra | Precio de venta | Cantidad vendida | Existencia final |
| --- | --- | ---: | ---: | ---: |
| Cloro granulado | 50 kg × 12.000 | 20.000/kg | 13 kg | 37 kg |
| Alguicida | 20 l × 15.000 | 25.000/l | 6 l | 14 l |
| Cepillo para piscinas | 10 unidades × 8.000 | 15.000/unidad | 2 | 8 |

La primera venta reunió tres artículos por 290.000; la segunda, dos artículos por 150.000. Se registró transporte por 30.000. El informe coincidió con 440.000 − 262.000 − 30.000 = 148.000 de utilidad.

El recorrido prueba comercialización de productos para piscinas. No prueba visitas técnicas, contratos de mantenimiento o control de calidad del agua.

## Almacén

Se compró a Mayorista de Ferretería y Distribuidora Eléctrica. Se registró al bodeguero ficticio Pedro y se pagó una jornada administrativa de 35.000.

| Producto | Compra | Precio de venta | Cantidad vendida | Existencia final |
| --- | --- | ---: | ---: | ---: |
| Grifería | 25 unidades × 20.000 | 35.000/unidad | 8 | 17 |
| Bombillo LED | 100 unidades × 3.000 | 6.000/unidad | 22 | 78 |
| Cable eléctrico | 100 m × 4.000 | 7.000/m | 27,5 m | 72,5 m |

Ventas por 352.000 y 252.500. Flete por 25.000 y personal por 35.000: 604.500 − 336.000 − 25.000 − 35.000 = 208.500 de utilidad. Se comprobó la cantidad fraccionaria del cable y su costo histórico.

## Comidas rápidas con personal

Se registraron Camila como cocinera, Ana como mesera y Luis como mesero. Se compraron insumos a Abastos de Cocina y bebidas al Almacén de Bebidas.

| Insumo | Compra | Consumo de preparación o venta | Existencia final |
| --- | --- | --- | --- |
| Pan | 50 unidades × 1.000 | 20 en preparación | 30 unidades |
| Carne | 10 kg × 20.000 | 3 kg en preparación | 7 kg |
| Queso | 50 tajadas × 500 | 20 en preparación | 30 tajadas |
| Papa | 20 kg × 3.000 | 7,5 kg en preparación | 12,5 kg |
| Gaseosa | 30 unidades × 2.500 | 14 vendidas | 16 unidades |

Se crearon dos recetas y sus órdenes de producción:

- Hamburguesa: un pan, 0,15 kg de carne y una tajada de queso cuestan 4.500; cocina por unidad, 500. Se fabricaron 20, costo total 100.000 y costo unitario 5.000. La obligación de cocina de Camila por 10.000 se pagó desde Empleados seleccionando el gasto del lote: no generó otro pago administrativo ni duplicó el costo.
- Papas fritas: 0,25 kg de papa por porción cuestan 750; gas y aceite, 200. Se prepararon 30 porciones, costo total 28.500 y costo unitario 950. El costo adicional de 6.000 se pagó al confirmar la fabricación.

Ventas reales del ensayo:

| Venta | Hamburguesas a 12.000 | Papas a 5.000 | Gaseosas a 4.000 | Total |
| --- | ---: | ---: | ---: | ---: |
| 1, observación de atención de Ana | 8 | 10 | 8 | 178.000 |
| 2, observación de atención de Luis | 7 | 8 | 6 | 148.000 |

Quedaron cinco hamburguesas y doce porciones preparadas. Ana y Luis recibieron 20.000 cada uno por su jornada; limpieza costó 15.000. Resultado: ventas 326.000 − costo vendido 127.100 − meseros 40.000 − limpieza 15.000 = **143.900 de utilidad**. Los costos de cocina y gas se incorporan al inventario y al costo vendido, por lo que no se descuentan otra vez como gasto operativo.

Se comprobaron por separado los tres pagos de gastos (cocina 10.000, gas/aceite 6.000, limpieza 15.000) y los dos pagos a meseros (40.000 en total). Son registros administrativos; no se ensayó liquidación legal de nómina.

## Guardado, recuperación y controles

- En cada recorrido se provocó HTTP 503 al guardar un gasto: SQLite quedó intacto, el formulario conservó la descripción y el reintento creó exactamente un gasto.
- Cada factura quedó vinculada a una sola venta, con el número esperado de artículos, dos cobros y saldo cero.
- Se recargó cada entrada y se abrió la otra interfaz con la misma cuenta: los resultados e inventarios coincidieron.
- Las ventas por encima de existencias se rechazaron sin cambios. En comidas rápidas también se rechazó fabricar sin suficientes ingredientes, sin consumo parcial.
- No hubo movimientos personales ni errores JavaScript de página en los seis recorridos finales.
- Tras cerrar los servidores, se abrieron las seis bases en modo de lectura. Pasaron `PRAGMA quick_check`, `PRAGMA foreign_key_check` y validación financiera estricta.

## Límites funcionales observados

1. **Meseros como empleados, sin comandas:** se pueden registrar y pagar jornadas, pero no hay módulo de mesas o comandas en cocina. La referencia a Ana/Luis se escribió en observaciones de la factura; no constituye una relación estructurada de venta por mesero ni un informe de productividad por mesero.
2. **Preparación explícita por lotes:** los ingredientes se descuentan al fabricar. Vender la hamburguesa descuenta el producto preparado, sin iniciar por sí mismo una orden de cocina. El ensayo preparó existencias antes de vender.
3. **Precio de compra tomado del catálogo:** el precio de la línea está bloqueado y se completa con el costo del producto. El ensayo usó esos costos; no certifica cambios de precio del proveedor introducidos directamente en la factura de compra. Ese recorrido merece una mejora para registrar el costo real de cada recepción sin tener que editar primero el catálogo.

Estos límites explican qué se gestionó y qué falta para operar un restaurante con servicio de mesas. No se implementaron funciones adicionales en esta prueba.

## Evidencia y reproducción

| Negocio | Resultados y bases finales |
| --- | --- |
| Piscinas | `tmp/operacion-comercial-etRMEz/` |
| Almacén | `tmp/operacion-comercial-Zj62NH/` |
| Comidas rápidas | `tmp/operacion-comercial-nyYOLH/` |

Cada carpeta contiene `resultados.json`, `verificacion-sqlite.json`, bases ficticias y capturas de las ventas/informes; comidas rápidas incluye las recetas. Resumen combinado: `tmp/operacion-comercial-resumen.json`. Las capturas finales del restaurante se inspeccionaron en PC y móvil.

Arnés: `node tmp/simular-operacion-comercial.cjs`; permite seleccionar `--scenario=piscinas`, `--scenario=almacen` o `--scenario=comidas`. Requiere Playwright/Chromium y acceso a localhost. Los archivos de `tmp/` están ignorados por Git.

En los intentos preparatorios se corrigieron únicamente expectativas y sincronización del arnés: esperar el fin de `aria-busy`, respetar el precio de compra de solo lectura y contar el pago de limpieza además de los dos costos de producción. Los registros iniciales se conservan en `tmp/operacion-comercial-zyNMN2/`, `tmp/operacion-comercial-aGU4J0/` y `tmp/operacion-comercial-iklkgO/`; no sustituyen los seis resultados finales aprobados. No se cambiaron reglas de la app para aprobar el ensayo.

No se repitió la suite general en esta ronda, pues no se cambió código de la aplicación. Tampoco se probaron Android instalado, teléfono físico, SMTP, hosting ni facturación fiscal real. La prueba móvil corresponde al navegador sobre la entrada móvil y SQLite del servidor, no a SQLite nativo de Android.
