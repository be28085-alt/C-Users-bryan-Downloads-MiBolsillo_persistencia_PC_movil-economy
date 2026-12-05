// Inicio explícito de producción, sin migraciones ni configuración DPAPI del equipo local.
'use strict';
const { checkProduction, ROOT } = require('./config.cjs');
const { createServer } = require('../serve-sqlite.cjs');
function start() {
  const result = checkProduction();
  if (!result.ok) throw new Error(result.codes.join(','));
  const server = createServer({
    root: ROOT,
    dbPath: process.env.MIBOLSILLO_DB_PATH,
    host: '127.0.0.1',
  });
  server.on('error', () => {
    console.error('PRODUCTION_LISTEN_FAILED');
    process.exitCode = 1;
    server.close();
  });
  server.listen(Number(process.env.PORT), '127.0.0.1', () =>
    console.log('MIBOLSILLO_PRODUCTION_READY'),
  );
  let closing = false;
  function close() {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => server.closeAllConnections(), 30000);
    deadline.unref();
    server.close(() => clearTimeout(deadline));
  }
  process.on('SIGTERM', close);
  process.on('SIGINT', close);
  return server;
}
if (require.main === module) {
  try {
    start();
  } catch {
    console.error('PRODUCTION_START_REFUSED: ejecuta release:check para revisar la configuración.');
    process.exitCode = 1;
  }
}
module.exports = { start };
