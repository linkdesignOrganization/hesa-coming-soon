'use strict';

/**
 * Servidor estático zero-dependencia para "hesa-coming-soon" en Azure App Service.
 * Solo usa módulos nativos de Node (http, fs, path, zlib, URL).
 *
 * - Sirve los archivos de ./site (montados read-only por WEBSITE_RUN_FROM_PACKAGE=1).
 * - Escucha en process.env.PORT (App Service lo inyecta) o 8080 en local.
 * - Fallback: rutas de navegación sin extensión -> index.html (200);
 *   un asset con extensión conocida que no exista -> 404.
 * - Hardening de headers en toda respuesta (HSTS conservador, sin CSP).
 * - gzip on-the-fly para tipos de texto; MIME explícitos; Cache-Control por tipo.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = process.env.PORT || 8080;
const SITE_ROOT = path.join(__dirname, 'site');
const INDEX = path.join(SITE_ROOT, 'index.html');

// MIME por extensión (charset utf-8 en los de texto).
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// Tipos que comprimimos on-the-fly.
const COMPRESSIBLE = new Set([
  'text/html; charset=utf-8',
  'text/css; charset=utf-8',
  'text/javascript; charset=utf-8',
  'application/json; charset=utf-8',
  'image/svg+xml',
  'text/plain; charset=utf-8',
]);

// Baseline de hardening. HSTS conservador (decisión #4 del plan): max-age corto,
// SIN includeSubDomains ni preload, para no atar subdominios/futuro mientras es
// un placeholder. Subir el max-age cuando llegue el sitio definitivo. Sin CSP.
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=86400',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// index.html cacheado en memoria (es el caso común de un coming soon de una página).
let indexCache = null;
try {
  indexCache = fs.readFileSync(INDEX);
} catch (e) {
  console.error('Aviso: no se pudo precargar index.html en memoria:', e.message);
}

function applyBaseHeaders(res) {
  for (const k in SECURITY_HEADERS) res.setHeader(k, SECURITY_HEADERS[k]);
}

function send(req, res, status, body, contentType, cacheControl) {
  applyBaseHeaders(res);
  res.setHeader('Content-Type', contentType);
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);

  const compressible = COMPRESSIBLE.has(contentType) && body.length > 0;
  if (compressible) res.setHeader('Vary', 'Accept-Encoding');

  const acceptsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  const isHead = req.method === 'HEAD';

  if (compressible && acceptsGzip) {
    zlib.gzip(body, (err, zipped) => {
      if (err) {
        res.statusCode = status;
        res.setHeader('Content-Length', body.length);
        res.end(isHead ? undefined : body);
        return;
      }
      res.statusCode = status;
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', zipped.length);
      res.end(isHead ? undefined : zipped);
    });
  } else {
    res.statusCode = status;
    res.setHeader('Content-Length', body.length);
    res.end(isHead ? undefined : body);
  }
}

function serveIndex(req, res, status) {
  const body = indexCache || Buffer.from('<!doctype html><meta charset="utf-8"><title>HESA</title>', 'utf8');
  send(req, res, status, body, MIME['.html'], 'no-cache');
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    applyBaseHeaders(res);
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    serveIndex(req, res, 200);
    return;
  }

  if (pathname === '/' || pathname === '') {
    serveIndex(req, res, 200);
    return;
  }

  // Resolución segura dentro de SITE_ROOT (anti path traversal).
  const safePath = path.normalize(path.join(SITE_ROOT, pathname));
  if (safePath !== SITE_ROOT && !safePath.startsWith(SITE_ROOT + path.sep)) {
    serveIndex(req, res, 200);
    return;
  }

  fs.stat(safePath, (err, stats) => {
    const ext = path.extname(pathname).toLowerCase();
    if (err || !stats.isFile()) {
      // No existe: asset con extensión conocida -> 404; ruta de navegación -> index (SPA-like).
      if (ext && MIME[ext]) {
        send(req, res, 404, Buffer.from('Not Found'), 'text/plain; charset=utf-8', 'no-cache');
      } else {
        serveIndex(req, res, 200);
      }
      return;
    }

    const contentType = MIME[ext] || 'application/octet-stream';
    // index.html nunca se cachea; el resto (sin fingerprint) con TTL corto.
    const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=3600';

    fs.readFile(safePath, (rErr, data) => {
      if (rErr) {
        send(req, res, 500, Buffer.from('Internal Server Error'), 'text/plain; charset=utf-8', 'no-cache');
        return;
      }
      send(req, res, 200, data, contentType, cacheControl);
    });
  });
});

server.listen(PORT, () => {
  console.log(`hesa-coming-soon escuchando en puerto ${PORT} (raíz: ${SITE_ROOT})`);
});
