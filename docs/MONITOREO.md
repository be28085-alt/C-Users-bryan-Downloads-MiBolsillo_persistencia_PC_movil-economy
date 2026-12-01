# Monitoreo privado de rendimiento

Los harness de scripts/performance registran tiempos agregados, estados, CPU/memoria y tamaños sobre datos ficticios. No crean endpoints ni plataformas externas. La auditoría de seguridad existente mantiene sus registros mínimos; no se agregaron cuerpos, SQL con valores, correos, cookies o tokens a logs de producción.

En una operación autorizada, recolectar latencia por ruta lógica sin query/identidad, percentiles con ventana y volumen suficientes, 5xx, 429, conflictos 409, CPU/RSS, disco libre, busy y último backup válido. Mantener métricas administrativas locales/protegidas y retención acotada. Un 429 esperado es protección, no éxito financiero. Un 409 exige revisar la revisión, nunca rebase silencioso.

La caché gzip contiene solo bytes públicos, acotados y descartados al cerrar. La caché de sentencias no contiene resultados y liga vida a la conexión. No se introdujo memoización financiera entre cuentas; los índices de proveedores son efímeros por llamada. La estabilidad de 60 s no descarta fugas a largo plazo. Medir sesiones de horas y heap/listeners/gráficos antes de afirmar ausencia de fugas.
