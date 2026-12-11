# Evolución de MiBolsillo: sistema integral de gestión financiera y empresarial

## 1. Objetivo general

Actúa como arquitecto de software sénior, desarrollador full-stack, especialista en seguridad informática, UX/UI y sistemas de gestión financiera y empresarial.

Necesito evolucionar MiBolsillo para que pueda adaptarse a diferentes tipos de usuarios, actividades económicas y modelos de negocio, sin estar limitada exclusivamente a la comercialización de productos físicos.

La aplicación debe poder ser utilizada por:

- Personas que administran sus finanzas personales.
- Trabajadores independientes.
- Comerciantes.
- Tiendas y distribuidores.
- Profesionales independientes.
- Prestadores de servicios.
- Fabricantes.
- Talleres.
- Empresas de confección.
- Empresas de construcción.
- Emprendedores.
- Microempresas con empleados y colaboradores.
- Negocios que combinan productos, servicios y fabricación.
- Trabajadores formales e informales.

El objetivo es construir una aplicación modular, escalable, segura, intuitiva y adaptable, donde cada usuario pueda utilizar únicamente las funcionalidades que necesita.

## 2. Reglas obligatorias

Antes de implementar cualquier cambio:

- Analiza completamente la arquitectura actual del proyecto.
- Revisa el código fuente, documentación, base de datos, servicios, componentes, pruebas y dependencias.
- Identifica las funcionalidades que ya existen para evitar duplicarlas.
- Reutiliza los servicios y componentes existentes cuando sea técnicamente adecuado.
- Conserva la identidad visual y el UX/UI actual.
- Mantén el diseño responsivo para computadores, tabletas y celulares.
- No elimines funcionalidades existentes.
- No modifiques ni elimines información financiera real.
- No utilices datos ficticios para ocultar funcionalidades incompletas.
- Mantén la independencia entre Finanzas Personales y Mi Negocio.
- Evita duplicar movimientos, ingresos, gastos, pagos y registros de inventario.
- Implementa migraciones de base de datos compatibles con usuarios existentes.
- Conserva los mecanismos de seguridad implementados anteriormente.
- No consideres una funcionalidad terminada únicamente porque su interfaz funciona.
- Verifica la persistencia, lógica financiera, autorización, integridad y recuperación de cada operación.

Trabaja por fases independientes. Al finalizar cada fase, ejecuta las pruebas correspondientes y presenta un informe antes de continuar con la siguiente.

---

# FASE 1. Productos, servicios y ventas mixtas

## Objetivo

Eliminar la dependencia obligatoria del inventario en las operaciones comerciales.

### 1.1. Ampliar el catálogo

Permitir crear diferentes tipos de elementos comerciales:

**Producto físico:**

- Nombre.
- Categoría.
- Unidad de medida.
- Costo.
- Precio de venta.
- Existencias.
- Proveedor.
- Margen de ganancia.
- Control de inventario.

**Servicio:**

- Nombre.
- Categoría.
- Descripción.
- Precio fijo o variable.
- Costo operativo.
- Costo de mano de obra.
- Duración estimada opcional.
- Unidad de cobro: hora, día, trabajo, sesión, metro cuadrado u otra unidad personalizada.
- Margen de ganancia.

Los servicios no deben requerir existencias ni generar movimientos ficticios de inventario.

**Producto fabricado:**

- Vinculación con recetas.
- Materias primas.
- Mano de obra.
- Costos indirectos.
- Costo de fabricación.
- Margen de ganancia.
- Precio de venta.
- Existencias, cuando corresponda.

Conservar el funcionamiento actual de las materias primas y evitar que se conviertan automáticamente en productos comerciales.

### 1.2. Ventas mixtas

Permitir que una misma venta contenga:

- Productos físicos.
- Servicios.
- Productos fabricados.
- Descuentos.
- Cargos adicionales.
- Diferentes cantidades y unidades de medida.

Ejemplo:

Una empresa de piscinas realiza una venta que incluye:

- Piscina fabricada: $4.000.000.
- Instalación: $800.000.
- Transporte: $200.000.
- Accesorios: $300.000.

