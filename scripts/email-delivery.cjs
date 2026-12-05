// Correo transaccional privado; nunca registra destinatarios, códigos ni credenciales.
'use strict';
const nodemailer = require('nodemailer');
/** Clasifica fallos SMTP sin publicar respuestas del proveedor ni valores privados. */
function verificationFailure(error) {
  const details = {
    AUTH: 'Gmail rechazó la autenticación. Usa la contraseña de aplicación de la cuenta remitente.',
    DNS: 'No se pudo resolver smtp.gmail.com. Revisa la conexión y el DNS.',
    CONNECTION: 'No se pudo conectar con Gmail. Revisa Internet, firewall y el puerto SMTP 465.',
    TIMEOUT: 'Gmail no respondió a tiempo. Revisa la conexión y vuelve a intentarlo.',
    TLS: 'No se pudo validar el certificado TLS de Gmail. Revisa fecha del equipo, antivirus y certificados de confianza.',
    UNKNOWN: 'No se pudo verificar Gmail. Revisa la conexión y la configuración del remitente.',
  };
  let kind = 'UNKNOWN';
  if (error?.code === 'EAUTH' || [534, 535].includes(error?.responseCode)) kind = 'AUTH';
  else if (['EDNS', 'ENOTFOUND', 'EAI_AGAIN'].includes(error?.code)) kind = 'DNS';
  else if (['ETIMEDOUT', 'ETIMEOUT'].includes(error?.code)) kind = 'TIMEOUT';
  else if (
    [
      'CERT_HAS_EXPIRED',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'SELF_SIGNED_CERT_IN_CHAIN',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
      'ERR_TLS_CERT_ALTNAME_INVALID',
      'ETLS',
    ].includes(error?.code)
  ) {
    kind = 'TLS';
  } else if (
    [
      'ECONNECTION',
      'ECONNREFUSED',
      'ECONNRESET',
      'EHOSTUNREACH',
      'ENETUNREACH',
      'ESOCKET',
    ].includes(error?.code)
  ) {
    kind = 'CONNECTION';
  }
  return Object.assign(new Error(details[kind]), { code: 'SMTP_' + kind });
}
function createEmailDelivery(env = process.env) {
  const host = env.MIBOLSILLO_SMTP_HOST || 'smtp.gmail.com';
  const port = Number(env.MIBOLSILLO_SMTP_PORT || 465);
  const user = env.MIBOLSILLO_SMTP_USER || 'mibolsillonotificaciones@gmail.com';
  const pass = env.MIBOLSILLO_SMTP_PASSWORD;
  if (!user || !pass || ![465, 587].includes(port) || /[\r\n]/.test(user)) {
    throw Object.assign(new Error('Falta configurar el remitente SMTP seguro.'), {
      code: 'SMTP_CONFIG',
    });
  }
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  const send = async ({ email, code, purpose }) => {
    const registration = purpose === 'register';
    try {
      const result = await transport.sendMail({
        from: { name: 'MiBolsillo', address: user },
        to: email,
        subject: registration
          ? 'Verifica tu correo en MiBolsillo'
          : 'Recupera tu contraseña en MiBolsillo',
        text: `Tu código para ${registration ? 'crear tu cuenta' : 'restablecer tu contraseña'} es: ${code}. Caduca en 10 minutos y solo sirve una vez. No lo compartas. Si no lo solicitaste, ignora este correo.`,
      });
      if (!result.accepted?.length) throw new Error('rejected');
    } catch {
      throw Object.assign(new Error('No se pudo enviar el correo. Espera un minuto y reintenta.'), {
        status: 503,
      });
    }
  };
  /** Comprueba conexión TLS/autenticación SMTP sin enviar mensajes ni devolver credenciales. */
  send.verify = async () => {
    try {
      await transport.verify();
    } catch (error) {
      throw verificationFailure(error);
    }
  };
  return send;
}
module.exports = { createEmailDelivery };
