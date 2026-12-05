// Compone el servidor HTTP, SQLite y las guardas de autenticación de PC y móvil.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const os = require('node:os');
const { randomBytes, createHash, randomUUID } = require('node:crypto');
const { createEmailDelivery } = require('./email-delivery.cjs');
const { loadLocalEmail } = require('./local-email-config.cjs');
const { openAccounts } = require('./auth-store.cjs');
const { validateFinancialState } = require('./financial-validation.cjs');
const { revisionOf } = require('./storage-patch.cjs');
const { createBackupService } = require('./backup-store.cjs');
const {
  securityPolicy,
  requestIdentity,
  allowedFields,
  sameToken,
} = require('./security-policy.cjs');
const { createRateLimiter } = require('./rate-limiter.cjs');
const { createSecurityAudit } = require('./security-audit.cjs');
const { openStore } = require('./backend/sqlite-state-repository.cjs');
const { validEnvelope } = require('./backend/state-envelope.cjs');
const { send, readJSON } = require('./backend/http-transport.cjs');
const { handleStorage } = require('./backend/storage-controller.cjs');
const { createPublicCompression } = require('./backend/public-compression.cjs');

const { allowAndroidRequest } = require('./backend/android-origin.cjs');

const ROOT = path.resolve(__dirname, '..');
const AUTH_BODY_MAX_BYTES = 16 * 1024;
const HEADER_TIMEOUT_MS = 10000;
const KEEP_ALIVE_MS = 5000;
const MAX_HEADER_BYTES = 16 * 1024;
const MAX_CONCURRENT_CONNECTIONS = 128;
const MAX_REQUESTS_PER_SOCKET = 1000;
const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
});

/**
 * @param {string} root Raíz administrativa de esta instalación.
 * @param {string} dbPath Ruta administrativa de su base.
 * @returns {string} Huella opaca para reconocer la instancia del lanzador local.
 * No es una credencial y no autoriza solicitudes ni revela rutas privadas.
 */
function serverIdentity(root, dbPath) {
  const canonical = (value) => {
    const absolute = path.resolve(value).replace(/\\/g, '/');
    return process.platform === 'win32' ? absolute.toLowerCase() : absolute;
  };
  return createHash('sha256')
    .update(canonical(root) + '\0' + canonical(dbPath))
    .digest('hex');
}

/** Filtro lógico de recursos; la ruta canónica se comprueba antes de leer el archivo. */
function publicResource(relative) {
  return (
    !relative.includes('\\') &&
    !relative.split('/').some((part) => part.startsWith('.')) &&
    (/^(?:index|desktop|mobile)\.html$/.test(relative) ||
      /^(?:src|styles)\/.+\.(?:js|css|svg|png|jpg|jpeg|webp|gif|woff2?|ttf|txt)$/.test(relative))
  );
}

/**
 * Compone rutas y adaptadores conservando las guardas antes de elegir la cuenta.
 * @param {object} options Configuración de arranque, no recibida desde HTTP.
 * @returns {import('node:http').Server} Servidor todavía sin escuchar conexiones.
 * @throws {Error} Si la política o la preparación de almacenamiento falla.
 * Abre SQLite y programa respaldos; los tests deben inyectar una ruta temporal.
 */
