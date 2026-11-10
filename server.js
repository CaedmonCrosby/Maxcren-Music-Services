const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname);

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function sendResponse(res, statusCode, headers, body = '') {
  res.writeHead(statusCode, headers);
  res.end(body);
}

const X_PIXEL_TAG = '<script data-cfasync="false" src="/js/x-pixel.js"></script>';

function injectXPixel(html, filePath) {
  if (String(filePath).includes(`${path.sep}emails${path.sep}`)) return html;
  if (html.includes('/js/x-pixel.js')) return html;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${X_PIXEL_TAG}\n</head>`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${X_PIXEL_TAG}\n</body>`);
  }
  return html;
}

function send404(res) {
  const notFoundPath = path.join(ROOT_DIR, '404.html');

  fs.readFile(notFoundPath, (error, data) => {
    if (error) {
      sendResponse(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'File not found');
      return;
    }

    sendResponse(res, 404, {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    }, injectXPixel(data.toString('utf8'), notFoundPath));
  });
}

function getCleanRedirectPath(requestUrl = '/') {
  let parsedUrl;

  try {
    parsedUrl = new URL(requestUrl, 'http://localhost');
  } catch {
    return null;
  }

  const pathname = decodeURIComponent(parsedUrl.pathname);

  if (pathname === '/index' || pathname === '/index.html') {
    return `/${parsedUrl.search}`;
  }

  if (pathname !== '/' && pathname.toLowerCase().endsWith('.html')) {
    return `${pathname.slice(0, -5)}${parsedUrl.search}`;
  }

  return null;
}

function resolveFilePath(requestUrl = '/') {
  let pathname;

  try {
    pathname = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  } catch {
    return null;
  }

  let relativePath = pathname.replace(/^\/+/, '');

  if (!relativePath) {
    relativePath = 'index.html';
  } else if (relativePath.endsWith('/')) {
    relativePath = path.join(relativePath, 'index.html');
  } else if (!path.extname(relativePath)) {
    relativePath = `${relativePath}.html`;
  }

  const resolvedPath = path.resolve(ROOT_DIR, relativePath);
  const relativeToRoot = path.relative(ROOT_DIR, resolvedPath);

  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    return null;
  }

  return resolvedPath;
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';

  if (method !== 'GET' && method !== 'HEAD') {
    sendResponse(res, 405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method not allowed');
    return;
  }

  const redirectPath = getCleanRedirectPath(req.url);
  if (redirectPath) {
    sendResponse(res, 301, {
      Location: redirectPath,
      'Cache-Control': 'no-cache',
    });
    return;
  }

  const filePath = resolveFilePath(req.url);

  if (!filePath) {
    sendResponse(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      send404(res);
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const isHtml = contentType.startsWith('text/html');

    if (!isHtml) {
      res.writeHead(200, {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });
      if (method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    fs.readFile(filePath, (readError, data) => {
      if (readError) {
        send404(res);
        return;
      }
      sendResponse(res, 200, {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      }, method === 'HEAD' ? '' : injectXPixel(data.toString('utf8'), filePath));
    });
  });
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
