'use strict';

var pkgInfo = require('./package.json');
var Service = require('webos-service');
var adapter = require('./adapters/streamingconnector');

var service = new Service(pkgInfo.name);
var MAX_LOGS = 100;
var logBuffer = [];

function extend(target) {
  var out = target || {};
  for (var i = 1; i < arguments.length; i++) {
    var src = arguments[i];
    if (!src) continue;
    var keys = Object.keys(src);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      out[k] = src[k];
    }
  }
  return out;
}

function addLog(level, msg) {
  var entry = {
    ts: new Date().toISOString(),
    level: level,
    message: String(msg)
  };
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.shift();
  }
  if (level === 'ERROR') {
    console.error('[' + entry.ts + '] ' + entry.message);
  } else {
    console.log('[' + entry.ts + '] ' + entry.message);
  }
}

function respondError(message, code, err) {
  var errMsg = err && err.message ? err.message : String(err || 'Errore sconosciuto');
  addLog('ERROR', code + ': ' + errMsg);
  message.respond({
    returnValue: false,
    errorCode: code,
    errorText: errMsg
  });
}

addLog('INFO', 'StreamApp service avviato (' + pkgInfo.version + ')');

service.register('health', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  addLog('INFO', 'health -> ' + baseUrl);
  adapter
    .health(baseUrl)
    .then(function (data) {
      addLog('INFO', 'health ok (' + data.latencyMs + 'ms, sliders=' + data.slidersCount + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'HEALTH_FAILED', err);
    });
});

service.register('getHome', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  addLog('INFO', 'getHome -> ' + baseUrl);
  adapter
    .getHome(baseUrl)
    .then(function (data) {
      addLog('INFO', 'getHome ok (sliders=' + data.sliders.length + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'HOME_FAILED', err);
    });
});

service.register('search', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var query = payload.query || '';
  addLog('INFO', 'search -> "' + query + '" su ' + baseUrl);
  adapter
    .search(baseUrl, query)
    .then(function (data) {
      addLog('INFO', 'search ok (risultati=' + data.titles.length + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'SEARCH_FAILED', err);
    });
});

service.register('getTitle', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var id = payload.id;
  var slug = payload.slug || '';
  var season = payload.season || null;
  if (!id) {
    return respondError(message, 'INVALID_PARAMS', new Error('Parametro id mancante'));
  }
  addLog('INFO', 'getTitle -> id=' + id + (season ? ' season=' + season : ''));
  adapter
    .getTitle(baseUrl, id, slug, season)
    .then(function (data) {
      addLog('INFO', 'getTitle ok (' + data.title.name + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'TITLE_FAILED', err);
    });
});

service.register('resolveStream', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var titleId = payload.titleId;
  var episodeId = payload.episodeId || null;
  if (!titleId) {
    return respondError(message, 'INVALID_PARAMS', new Error('Parametro titleId mancante'));
  }
  addLog('INFO', 'resolveStream -> titleId=' + titleId + (episodeId ? ' episodeId=' + episodeId : ''));
  adapter
    .resolveStream(baseUrl, titleId, episodeId)
    .then(function (data) {
      addLog('INFO', 'resolveStream ok (canPlayFHD=' + data.canPlayFHD + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'STREAM_FAILED', err);
    });
});

service.register('getSection', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var section = payload.section || 'movie';
  addLog('INFO', 'getSection -> ' + section + ' su ' + baseUrl);
  adapter
    .getSection(baseUrl, section)
    .then(function (data) {
      addLog('INFO', 'getSection ok (' + section + ', generi=' + data.genres.length + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'SECTION_FAILED', err);
    });
});

service.register('browseGenre', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var type = payload.type || 'movie';
  var genre = payload.genre || '';
  if (!genre) {
    return respondError(message, 'INVALID_PARAMS', new Error('Parametro genre mancante'));
  }
  addLog('INFO', 'browseGenre -> ' + type + ' / ' + genre);
  adapter
    .browseGenre(baseUrl, type, genre)
    .then(function (data) {
      addLog('INFO', 'browseGenre ok (risultati=' + data.titles.length + ')');
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'GENRE_FAILED', err);
    });
});

service.register('getPreview', function (message) {
  var payload = message.payload || {};
  var baseUrl = payload.baseUrl || adapter.DEFAULT_BASE_URL;
  var id = payload.id;
  if (!id) {
    return respondError(message, 'INVALID_PARAMS', new Error('Parametro id mancante'));
  }
  adapter
    .getPreview(baseUrl, id)
    .then(function (data) {
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'PREVIEW_FAILED', err);
    });
});

service.register('resolveDomain', function (message) {
  var payload = message.payload || {};
  var sourceUrl = payload.sourceUrl || adapter.DOMAIN_SOURCE_URL;
  addLog('INFO', 'resolveDomain -> ' + sourceUrl);
  adapter
    .resolveDomain(sourceUrl)
    .then(function (data) {
      addLog('INFO', 'resolveDomain ok -> ' + data.url);
      message.respond(extend({ returnValue: true }, data));
    })
    .catch(function (err) {
      respondError(message, 'DOMAIN_RESOLVE_FAILED', err);
    });
});

service.register('getLogs', function (message) {
  message.respond({
    returnValue: true,
    logs: logBuffer.slice()
  });
});