Total: $5.300.000.

El sistema debe descontar únicamente las existencias de los productos que correspondan, calcular los costos de cada elemento y registrar correctamente la cuenta por cobrar y los pagos recibidos.

### 1.3. Costos y rentabilidad

Calcular correctamente:

- Ingresos por ventas.
- Costos de productos vendidos.
- Costos de servicios prestados.
- Costos de fabricación.
- Mano de obra.
- Utilidad bruta.
- Gastos operativos.
- Utilidad neta.
- Margen de ganancia.
- Flujo de caja.
- Cuentas por cobrar.

Diferenciar el margen sobre el precio de venta del porcentaje de ganancia aplicado sobre el costo.

No confundir utilidad con dinero disponible en caja.

### 1.4. Validaciones

- Un servicio debe poder venderse sin inventario.
- Una venta mixta debe descontar exclusivamente los productos correspondientes.
- Una venta a crédito debe generar cartera.
- Un pago parcial debe reducir el saldo pendiente.
- Los costos históricos deben conservarse.
- Una operación repetida accidentalmente no debe duplicar registros.
- La confirmación de una venta debe ser atómica.

---

# FASE 2. Compras y costos reales de inventario

## Objetivo

Permitir registrar el costo real de cada compra, independientemente del costo actual del catálogo.

### 2.1. Mejorar el formulario de compras

Permitir modificar por cada línea:

- Cantidad.
- Unidad de medida.
- Costo unitario real.
- Descuentos.
- Impuestos, cuando correspondan.
- Transporte.
- Costos adicionales.
- Proveedor.
- Fecha de recepción.

Los costos adicionales deben poder distribuirse entre los productos mediante un criterio explícito y consistente.

### 2.2. Actualización del costo promedio

Implementar o verificar el costo promedio ponderado.

Ejemplo:

- Existencias actuales: 10 unidades.
- Costo unitario actual: $10.000.
- Nueva compra: 20 unidades.
- Nuevo costo unitario: $13.000.

Costo acumulado: $360.000.

Existencias totales: 30 unidades.

Nuevo costo promedio: $12.000.

Las ventas realizadas anteriormente deben conservar su costo histórico.

No actualizar retroactivamente la utilidad de ventas ya confirmadas.

### 2.3. Historial de compras

Permitir consultar:

- Historial de costos por producto.
- Variaciones de precios.
- Compras por proveedor.
- Último costo de compra.
- Costo promedio.
- Cuentas por pagar.
- Pagos parciales.
- Mercancía recibida y pendiente.

Las compras a crédito deben incrementar las cuentas por pagar sin generar una salida de efectivo hasta que se realice el pago correspondiente.

---

# FASE 3. Configuración adaptable al usuario

## Objetivo

Evitar que todos los usuarios tengan que visualizar módulos que no necesitan.

### 3.1. Configuración inicial

Después del registro, permitir seleccionar una o varias modalidades:

- Finanzas personales.
- Comercio de productos.
- Prestación de servicios.
- Fabricación y producción.
- Gestión de empleados y colaboradores.

Las modalidades deben poder combinarse y modificarse posteriormente.

No crear aplicaciones independientes para cada actividad económica. Utilizar una arquitectura modular compartida.

### 3.2. Adaptación de la interfaz

Según las modalidades seleccionadas, adaptar:

- Menú de navegación.
- Dashboard.
- Accesos rápidos.
- Formularios.
- Indicadores financieros.
- Informes.
- Funcionalidades disponibles.

Ejemplos:

**Usuario personal:**

Mostrar ingresos, gastos, cuentas, presupuestos, metas, ahorro y deudas.

**Prestador de servicios:**

Mostrar servicios, clientes, cotizaciones, ventas, cobros, gastos y rentabilidad.

No obligarlo a configurar inventario.

**Comerciante:**

Mostrar productos, inventario, proveedores, compras, ventas, caja y clientes.

**Fabricante:**

Mostrar materias primas, recetas, producción, mano de obra, costos, productos terminados y ventas.

