// Comprobación SMTP y servidor de ensayo aislado; nunca abre la base real.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createEmailDelivery } = require('./email-delivery.cjs');
const { createServer, openStore } = require('./serve-sqlite.cjs');
const { openAccounts } = require('./auth-store.cjs');
const { run } = require('./migrate-schema.cjs');
async function main(mode) {
  if (!['verify', 'test'].includes(mode)) throw new Error('Modo no permitido.');
  const delivery = createEmailDelivery();
  await delivery.verify();
  console.log('Conexión TLS y autenticación con Gmail verificadas. No se envió ningún correo.');
  if (mode === 'verify') return;
  const directory = path.resolve(__dirname, '../tmp/local-email-test');
  fs.mkdirSync(directory, { recursive: true });
  const dbPath = path.join(directory, 'synthetic.sqlite');
  const store = openStore(dbPath);
  try {
    openAccounts(store.db, dbPath);
  } finally {
    store.close();
  }
  // El CLI verifica ruta aislada y snapshot antes de aplicar esta migración explícita.
  run({ filename: dbPath, apply: true, emailCodes: true });
  const server = createServer({
    dbPath,
    email: {
      enabled: true,
      secret: process.env.MIBOLSILLO_EMAIL_CODE_SECRET,
      send: delivery,
    },
  });
  server.on('error', () => {
    console.error('No se pudo abrir el servidor de ensayo en el puerto 5502.');
    server.sqlite.store.close();
    process.exitCode = 1;
  });
  server.listen(5502, '127.0.0.1', () => {
    console.log('Ensayo de correo: http://127.0.0.1:5502');
    console.log('Usa una cuenta de prueba. Esta instalación no contiene tus finanzas habituales.');
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
if (require.main === module) {
  main(process.argv[2]).catch((error) => {
    if (
      [
        'SMTP_AUTH',
        'SMTP_DNS',
        'SMTP_CONNECTION',
        'SMTP_TIMEOUT',
        'SMTP_TLS',
        'SMTP_UNKNOWN',
        'SMTP_CONFIG',
      ].includes(error.code)
    ) {
      console.error(error.code + ': ' + error.message);
      process.exitCode = 1;
      return;
    }
    console.error(
      'No se pudo preparar el ensayo de correo. Revisa la configuración local y la conexión con Gmail.',
    );
    process.exitCode = 1;
  });
}
module.exports = { main };
