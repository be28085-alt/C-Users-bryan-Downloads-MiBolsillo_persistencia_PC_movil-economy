// Códigos de un uso: HMAC persistido, caducidad, intentos y envío sin secretos en registros.
'use strict';
const { randomInt, randomBytes, createHmac, timingSafeEqual, createHash } = require('node:crypto');
const problem = (status, message) => Object.assign(new Error(message), { status });
const invalid = () =>
  problem(400, 'Código incorrecto, vencido o ya utilizado. Solicita uno nuevo.');
const fingerprint = (row) =>
  row
    ? createHash('sha256')
        .update(
          String(row.id) + ':' + row.email + ':' + Buffer.from(row.password_hash).toString('hex'),
        )
        .digest('hex')
    : null;
function normalizeEmail(email) {
  if (
    typeof email !== 'string' ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    throw problem(400, 'Escribe un correo electrónico válido.');
  }
  return email.trim().toLowerCase();
}
function createEmailCodes(db, { secret, send, now = Date.now }) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof send !== 'function') {
    throw new Error('Configura el envío y una clave de códigos de al menos 32 caracteres.');
  }
  if (
    !db.prepare("SELECT 1 FROM sqlite_schema WHERE name='auth_email_schema'").get() ||
    !db.prepare("SELECT 1 FROM auth_email_schema WHERE version='007-001-email-codes'").get()
  ) {
    throw new Error('Falta aplicar explícitamente la migración de códigos de correo.');
  }
  const hash = (email, purpose, id, code) =>
    createHmac('sha256', secret)
      .update(JSON.stringify([email, purpose, id, code]))
      .digest('hex');
  const find = (email, purpose) =>
    db.prepare('SELECT * FROM auth_email_codes WHERE email=? AND purpose=?').get(email, purpose);
  function check(email, purpose, code) {
    const row = find(email, purpose);
    if (!row || !row.ready || row.expires_at <= now() || row.attempts >= 5) throw invalid();
    db.prepare('UPDATE auth_email_codes SET attempts=attempts+1 WHERE email=? AND purpose=?').run(
      email,
      purpose,
    );
    const actual = hash(email, purpose, row.challenge_id, typeof code === 'string' ? code : '');
    if (!timingSafeEqual(Buffer.from(actual), Buffer.from(row.code_hash))) throw invalid();
    return row;
  }
  return {
    async issue(input, purpose) {
      const email = normalizeEmail(input);
      if (!['register', 'reset'].includes(purpose)) throw problem(400, 'Solicitud inválida.');
      const previous = find(email, purpose);
      if (previous && previous.resend_after > now()) {
        throw problem(429, 'Espera un minuto antes de solicitar otro código.');
      }
      const id = randomBytes(24).toString('hex');
      const code = String(randomInt(1000000)).padStart(6, '0');
      const account = db
        .prepare('SELECT id,email,password_hash FROM auth_users WHERE email=?')
        .get(email);
      db.prepare('DELETE FROM auth_email_codes WHERE expires_at<=?').run(now());
      db.prepare(
        `INSERT INTO auth_email_codes(email,purpose,challenge_id,code_hash,credential_hash,expires_at,resend_after,attempts,ready)
        VALUES(?,?,?,?,?,?,?,0,0) ON CONFLICT(email,purpose) DO UPDATE SET challenge_id=excluded.challenge_id,code_hash=excluded.code_hash,credential_hash=excluded.credential_hash,expires_at=excluded.expires_at,resend_after=excluded.resend_after,attempts=0,ready=0`,
      ).run(
        email,
        purpose,
        id,
        hash(email, purpose, id, code),
        fingerprint(account),
        now() + 600000,
        now() + 60000,
      );
      // También se responde/envía igual para correos sin cuenta; no se revela su existencia.
      await send({ email, purpose, code });
      db.prepare(
        'UPDATE auth_email_codes SET ready=1 WHERE email=? AND purpose=? AND challenge_id=?',
      ).run(email, purpose, id);
      return {
        codeRequired: true,
        message:
          'Si puedes recibir correos en esa dirección, revisa el código. Caduca en 10 minutos.',
      };
    },
    check,
    /** Debe llamarse dentro de la misma transacción que crea la cuenta o cambia la credencial. */
    consume(proof, account = null) {
      const row = find(proof.email, proof.purpose);
      if (
        !row ||
        row.challenge_id !== proof.challenge_id ||
        !row.ready ||
        row.expires_at <= now() ||
        row.attempts > 5 ||
        (row.purpose === 'reset' && (!account || fingerprint(account) !== row.credential_hash))
      ) {
        throw invalid();
      }
      db.prepare('UPDATE auth_email_codes SET ready=0 WHERE email=? AND purpose=?').run(
        row.email,
        row.purpose,
      );
    },
  };
}
module.exports = { createEmailCodes, normalizeEmail };