**Negocio mixto:**

Permitir combinar los módulos necesarios.

### 3.3. Configuración posterior

Permitir activar y desactivar módulos desde los ajustes.

Desactivar un módulo no debe eliminar sus registros históricos ni romper operaciones relacionadas.

### 3.4. Finanzas personales

Revisar y mejorar:

- Transferencias reales entre cuentas.
- Diferenciación entre saldo disponible y ahorro reservado.
- Presupuestos con historial mensual.
- Pagos de deudas vinculados a movimientos financieros.
- Metas de ahorro.
- Saldos iniciales.
- Conciliación de cuentas.

Una transferencia entre cuentas propias no debe contabilizarse como un ingreso o gasto nuevo.

---

# FASE 4. Cotizaciones, anticipos y trabajos por encargo

## Objetivo

Cubrir negocios que reciben pedidos y pagos antes de entregar un producto o prestar un servicio.

### 4.1. Cotizaciones

Permitir crear cotizaciones con:

- Cliente.
- Productos.
- Servicios.
- Fabricación personalizada.
- Mano de obra.
- Materiales.
- Descuentos.
- Costos adicionales.
- Fecha de creación.
- Fecha de vencimiento.
- Condiciones comerciales.
- Tiempo estimado de entrega.

Estados:

- Borrador.
- Enviada.
- Aceptada.
- Rechazada.
- Vencida.
- Convertida en pedido o venta.

Una cotización no debe generar ingresos, cuentas por cobrar ni descuentos de inventario automáticamente.

### 4.2. Anticipos

Permitir recibir anticipos antes de confirmar una venta o entregar un trabajo.

Ejemplo:

- Valor del trabajo: $5.000.000.
- Anticipo recibido: $2.000.000.
- Segundo pago: $1.000.000.
- Saldo pendiente: $2.000.000.

El sistema debe reconocer el dinero recibido en caja, mantenerlo identificado como anticipo y aplicarlo posteriormente a la venta sin duplicar ingresos.

### 4.3. Órdenes de trabajo

Permitir gestionar trabajos por encargo mediante:

- Cliente.
- Descripción.
- Materiales necesarios.
- Servicios incluidos.
- Trabajadores asignados.
- Costos estimados.
- Costos reales.
- Fecha de inicio.
- Fecha estimada de entrega.
- Anticipos.
- Saldo pendiente.
- Observaciones.

Estados:

- Pendiente.
- Aprobado.
- En proceso.
- Pausado.
- Terminado.
- Entregado.
- Cancelado.

### 4.4. Mano de obra flexible

Permitir registrar trabajadores formales e informales y calcular sus pagos por:

- Hora.
- Día.
- Semana.
- Mes.
- Unidad producida.
- Trabajo realizado.
- Comisión.
- Valor acordado.

Ejemplo:

Un trabajador fabrica 20 camisas y recibe $5.000 por cada unidad.

Costo total de mano de obra: $100.000.

Este costo debe poder vincularse a la fabricación, orden de trabajo o servicio correspondiente.

Diferenciar la obligación de pago al trabajador del desembolso efectivo.

---

# FASE 5. Colaboradores, roles y permisos

## Objetivo

Permitir que varias personas trabajen dentro de un mismo negocio utilizando cuentas independientes y permisos seguros.

### 5.1. Colaboradores

Implementar o completar:

- Invitaciones de usuarios.
- Acceso individual.
- Aceptación de invitaciones.
- Vinculación a negocios.
- Activación y desactivación de accesos.
- Administración de permisos.
- Revocación de sesiones cuando corresponda.

Diferenciar entre un empleado registrado para efectos administrativos y un colaborador autorizado para ingresar a la aplicación.

### 5.2. Roles

Contemplar inicialmente:

- Propietario.
- Administrador.
- Contador.
- Vendedor.
- Cajero.
- Encargado de inventario.
- Encargado de producción.
- Usuario de solo lectura.

Permitir permisos específicos según las necesidades del negocio.

### 5.3. Seguridad

Validar todos los permisos desde el servidor, no únicamente desde la interfaz.

