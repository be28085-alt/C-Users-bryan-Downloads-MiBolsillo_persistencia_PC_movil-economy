// Crea respaldos SQLite, valida restauraciones y conserva metadatos de recuperación.
'use strict';
// Las copias de cuenta y las instantáneas completas permanecen fuera del árbol público.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createPrivateSnapshot } = require('./private-files.cjs');
const { sameToken, allowedFields } = require('./security-policy.cjs');
const { restoredProfile } = require('./state-authorization.cjs');

const FORMAT = 'MIBOLSILLO_ACCOUNT_BACKUP';
const DAY = 24 * 60 * 60 * 1000;
const fail = (status, message) => Object.assign(new Error(message), { status });
const digest = (raw) => createHash('sha256').update(raw).digest('hex');
const validId = (id) => typeof id === 'string' && /^\d{13}-[0-9a-f-]{36}$/.test(id);
const validRaw = (raw) => {
  if (typeof raw !== 'string') throw fail(400, 'La copia no contiene datos financieros.');
  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw fail(400, 'La copia contiene JSON inválido.');
  }
  if (!envelope?.data || typeof envelope.data !== 'object' || Array.isArray(envelope.data)) {
    throw fail(400, 'Formato de copia inválido.');
  }
  return envelope;
};

/**
 * @typedef {object} AccountBackup
 * @property {string} format Identificador de formato, no una garantía de autenticidad.
 * @property {number} version Versión del contenedor.
 * @property {string} id Identificador del archivo privado de esta copia.
 * @property {string} createdAt Fecha ISO de creación de la copia.
 * @property {string} reason Motivo técnico: manual, periódico o previo a restaurar.
 * @property {{id:number,email:string}} owner Titular usado para autorizar la restauración.
 * @property {string} sourceDatabase Identidad de la instalación de origen.
 * @property {string} checksum SHA-256 del sobre; detecta corrupción, no es una firma.
 * @property {string} raw Sobre financiero privado; no debe aparecer en logs.
 */

/**
 * Prepara las copias y sus rutas HTTP sobre la conexión privada ya autorizada.
 * @param {object} options Conexión, repositorios, validadores y política de retención.
 * @returns {object} Servicio con handle, close y operaciones administrativas de copia.
 * @throws {Error} Si falla la preparación del directorio o metadatos SQLite.
 * Programa snapshots al iniciar; close cancela el arranque diferido y el intervalo.
 */
