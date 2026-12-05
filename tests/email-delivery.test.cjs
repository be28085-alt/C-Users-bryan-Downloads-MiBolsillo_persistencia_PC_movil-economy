// El transporte se sustituye en memoria: nunca conecta con SMTP ni envía correo real.
'use strict';
const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { createEmailDelivery } = require('../scripts/email-delivery.cjs');
test('la comprobación SMTP no envía correo y los fallos no revelan credenciales', async () => {
  let sent = 0;
  const factory = mock.method(nodemailer, 'createTransport', () => ({
    verify: async () => true,
    sendMail: async () => {
      sent++;
      throw new Error('password=secreto-ficticio servidor=privado');
    },
  }));
  try {
    const delivery = createEmailDelivery({ MIBOLSILLO_SMTP_PASSWORD: 'secreto-ficticio' });
    await delivery.verify();
    assert.equal(sent, 0);
    await assert.rejects(
      () => delivery({ email: 'persona@example.test', code: '123456', purpose: 'register' }),
      (error) =>
        error.status === 503 &&
        !error.message.includes('secreto-ficticio') &&
        !error.message.includes('privado'),
    );
    assert.equal(sent, 1);
    assert.equal(factory.mock.calls[0].arguments[0].tls.rejectUnauthorized, true);
  } finally {
    factory.mock.restore();
  }
});

test('la verificación distingue autenticación, certificado y red sin revelar errores SMTP originales', async () => {
  let reason;
  const factory = mock.method(nodemailer, 'createTransport', () => ({
    verify: async () => {
      throw reason;
    },
  }));
  try {
    const delivery = createEmailDelivery({ MIBOLSILLO_SMTP_PASSWORD: 'secreto-ficticio' });
    for (const [code, expected] of [
      ['EAUTH', 'SMTP_AUTH'],
      ['SELF_SIGNED_CERT_IN_CHAIN', 'SMTP_TLS'],
      ['ENOTFOUND', 'SMTP_DNS'],
      ['ETIMEDOUT', 'SMTP_TIMEOUT'],
      ['ECONNREFUSED', 'SMTP_CONNECTION'],
      ['desconocido', 'SMTP_UNKNOWN'],
    ]) {
      reason = Object.assign(new Error('password=secreto-ficticio; respuesta-privada'), { code });
      await assert.rejects(
        () => delivery.verify(),
        (error) =>
          error.code === expected &&
          !error.message.includes('secreto-ficticio') &&
          !error.message.includes('respuesta-privada'),
      );
    }
  } finally {
    factory.mock.restore();
  }
});