Garantizar que:

- Un colaborador no pueda acceder a negocios ajenos.
- Un vendedor no pueda modificar costos sin autorización.
- Un cajero no pueda eliminar movimientos históricos.
- Un encargado de inventario no pueda acceder a información financiera restringida.
- Ningún colaborador pueda acceder a las finanzas personales del propietario sin autorización expresa.

### 5.4. Auditoría

Registrar:

- Usuario responsable.
- Fecha y hora.
- Operación realizada.
- Entidad modificada.
- Valores anteriores y posteriores cuando corresponda.
- Negocio asociado.

No registrar contraseñas, tokens ni información sensible innecesaria.

---

# FASE 6. Gestión de caja y devoluciones

## Objetivo

Completar las operaciones comerciales del día a día.

### 6.1. Control de caja

Implementar o mejorar:

- Apertura de caja.
- Saldo inicial.
- Ingresos.
- Egresos.
- Ventas en efectivo.
- Cobros de cartera.
- Retiros.
- Cierre de caja.
- Saldo esperado.
- Saldo real.
- Diferencias de caja.
- Historial de cierres.
- Responsable de cada operación.

Diferenciar los medios de pago:

- Efectivo.
- Transferencia bancaria.
- Tarjeta.
- Nequi.
- Daviplata.
- Crédito.
- Otros medios personalizados.

Permitir pagos combinados sin duplicar movimientos.

### 6.2. Devoluciones parciales y totales

Completar las funcionalidades existentes para permitir:

- Seleccionar productos específicos de una venta.
- Indicar cantidades devueltas.
- Registrar el motivo.
- Reintegrar mercancía apta al inventario.
- Registrar mercancía dañada sin reintegrarla como disponible.
- Realizar reembolsos.
- Generar saldos a favor.
- Ajustar cuentas por cobrar.
- Ajustar costos y utilidad.
- Mantener trazabilidad con la venta original.

Para los servicios, permitir ajustes monetarios sin generar movimientos de inventario.

Ejemplo:

Un cliente compra 10 productos y devuelve 3.

El sistema debe conservar la venta original, registrar la devolución de las 3 unidades, ajustar los valores correspondientes y reintegrar únicamente la mercancía apta.

Impedir devoluciones superiores a la cantidad originalmente vendida.

---

# FASE 7. Estabilidad, seguridad y preparación para producción

## Objetivo

Preparar MiBolsillo para ser utilizada por usuarios reales desde computadores y dispositivos móviles.

### 7.1. Arquitectura

Revisar:

- Separación de responsabilidades.
- Modularidad.
- Servicios compartidos.
- Estado global.
- Persistencia.
- Contratos entre módulos.
- API.
- Base de datos.
- Rendimiento.
- Escalabilidad.
- Compatibilidad entre plataformas.

Evitar múltiples fuentes de verdad para los mismos datos financieros.

### 7.2. Seguridad

Verificar:

- Autenticación.
- Autorización.
- Gestión de sesiones.
- Validaciones del servidor.
- Protección contra inyecciones.
- Protección contra XSS y CSRF.
- Límites de solicitudes.
- Aislamiento de usuarios y negocios.
- Gestión de secretos.
- HTTPS.
- Recuperación de contraseñas.
- Dependencias vulnerables.
- Privacidad de la información.

Conservar las mejoras de seguridad implementadas en fases anteriores.

### 7.3. Persistencia y recuperación

Garantizar:

- Guardado permanente de información.
- Transacciones atómicas.
- Recuperación ante operaciones interrumpidas.
- Protección contra duplicados.
- Copias de seguridad.
- Restauración comprobada.
- Migraciones versionadas.
- Integridad referencial.
- Manejo de operaciones concurrentes.

Utilizar representaciones monetarias de precisión exacta y reglas de redondeo consistentes.

### 7.4. Compatibilidad

Realizar pruebas en:

- Computadores.
- Navegadores de escritorio.
- Navegadores móviles.
- Android.
- Diferentes resoluciones.
- Conexiones lentas.
- Interrupciones de conexión.