function createServer({
  root = ROOT,
  dbPath = path.join(root, 'database', 'mibolsillo.sqlite'),
  host = '127.0.0.1',
  requireAuth = true,
  backupOptions = {},
  security = {},
  email = {},
} = {}) {
  const policy = securityPolicy(security, host, requireAuth);
  root = path.resolve(root);
  dbPath = path.resolve(dbPath);
  const store = openStore(dbPath);
  const publicCompression = createPublicCompression();
  let accounts;
  try {
    accounts = requireAuth
      ? openAccounts(store.db, dbPath, {
          secureCookies: policy.production,
          crossSiteCookies: policy.androidAccess,
          sessionSeconds: policy.sessionSeconds,
          idleMs: policy.idleMs,
          maxSessions: policy.maxSessions,
          emailOptions:
            (email.enabled ?? process.env.MIBOLSILLO_EMAIL_VERIFICATION === '1')
              ? {
                  secret: email.secret || process.env.MIBOLSILLO_EMAIL_CODE_SECRET,
                  send: email.send || createEmailDelivery(),
                  ...(email.now ? { now: email.now } : {}),
                }
              : null,
        })
      : null;
  } catch (error) {
    store.close();
    throw error;
  }
  const backups = createBackupService({
    db: store.db,
    dbPath,
    accounts,
    validateState: validateFinancialState,
    revisionOf,
    ...backupOptions,
  });
  const token = randomBytes(32).toString('hex');
  const baseConfig = {
    backend: 'sqlite',
    authRequired: requireAuth,
    ...(!requireAuth ? { token, database: path.basename(dbPath) } : {}),
  };
  const limiter = createRateLimiter(policy.rates);
  const audit = createSecurityAudit(path.join(path.dirname(dbPath), 'security-audit'));
  const allowedHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (host === '0.0.0.0' || host === '::') {
    for (const entries of Object.values(os.networkInterfaces())) {
      for (const entry of entries || []) {
        if (entry.family === 'IPv4') allowedHosts.add(entry.address);
      }
    }
  } else allowedHosts.add(host);

  const server = http.createServer(
    {
      requestTimeout: policy.requestTimeoutMs,
      headersTimeout: Math.min(HEADER_TIMEOUT_MS, policy.requestTimeoutMs),
      keepAliveTimeout: KEEP_ALIVE_MS,
      maxHeaderSize: MAX_HEADER_BYTES,
    },
    async (req, res) => {
      const requestId = randomUUID();
      let auditRoute = 'other';
      res.setHeader('X-Request-Id', requestId);
      res.once('finish', () => {
        const status = res.statusCode;
        const event =
          status >= 500
            ? 'internal-error'
            : status >= 400
              ? 'rejected'
              : auditRoute === 'access'
                ? 'authentication'
                : req.url === '/api/auth/logout'
                  ? 'logout'
                  : req.url === '/api/auth/password'
                    ? 'password-change'
                    : ['POST', 'PATCH'].includes(req.method)
                      ? 'write'
                      : null;
        if (event) audit.write({ event, requestId, status, route: auditRoute, method: req.method });
      });
      try {
        if (!req.url.startsWith('/') || req.url.startsWith('//')) {
          return send(res, 403, { error: 'Ruta no autorizada.' });
        }
        const address = server.address();
        const { url: requested, client } = requestIdentity(req, address, allowedHosts, policy);
        if (policy.production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
        const resource = requested.pathname;
        const androidRequest = allowAndroidRequest(req, res, resource, policy);
        if (androidRequest && req.method === 'OPTIONS') return;
        if (
          !androidRequest &&
          ((req.headers.origin && req.headers.origin !== requested.origin) ||
            (req.headers['sec-fetch-site'] &&
              !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])))
        ) {
          return send(res, 403, { error: 'Origen no autorizado' });
        }
        if (resource.startsWith('/api/')) limiter.publicApi(client);
        auditRoute =
          resource.startsWith('/api/auth/login') || resource.startsWith('/api/auth/register')
            ? 'access'
            : resource.startsWith('/api/backups')
              ? 'backups'
              : resource === '/api/storage'
                ? 'storage'
                : resource.startsWith('/api/auth/')
                  ? 'session'
                  : 'other';
        if (resource === '/api/app-info' && req.method === 'GET') {
          return send(res, 200, {
            app: 'MiBolsillo',
            backend: 'sqlite',
            identity: serverIdentity(root, dbPath),
            authRequired: requireAuth,
          });
        }
        const session = accounts?.session(req);
        if (resource === '/api/auth/options' && req.method === 'GET') {
          return send(res, 200, { emailVerification: Boolean(accounts?.emailVerification) });
        }
        if (['/api/auth/email-code', '/api/auth/reset-password'].includes(resource)) {
          if (!accounts) {
            return send(res, 503, { error: 'El acceso por códigos no está disponible.' });
          }
          if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido.' });
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
            return send(res, 415, { error: 'Use application/json' });
          }
          const body = await readJSON(req, AUTH_BODY_MAX_BYTES);
          allowedFields(
            body,
            resource.endsWith('/email-code')
              ? ['email', 'purpose']
              : ['email', 'code', 'newPassword'],
          );
          limiter.authentication(client, body.email);
          const result = resource.endsWith('/email-code')
            ? await accounts.requestEmailCode(body.email, body.purpose)
            : await accounts.resetPassword(body);
          return send(res, 200, result);
        }
        if (resource === '/api/auth/session' && req.method === 'GET') {
          if (!requireAuth) return send(res, 200, { legacyMode: true, user: null });
          return session
            ? send(res, 200, { user: session.user, csrfToken: session.csrfToken })
            : send(res, 401, { error: 'Inicia sesión para continuar.' });
        }
        if (['/api/auth/register', '/api/auth/login'].includes(resource)) {
          if (!accounts) {
            return send(res, 409, {
              error: 'Las cuentas no están disponibles en este modo de prueba.',
            });
          }
          if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
            return send(res, 415, { error: 'Use application/json' });
          }
          const body = await readJSON(req, AUTH_BODY_MAX_BYTES);
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return send(res, 400, { error: 'Datos de acceso inválidos.' });
          }
          allowedFields(
            body,
            resource.endsWith('/register')
              ? ['nombre', 'email', 'password', 'code']
              : ['email', 'password'],
          );
          limiter.authentication(client, body.email);
          const result = resource.endsWith('/register')
            ? await accounts.register(body, { replaceToken: session?.tokenHash })
            : await accounts.login(body, { replaceToken: session?.tokenHash });
          res.setHeader('Set-Cookie', result.cookie);
          return send(res, resource.endsWith('/register') ? 201 : 200, {
            user: result.user,
            csrfToken: result.csrfToken,
          });
        }
        if (requireAuth && resource.startsWith('/api/') && !session) {
          return send(res, 401, { error: 'Tu sesión no está activa. Inicia sesión de nuevo.' });
        }
        if (session && resource.startsWith('/api/')) {
          if (
            req.headers['x-mibolsillo-account'] &&
            req.headers['x-mibolsillo-account'] !== String(session.user.id)
          ) {
            return send(res, 401, { error: 'La cuenta activa cambió. Inicia sesión de nuevo.' });
          }
          limiter.authenticated(
            session.user.id,
            ['POST', 'PATCH'].includes(req.method),
            resource.startsWith('/api/backups'),
          );
        }
        if (resource === '/api/auth/password') {
          if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido.' });
          if (!accounts || !sameToken(req.headers['x-mibolsillo-token'], session.csrfToken)) {
            return send(res, 403, { error: 'Token de sesión no válido.' });
          }
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
            return send(res, 415, { error: 'Use application/json' });
          }
          limiter.authentication(client, session.user.email);
          const body = await readJSON(req, AUTH_BODY_MAX_BYTES);
          allowedFields(body, ['currentPassword', 'newPassword']);
          const result = await accounts.changePassword(session, body);
          res.setHeader('Set-Cookie', result.cookie);
          return send(res, 200, { user: result.user, csrfToken: result.csrfToken });
        }
        if (resource === '/api/auth/logout') {
          if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
          if (!accounts) return send(res, 409, { error: 'Este modo no tiene sesión.' });
          if (!sameToken(req.headers['x-mibolsillo-token'], session.csrfToken)) {
            return send(res, 403, { error: 'Token de sesión no válido.' });
          }
          res.setHeader('Set-Cookie', accounts.logout(session));
          return send(res, 200, { ok: true });
        }
        if (resource === '/api/auth/legacy-status' && req.method === 'GET') {
          return send(res, 200, accounts ? accounts.legacyStatus() : { available: false });
        }
        const config = session
          ? {
              ...baseConfig,
              token: session.csrfToken,
              database: path.basename(dbPath),
              user: session.user,
              authenticated: true,
              allowLegacyImport: false,
            }
          : baseConfig;
        const activeStore = session ? accounts.scoped(session.user.id) : store;
        const bootstrapConfig = () => {
          const raw = activeStore.get();
          return { ...config, initialRaw: raw, initialRevision: revisionOf(raw) };
        };
        if (resource === '/api/config' && req.method === 'GET') {
          return send(res, 200, bootstrapConfig());
        }
        if (resource === '/api/sqlite-bootstrap.js' && req.method === 'GET') {
          return send(
            res,
            200,
            `window.MiBolsilloSQLiteConfig = ${JSON.stringify(bootstrapConfig()).replace(/</g, '\\u003c')};`,
            'text/javascript; charset=utf-8',
          );
        }
        if (await backups.handle(req, res, { session, readJSON, send })) return;
        if (resource === '/api/storage') {
          return await handleStorage(req, res, {
            requested,
            session,
            activeStore,
            token: config.token,
            maxStateBytes: policy.maxStateBytes,
          });
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return send(res, 405, { error: 'Método no permitido' });
        }
        let relative;
        try {
          relative =
            resource === '/' ? 'index.html' : decodeURIComponent(resource).replace(/^\//, '');
        } catch {
          return send(res, 400, { error: 'Ruta inválida' });
        }
        if (requireAuth && !session && /^(desktop|mobile)\.html$/.test(relative)) {
          res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
          return res.end();
        }
        if (!publicResource(relative) && relative !== 'vendor/chart.umd.js') {
          return send(res, 404, { error: 'Archivo no encontrado' });
        }
        const file = path.resolve(
          root,
          relative === 'vendor/chart.umd.js' ? 'node_modules/chart.js/dist/chart.umd.js' : relative,
        );
        if (
          !file.startsWith(root + path.sep) ||
          !fs.existsSync(file) ||
          !fs.statSync(file).isFile() ||
          !fs.realpathSync(file).startsWith(fs.realpathSync(root) + path.sep)
        ) {
          return send(res, 404, { error: 'Archivo no encontrado' });
        }
        // Una ruta con apariencia pública no debe exponer datos privados mediante
        // symlinks o junctions: también se valida el destino canónico resuelto.
        const resolved = path
          .relative(fs.realpathSync(root), fs.realpathSync(file))
          .split(path.sep)
          .join('/');
        const vendor =
          relative === 'vendor/chart.umd.js' &&
          /^node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?chart\.js\/dist\/chart\.umd\.js$/.test(
            resolved,
          );
        if (!publicResource(resolved) && !vendor) {
          return send(res, 404, { error: 'Archivo no encontrado' });
        }
        let body = fs.readFileSync(file);
        if (relative.endsWith('.html')) {
          const bootstrap = JSON.stringify(
            session || !requireAuth ? bootstrapConfig() : config,
          ).replace(/</g, '\\u003c');
          body = body
            .toString('utf8')
            .replace(
              /<head>/i,
              `<head>\n<script>window.MiBolsilloSQLiteRequired=true;window.MiBolsilloSQLiteConfig=${bootstrap};</script>`,
            )
            .replace('https://cdn.jsdelivr.net/npm/chart.js', '/vendor/chart.umd.js');
        }
        if (['.js', '.css'].includes(path.extname(file))) {
          const encoded = publicCompression.encode(body, req.headers['accept-encoding']);
          res.setHeader('Vary', 'Accept-Encoding');
          if (encoded.gzip) res.setHeader('Content-Encoding', 'gzip');
          body = encoded.body;
        }
        send(res, 200, req.method === 'HEAD' ? '' : body, CONTENT_TYPES[path.extname(file)]);
      } catch (error) {
        if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
        if (!res.headersSent) {
          send(res, error.status || 500, {
            error: error.status ? error.message : 'No se pudo acceder a la base de datos',
          });
        } else res.end();
      }
    },
  );
  server.maxConnections = MAX_CONCURRENT_CONNECTIONS;
  server.maxRequestsPerSocket = MAX_REQUESTS_PER_SOCKET;
  server.on('close', () => {
    backups.close();
    publicCompression.clear();
    store.close();
  });
  server.sqlite = {
    store,
    dbPath,
    host,
    requireAuth,
    accounts,
    backups,
    security: { policy, audit, limiter },
  };
  return server;
}

