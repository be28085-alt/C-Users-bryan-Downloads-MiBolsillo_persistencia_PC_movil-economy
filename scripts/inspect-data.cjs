'use strict';
const { parseArgs } = require('node:util');
const { inspectDatabase } = require('./persistence/diagnostics.cjs');
if (require.main === module) {
  try {
    const { values } = parseArgs({ options: { db: { type: 'string' } } });
    if (!values.db) throw new Error('Ruta requerida.');
    const result = inspectDatabase(values.db);
    console.log(JSON.stringify(result, null, 2));
    if (
      !result.checks.quick_check ||
      !result.checks.integrity_check ||
      result.checks.foreignKeyViolations ||
      result.findings.some((finding) => finding.severity === 'error')
    ) {
      process.exitCode = 1;
    }
  } catch {
    console.error(
      'No se pudo revisar la base. Usa --db <copia-aislada-existente>; no se modificaron registros.',
    );
    process.exitCode = 1;
  }
}