Si existe un proyecto Android con Capacitor, conservarlo y comprobar su integración con los servicios de autenticación, persistencia y recuperación.

No afirmar que la aplicación funciona sin conexión o en Android hasta haberlo verificado.

### 7.5. Rendimiento

Optimizar:

- Tiempo de carga.
- Consultas a la base de datos.
- Renderizado de componentes.
- Gráficos.
- Listados extensos.
- Paginación.
- Carga diferida.
- Consumo de memoria.
- Solicitudes al servidor.

No sacrificar seguridad ni consistencia financiera para mejorar el rendimiento.

---

# 3. Escenarios obligatorios de pruebas

Realizar simulaciones completas con datos aislados de prueba para los siguientes perfiles:

1. Persona que administra su salario, gastos, ahorro y deudas.
2. Tienda de ropa que compra y vende mercancía.
3. Empresa de piscinas que fabrica, instala y transporta productos.
4. Taller de confección que utiliza recetas y paga por unidad producida.
5. Profesional independiente que cobra servicios por hora.
6. Trabajador informal que cobra por trabajo realizado.
7. Negocio que vende productos y servicios simultáneamente.
8. Negocio que recibe anticipos antes de realizar una entrega.
9. Empresa con varios colaboradores y permisos diferentes.
10. Comercio que realiza devoluciones parciales y cierres de caja.

En cada escenario verificar:

- Saldos.
- Ingresos.
- Egresos.
- Costos.
- Utilidades.
- Inventario.
- Cartera.
- Cuentas por pagar.
- Persistencia.
- Permisos.
- Historial.
- Recuperación de operaciones.
- Ausencia de duplicados.

Incluir pruebas unitarias, de integración, de regresión, de seguridad y de extremo a extremo.

# 4. Funcionalidades futuras

Preparar la arquitectura para incorporar posteriormente módulos opcionales como:

- Restaurantes, mesas y comandas.
- Agendamiento de citas.
- Gestión de proyectos y obras.
- Sucursales.
- Múltiples bodegas.
- Suscripciones y servicios recurrentes.
- Comercio electrónico.
- Facturación electrónica.
- Integraciones bancarias.
- Exportación de informes.
- Automatizaciones.

No implementar estas ampliaciones hasta estabilizar las siete fases principales.

No presentar los documentos comerciales internos como facturas electrónicas legalmente válidas sin implementar y verificar los requisitos normativos correspondientes.

# 5. Entregables obligatorios por fase

Al finalizar cada fase, entregar:

- Diagnóstico inicial.
- Funcionalidades existentes identificadas.
- Funcionalidades nuevas implementadas.
- Archivos modificados.
- Cambios en la base de datos.
- Migraciones realizadas.
- Decisiones de arquitectura.
- Pruebas ejecutadas.
- Resultados reales de las pruebas.
- Errores encontrados y corregidos.
- Riesgos pendientes.
- Limitaciones.
- Instrucciones de verificación manual.
- Recomendaciones para la siguiente fase.

Guardar los informes dentro de la documentación del proyecto.

No inventar resultados de pruebas ni afirmar que una funcionalidad está terminada si no pudo comprobarse.

# 6. Instrucción de ejecución

Comienza realizando una auditoría completa del estado actual de MiBolsillo.

Clasifica cada funcionalidad solicitada como:

- Implementada y verificada.
- Implementada parcialmente.
- Implementada sin verificar.
- No implementada.
- Requiere corrección.

Después de la auditoría, comienza exclusivamente con la Fase 1: Productos, servicios y ventas mixtas.

No reconstruyas toda la aplicación desde cero. Trabaja sobre la arquitectura existente, reutiliza los componentes adecuados y realiza cambios incrementales.

Antes de cualquier migración o modificación estructural, establece un mecanismo de respaldo y reversión.

Al finalizar la Fase 1, ejecuta todas las pruebas existentes y las nuevas pruebas necesarias, documenta los resultados y espera mi autorización para continuar con la Fase 2.

La prioridad absoluta es construir una aplicación financieramente confiable, segura, adaptable y fácil de utilizar.