if (require.main === module) {
  try {
    const host = process.env.MIBOLSILLO_HOST || '127.0.0.1';
    const port = Number(process.env.PORT || 5500);
    const dbPath =
      process.env.MIBOLSILLO_DB_PATH || path.join(ROOT, 'database', 'mibolsillo.sqlite');
    const server = createServer({
      host,
      dbPath,
      email: loadLocalEmail({ dbPath, host }),
    });
    server.listen(port, host, () => {
      const origin =
        server.sqlite.security.policy.publicOrigin || `http://${host}:${server.address().port}`;
      console.log(`MiBolsillo SQLite: ${origin}/desktop.html`);
      console.log(`Móvil: ${origin}/mobile.html`);
      console.log('Base SQLite configurada; consulta la ruta en la configuración local.');
    });
    server.on('error', () => {
      console.error('No se pudo iniciar el servicio local. Comprueba el puerto y los permisos.');
      process.exitCode = 1;
      server.sqlite.store.close();
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
  } catch {
    console.error(
      'No se pudo iniciar el servicio. Revisa la configuración y los permisos. Referencia:',
      randomUUID(),
    );
    process.exitCode = 1;
  }
}

module.exports = {
  createServer,
  openStore,
  validEnvelope,
  serverIdentity,
  revisionOf,
  validateFinancialState,
};