function createBackupService({
  db,
  dbPath,
  accounts,
  validateState,
  revisionOf,
  intervalMs = DAY,
  retention = 7,
  accountRetention = 30,
  directory = path.join(path.dirname(dbPath), 'backups'),
}) {
  directory = path.resolve(directory);
  const systemDirectory = path.join(directory, 'database');
  fs.mkdirSync(systemDirectory, { recursive: true, mode: 0o700 });
  db.exec(
    'CREATE TABLE IF NOT EXISTS backup_meta (id INTEGER PRIMARY KEY CHECK(id=1), instance_id TEXT NOT NULL)',
  );
  db.prepare('INSERT OR IGNORE INTO backup_meta(id,instance_id) VALUES(1,?)').run(randomUUID());
  const sourceDatabase = db
    .prepare('SELECT instance_id FROM backup_meta WHERE id=1')
    .get().instance_id;
  let lastError = null;
  const accountDirectory = (id) => {
    if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) throw fail(403, 'Cuenta no válida.');
    return path.join(directory, 'accounts', String(id));
  };
  const atomicWrite = (filename, content) => {
    fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
    const temporary = filename + '.tmp-' + randomUUID();
    try {
      fs.writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, filename);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  };
  function prune(folder, suffix, count) {
    const files = fs
      .readdirSync(folder)
      .filter((name) => name.endsWith(suffix) && /^\d{13}-[0-9a-f-]{36}\./.test(name))
      .sort()
      .reverse();
    for (const filename of files.slice(Math.max(1, count))) {
      fs.unlinkSync(path.join(folder, filename));
    }
  }
  /**
   * @param {{id:number,email:string}} user Titular resuelto por el servidor.
   * @param {string} reason Motivo técnico de la copia, sin información financiera.
   * @param {string} raw Sobre confirmado de esa cuenta.
   * @returns {AccountBackup} Copia escrita atómicamente antes de aplicar retención.
   * @throws {Error} Si el sobre o la escritura no son admisibles.
   */
  function accountBackup(user, reason = 'manual', raw = accounts.scoped(user.id).get()) {
    validRaw(raw);
    const id = Date.now() + '-' + randomUUID();
    const backup = {
      format: FORMAT,
      version: 1,
      id,
      createdAt: new Date().toISOString(),
      reason,
      owner: { id: Number(user.id), email: user.email },
      sourceDatabase,
      checksum: digest(raw),
      raw,
    };
    const folder = accountDirectory(user.id);
    atomicWrite(path.join(folder, id + '.json'), JSON.stringify(backup));
    prune(folder, '.json', accountRetention);
    return backup;
  }
  function readBackup(userId, id) {
    if (!validId(id)) throw fail(400, 'Identificador de respaldo no válido.');
    try {
      return JSON.parse(fs.readFileSync(path.join(accountDirectory(userId), id + '.json'), 'utf8'));
    } catch {
      throw fail(404, 'No se encontró ese respaldo de tu cuenta.');
    }
  }
  function publicBackup(backup) {
    return {
      id: backup.id,
      createdAt: backup.createdAt,
      reason: backup.reason,
      bytes: Buffer.byteLength(backup.raw),
    };
  }
  function list(userId) {
    const folder = accountDirectory(userId);
    if (!fs.existsSync(folder)) return [];
    // Una copia ilegible se omite de la lista, pero no se elimina ni se publica
    // el error del sistema de archivos con su ruta privada.
    return fs
      .readdirSync(folder)
      .filter((name) => name.endsWith('.json') && validId(name.slice(0, -5)))
      .sort()
      .reverse()
      .map((name) => {
        try {
          return publicBackup(readBackup(userId, name.slice(0, -5)));
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }
  /**
   * @param {boolean} force Omite solo la comprobación de intervalo, no la integridad.
   * @returns {boolean} Si se publicó una instantánea consistente y verificada.
   * @throws {Error} Si falla crear o comprobar la copia; conserva la fuente.
   * La limpieza posterior opera únicamente sobre nombres del formato de respaldo.
   */
  function createScheduledBackup(force = false) {
    const previous = fs
      .readdirSync(systemDirectory)
      .filter((name) => /^\d{13}-[0-9a-f-]{36}\.sqlite$/.test(name))
      .sort()
      .at(-1);
    if (!force && previous && Date.now() - Number(previous.slice(0, 13)) < intervalMs) return false;
    const id = Date.now() + '-' + randomUUID(),
      filename = path.join(systemDirectory, id + '.sqlite');
    const temporary = filename + '.tmp';
    try {
      // VACUUM INTO incluye el estado confirmado aunque existan páginas en WAL.
      createPrivateSnapshot(db, temporary);
      const check = new DatabaseSync(temporary, { readOnly: true });
      try {
        if (check.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
          throw Error('La instantánea SQLite no superó la verificación.');
        }
      } finally {
        check.close();
      }
      fs.renameSync(temporary, filename);
      prune(systemDirectory, '.sqlite', retention);
      if (accounts) {
        for (const user of db.prepare('SELECT id,email FROM auth_users').all()) {
          accountBackup(user, 'periodic');
        }
      }
      lastError = null;
      return true;
    } catch (error) {
      lastError = error.message;
      throw error;
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  function scheduled() {
    try {
      createScheduledBackup();
    } catch {
      console.error('backup-schedule-failed', randomUUID());
    }
  }
  // Diferir el primer snapshot hasta que termine la apertura del servidor.
  const initial = setImmediate(scheduled);
  const timer = setInterval(scheduled, Math.max(100, intervalMs));
  timer.unref();

  /**
   * @param {import('node:http').IncomingMessage} req Solicitud de una ruta de copias.
   * @param {import('node:http').ServerResponse} res Respuesta con errores saneados.
   * @param {object} context Sesión y adaptadores elegidos por la composición HTTP.
   * @returns {Promise<boolean>} Si esta ruta fue atendida, incluso si se rechazó.
   * Restaurar exige identidad, CSRF, confirmación y revisión; finanzas y perfil
   * nunca se confirman por separado ni se cambia la credencial de acceso.
   */
  async function handle(req, res, { session, readJSON, send }) {
    const resource = new URL(req.url, 'http://localhost').pathname;
    if (!/^\/api\/backups(?:\/|$)/.test(resource)) return false;
    if (!session?.user || !accounts) {
      send(res, 401, { error: 'Inicia sesión para consultar tus respaldos.' });
      return true;
    }
    try {
      const user = session.user;
      if (
        req.method !== 'GET' &&
        !sameToken(req.headers['x-mibolsillo-token'], session.csrfToken)
      ) {
        throw fail(403, 'Token de sesión no válido.');
      }
      if (req.method === 'GET' && resource === '/api/backups') {
        send(res, 200, {
          backups: list(user.id),
          automaticIntervalHours: intervalMs / 3600000,
          automaticError: lastError
            ? 'No se pudo crear el respaldo automático más reciente. Puedes crear uno manual.'
            : null,
        });
      } else if (req.method === 'POST' && resource === '/api/backups') {
        const created = accountBackup(user);
        send(res, 201, { backup: publicBackup(created) });
      } else if (req.method === 'POST' && resource === '/api/backups/restore') {
        if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
          throw fail(415, 'Use application/json.');
        }
        const body = await readJSON(req);
        allowedFields(body, ['id', 'backup', 'confirm', 'expectedRevision'], 403);
        if (!body || body.confirm !== true || Boolean(body.id) === Boolean(body.backup)) {
          throw fail(
            400,
            'Selecciona una copia y confirma que deseas reemplazar tus datos actuales.',
          );
        }
        const backup = body.id ? readBackup(user.id, body.id) : body.backup;
        if (
          !backup ||
          backup.format !== FORMAT ||
          backup.version !== 1 ||
          typeof backup.raw !== 'string' ||
          backup.checksum !== digest(backup.raw)
        ) {
          throw fail(400, 'La copia está dañada o no es un respaldo compatible.');
        }
        const ownLocal =
          backup.sourceDatabase === sourceDatabase && Number(backup.owner?.id) === Number(user.id);
        const ownPortable =
          typeof backup.owner?.email === 'string' &&
          backup.owner.email.toLowerCase() === user.email.toLowerCase();
        if (!ownLocal && !ownPortable) throw fail(403, 'La copia pertenece a otra cuenta.');
        const current = accounts.scoped(user.id).get();
        if (body.expectedRevision !== revisionOf(current)) {
          throw fail(
            409,
            'Tus datos cambiaron mientras revisabas la copia. Actualiza la lista y vuelve a intentarlo.',
          );
        }
        const candidate = validRaw(backup.raw),
          original = validRaw(current);
        // Restaurar finanzas conserva la identidad, los permisos y la credencial actuales.
        candidate.data.usuario = restoredProfile(
          {
            ...candidate.data.usuario,
            nombre: original.data.usuario.nombre,
            email: original.data.usuario.email,
            iniciales: original.data.usuario.iniciales,
          },
          original.data.usuario,
        );
        validateState(candidate.data, null, { strict: true });
        const safety = accountBackup(user, 'before-restore', current);
        const raw = JSON.stringify({
          ...candidate,
          updatedAt: new Date().toISOString(),
          updatedBy: 'backup-restore',
          revision: randomUUID(),
        });
        const result = accounts.scoped(user.id).compareAndSet(current, raw);
        if (!result.ok) {
          throw fail(
            409,
            'Los datos cambiaron antes de restaurar. Se conservó una copia de seguridad; vuelve a revisar el estado actual.',
          );
        }
        send(res, 200, { ok: true, safetyBackup: publicBackup(safety), revision: revisionOf(raw) });
      } else if (req.method === 'GET' && resource.startsWith('/api/backups/')) {
        const backup = readBackup(user.id, resource.slice('/api/backups/'.length));
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="mibolsillo-respaldo-${backup.id}.json"`,
        );
        send(res, 200, backup);
      } else send(res, 405, { error: 'Método no permitido.' });
    } catch (error) {
      send(res, error.status || 500, {
        error: error.status
          ? error.message
          : 'No se pudo completar el respaldo. Tus datos actuales se conservan.',
      });
    }
    return true;
  }
  return {
    handle,
    close() {
      clearImmediate(initial);
      clearInterval(timer);
    },
    createScheduledBackup,
    directory,
    list,
    accountBackup,
  };
}
module.exports = { createBackupService, FORMAT };
