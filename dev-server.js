'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const adapter = require('./service/adapters/streamingconnector');

const PORT = parseInt(process.env.PORT || '8080', 10);
const APP_DIR = path.join(__dirname, 'app');
const MAX_LOGS = 100;
const logBuffer = [];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

function addLog(level, msg) {
  const entry = {
    ts: new Date().toISOString(),
    level: level,
    message: String(msg)
  };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.shift();
  }
  console.log('[' + entry.ts + '] [' + level + '] ' + entry.message);
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    req.on('data', function (c) {
      chunks.push(c);
    });
    req.on('end', function () {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        return resolve({});
      }
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('JSON non valido'));
      }
    });
    req.on('error', reject);
  });
}

function handleLunaMethod(method, payload, res) {
  const baseUrl = (payload && payload.baseUrl) || adapter.DEFAULT_BASE_URL;

  if (method === 'getLogs') {
    return sendJson(res, 200, { returnValue: true, logs: logBuffer.slice() });
  }

  let promise;
  if (method === 'health') {
    addLog('INFO', 'health -> ' + baseUrl);
    promise = adapter.health(baseUrl);
  } else if (method === 'resolveDomain') {
    addLog('INFO', 'resolveDomain -> ' + (payload.sourceUrl || adapter.DOMAIN_SOURCE_URL));
    promise = adapter.resolveDomain(payload.sourceUrl || adapter.DOMAIN_SOURCE_URL);
  } else if (method === 'getHome') {
    addLog('INFO', 'getHome -> ' + baseUrl);
    promise = adapter.getHome(baseUrl);
  } else if (method === 'getSection') {
    addLog('INFO', 'getSection -> ' + (payload.section || 'movie'));
    promise = adapter.getSection(baseUrl, payload.section || 'movie');
  } else if (method === 'browseGenre') {
    addLog('INFO', 'browseGenre -> ' + (payload.type || 'movie') + ' / ' + (payload.genre || ''));
    promise = adapter.browseGenre(baseUrl, payload.type || 'movie', payload.genre || '');
  } else if (method === 'search') {
    addLog('INFO', 'search -> "' + (payload.query || '') + '"');
    promise = adapter.search(baseUrl, payload.query || '');
  } else if (method === 'getTitle') {
    addLog('INFO', 'getTitle -> id=' + payload.id + (payload.season ? ' season=' + payload.season : ''));
    promise = adapter.getTitle(baseUrl, payload.id, payload.slug || '', payload.season || null);
  } else if (method === 'getPreview') {
    promise = adapter.getPreview(baseUrl, payload.id);
  } else if (method === 'resolveStream') {
    addLog('INFO', 'resolveStream -> titleId=' + payload.titleId + (payload.episodeId ? ' ep=' + payload.episodeId : ''));
    promise = adapter.resolveStream(baseUrl, payload.titleId, payload.episodeId || null);
  } else {
    return sendJson(res, 404, {
      returnValue: false,
      errorCode: 'UNKNOWN_METHOD',
      errorText: 'Metodo sconosciuto: ' + method
    });
  }

  promise
    .then(function (data) {
      sendJson(res, 200, Object.assign({ returnValue: true }, data));
    })
    .catch(function (err) {
      const msg = err && err.message ? err.message : String(err);
      addLog('ERROR', method + ': ' + msg);
      sendJson(res, 200, {
        returnValue: false,
        errorCode: method.toUpperCase() + '_FAILED',
        errorText: msg
      });
    });
}

function serveStatic(reqPath, res) {
  let cleanPath = decodeURIComponent(reqPath.split('?')[0]);
  if (cleanPath === '/') {
    cleanPath = '/index.html';
  }
  const safePath = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(APP_DIR, safePath);

  if (fullPath.indexOf(APP_DIR) !== 0) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(fullPath, function (err, content) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found: ' + cleanPath);
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(content);
  });
}

addLog('INFO', 'StreamApp PC Dev Server avviato');

const server = http.createServer(function (req, res) {
  if (req.method === 'POST' && req.url.indexOf('/__luna/') === 0) {
    const method = req.url.slice('/__luna/'.length).split('?')[0];
    return readJsonBody(req)
      .then(function (payload) {
        handleLunaMethod(method, payload, res);
      })
      .catch(function (err) {
        sendJson(res, 400, { returnValue: false, errorText: err.message });
      });
  }

  serveStatic(req.url || '/', res);
});

server.listen(PORT, '127.0.0.1', function () {
  console.log('StreamApp Dev Server attivo su http://localhost:' + PORT);
});
