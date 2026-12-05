// CORS limitado al origen empaquetado. La autorización y el CSRF siguen siendo obligatorios.
'use strict';
function allowAndroidRequest(req, res, resource, policy) {
  if (
    !policy.androidAccess ||
    req.headers.origin !== 'https://localhost' ||
    !resource.startsWith('/api/')
  ) {
    return false;
  }
  res.setHeader('Access-Control-Allow-Origin', 'https://localhost');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    const method = req.headers['access-control-request-method'];
    const headers = String(req.headers['access-control-request-headers'] || '')
      .toLowerCase()
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    if (
      !['GET', 'POST', 'PATCH'].includes(method) ||
      headers.some(
        (v) => !['content-type', 'x-mibolsillo-token', 'x-mibolsillo-account'].includes(v),
      )
    ) {
      res.writeHead(403, { 'Cache-Control': 'no-store' });
    } else {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PATCH',
        'Access-Control-Allow-Headers': 'Content-Type, X-MiBolsillo-Token, X-MiBolsillo-Account',
        'Cache-Control': 'no-store',
      });
    }
    res.end();
  }
  return true;
}
module.exports = { allowAndroidRequest };
