# Rendimiento medido — fase 7

Fecha: 30 de noviembre de 2026. Entorno local Windows 10.0.26300, Intel i5-11400H, 12 CPU lógicas, RAM 8297684992 bytes; Node v26.13.1, SQLite 3.54.1. Los valores no constituyen SLA. No se instalaron dependencias ni se modificó el hosting.

## Indicadores empresariales

Tres repeticiones por volumen; mediana en ms. El fixture tiene N compras, N referencias derivadas a pendientes y floor(N/100) proveedores (mínimo 1). No representa N entidades distribuidas uniformemente ni carga DOM de 100000 filas. Los SHA-256 del resultado completo coinciden antes/después en los cinco tamaños. La agrupación conserva centavos BigInt, fechas, cancelaciones, orden de proveedores y datos originales; los índices viven solo durante la llamada.

| Compras | Antes ms | Después ms | Reducción mediana |
|---|---:|---:|---:|
| 100 | 0.60 | 0.93 | -56.2% |
| 1000 | 5.40 | 4.95 | 8.3% |
| 10000 | 83.70 | 43.41 | 48.1% |
| 50000 | 1304.58 | 172.83 | 86.8% |
| 100000 | 4278.19 | 340.61 | 92.0% |

La muestra pequeña de 100 registros empeora en menos de 1 ms; se acepta ese costo a cambio de eliminar el crecimiento proveedores×compras. No se promete mejorar cada ejecución ni todo el dashboard por ese porcentaje.

## SQLite

10000 consultas de recibo por ejecución, tres repeticiones, base en memoria. Mediana: 62.95→10.38 ms (83.5% menos). Preparaciones: 10000→1 por conexión para esa consulta. Se reutilizan como máximo tres sentencias, ligadas a DatabaseSync mediante WeakMap; todos los parámetros se enlazan en cada uso. No se cachean resultados, usuarios, sesiones o documentos. Se prueban scopes distintos y actualización visible del resultado. No cambian SQL, índices, transacciones, WAL, FULL o busy_timeout. La migración de índices de fase 6 permanece explícita y no se ejecuta sobre datos reales.

## Carga inicial

Tres cargas por modo, documento sintético vacío, HTTPS externos bloqueados igual en ambos lados. Móvil: 390 px, CPU ×4, 1.6 Mbps y 150 ms; PC: 1366 px, sin limitación artificial. Navigation/PerformanceObserver/CDP recogen TTFB, FCP, LCP observado, CLS, bytes, solicitudes, ScriptDuration y JSHeapUsedSize; JSON completos en tmp/performance-phase7.

Móvil: mediana LCP 6396→3856 ms (39.7% menos); transferencia 1074001→405646 bytes (62.2% menos). PC: LCP mediano 352→396 ms; no se acredita mejora de tiempo PC. Solicitudes: 78→78; no se afirma reducción del número de peticiones. CLS observado: 0 en estas cargas; no equivale al percentil de campo. El beneficio de gzip es transferencia menor, con CPU de compresión inicial y caché pública caliente acotada. INP de campo no se midió. La suma de longtasks es un proxy de bloqueo en ventana corta, no TBT oficial de Lighthouse.

Se comprimen únicamente JS/CSS canónicos públicos negociados por Accept-Encoding; q=0 se respeta. El cache tiene límites 128 entradas/2 MiB, clave por contenido e invalidación efectiva al cambiar bytes, y se vacía al cerrar servidor. HTML autenticado, API y bootstrap quedan fuera y conservan no-store. No hay caché privada nueva, CDN ni service worker.

## Presupuestos y pendientes

Objetivos de laboratorio para reevaluar con el mismo fixture: indicadores 100000 compras <1 s, consultas 10000 recibos <25 ms, transferencia móvil <500000 bytes, cero discrepancias financieras y cero exposición entre cuentas. Son presupuestos de desarrollo, no límites contractuales para hardware distinto. LCP ≤2.5 s, INP ≤200 ms y CLS ≤0.1 son referencias de experiencia que requieren medición apropiada: el objetivo móvil LCP aún no se alcanza.

No se introdujeron virtualización/paginación visible, lazy loading de namespaces interdependientes, eliminación automática de CSS o reconstrucción del motor de gráficos sin evidencia y diseño seguro. Los campos de carga de módulos/tablas/gráficos con grandes datos no se midieron exhaustivamente; permanecen pendientes. Las pruebas funcionales verifican navegación y gráficos, no una sesión de horas sin fugas.

Referencias primarias: [LCP y diferencia de medición](https://web.dev/articles/lcp), [compresión Node](https://nodejs.org/api/zlib.html), [planes SQLite](https://www.sqlite.org/eqp.html).
