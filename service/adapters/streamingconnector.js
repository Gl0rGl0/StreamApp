'use strict';

var fs = require('fs');
var path = require('path');
var http = require('http');
var https = require('https');
var urlModule = require('url');
var zlib = require('zlib');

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

function strEndsWith(str, suffix) {
  if (!suffix) return true;
  if (!str || str.length < suffix.length) return false;
  return str.slice(str.length - suffix.length) === suffix;
}

function loadEnvFiles() {
  var candidates = [
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '..', '..', '.env')
  ];
  for (var i = 0; i < candidates.length; i++) {
    var envPath = candidates[i];
    if (!fs.existsSync(envPath)) continue;
    try {
      var lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (var j = 0; j < lines.length; j++) {
        var line = lines[j].trim();
        if (!line || line.charAt(0) === '#') continue;
        var eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        var key = line.slice(0, eqIdx).trim();
        var val = line.slice(eqIdx + 1).trim();
        if (
          (val.charAt(0) === '"' && val.charAt(val.length - 1) === '"') ||
          (val.charAt(0) === "'" && val.charAt(val.length - 1) === "'")
        ) {
          val = val.slice(1, -1);
        }
        if (key && typeof process.env[key] === 'undefined') {
          process.env[key] = val;
        }
      }
      break;
    } catch (e) {}
  }
}

loadEnvFiles();

var DEFAULT_BASE_URL = (process.env.STREAM_BASE_URL || '').trim();
var DOMAIN_SOURCE_URL = (process.env.DOMAIN_SOURCE_URL || '').trim();
var USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
var REQUEST_TIMEOUT_MS = 15000;
var MAX_REDIRECTS = 5;

function normalizeBaseUrl(input) {
  var raw = (input || DEFAULT_BASE_URL || '').toString().trim();
  if (!raw) {
    throw new Error('Dominio non configurato. Imposta STREAM_BASE_URL in service/.env oppure nelle Impostazioni.');
  }
  if (!/^https?:\/\//i.test(raw)) {
    raw = 'https://' + raw;
  }
  raw = raw.replace(/^(https?:\/\/)+/i, function (m) {
    return /^http:\/\//i.test(m) ? 'http://' : 'https://';
  });
  return raw.replace(/\/+$/, '');
}

function decodeHtmlEntities(str) {
  if (!str) {
    return '';
  }
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    })
    .replace(/&#(\d+);/g, function (_, dec) {
      return String.fromCharCode(parseInt(dec, 10));
    });
}

function httpGet(targetUrl, extraHeaders, redirectCount, method) {
  var redirects = typeof redirectCount === 'number' ? redirectCount : 0;
  var httpMethod = method || 'GET';
  return new Promise(function (resolve, reject) {
    var settled = false;
    function doneResolve(val) {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    }
    function doneReject(err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }

    var parsed;
    try {
      parsed = urlModule.parse(targetUrl);
    } catch (e) {
      return doneReject(new Error('URL non valido: ' + targetUrl));
    }

    if (!parsed.protocol || !parsed.hostname) {
      return doneReject(new Error('URL incompleto: ' + targetUrl));
    }

    var lib = parsed.protocol === 'http:' ? http : https;
    var headers = extend(
      {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
        'Accept-Encoding': 'gzip, deflate'
      },
      httpMethod === 'POST' ? { 'Content-Length': 0 } : {},
      extraHeaders || {}
    );

    var options = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: parsed.path || '/',
      method: httpMethod,
      headers: headers
    };

    if (parsed.protocol === 'https:') {
      options.rejectUnauthorized = false;
    }

    var req = lib.request(options, function (res) {
      var status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers && res.headers.location) {
        if (typeof res.resume === 'function') res.resume();
        if (redirects >= MAX_REDIRECTS) {
          return doneReject(new Error('Troppi redirect HTTP (' + status + ')'));
        }
        var nextUrl = urlModule.resolve(targetUrl, res.headers.location);
        return httpGet(nextUrl, extraHeaders, redirects + 1, httpMethod).then(doneResolve, doneReject);
      }

      var chunks = [];
      res.on('data', function (chunk) {
        chunks.push(chunk);
      });

      res.on('end', function () {
        var rawBuf = Buffer.concat(chunks);
        var encoding = ((res.headers && res.headers['content-encoding']) || '').toLowerCase();

        function finishWithBuffer(err, decodedBuf) {
          if (err) {
            return doneReject(new Error('Errore decompressione risposta: ' + err.message));
          }
          var body = decodedBuf.toString('utf8');
          if (status < 200 || status >= 300) {
            return doneReject(new Error('HTTP ' + status + ' su ' + targetUrl));
          }
          doneResolve({
            status: status,
            url: targetUrl,
            headers: res.headers,
            body: body
          });
        }

        if (encoding.indexOf('gzip') !== -1) {
          zlib.gunzip(rawBuf, finishWithBuffer);
        } else if (encoding.indexOf('deflate') !== -1) {
          zlib.inflate(rawBuf, finishWithBuffer);
        } else {
          finishWithBuffer(null, rawBuf);
        }
      });
    });

    req.setTimeout(REQUEST_TIMEOUT_MS, function () {
      if (typeof req.abort === 'function') {
        req.abort();
      } else if (typeof req.destroy === 'function') {
        req.destroy();
      }
      doneReject(new Error('Timeout connessione verso ' + parsed.hostname));
    });

    req.on('error', function (err) {
      doneReject(err);
    });

    req.end();
  });
}

function extractDataPage(html) {
  if (!html) {
    throw new Error('Risposta HTML vuota dal sito');
  }
  if (/cf-turnstile|challenge-platform|<title>Just a moment/i.test(html)) {
    throw new Error('Il sito richiede una verifica Cloudflare anti-bot');
  }
  var match = html.match(/data-page="([^"]+)"/);
  if (!match) {
    throw new Error('Struttura pagina non riconosciuta (data-page assente)');
  }
  try {
    return JSON.parse(decodeHtmlEntities(match[1]));
  } catch (e) {
    throw new Error('Errore parsing JSON della pagina: ' + e.message);
  }
}

function pickImageUrl(cdnUrl, images, preferredTypes) {
  if (!cdnUrl || !Array.isArray(images) || images.length === 0) {
    return '';
  }
  var base = cdnUrl.replace(/\/+$/, '');
  for (var i = 0; i < preferredTypes.length; i++) {
    var targetType = preferredTypes[i];
    for (var j = 0; j < images.length; j++) {
      var img = images[j];
      if (img && img.type === targetType && img.filename) {
        return base + '/images/' + img.filename;
      }
    }
  }
  var first = images[0];
  if (first && first.filename) {
    return base + '/images/' + first.filename;
  }
  return '';
}

function pickExactImageUrl(cdnUrl, images, targetType) {
  if (!cdnUrl || !Array.isArray(images) || images.length === 0) {
    return '';
  }
  var base = cdnUrl.replace(/\/+$/, '');
  for (var i = 0; i < images.length; i++) {
    var img = images[i];
    if (img && img.type === targetType && img.filename) {
      return base + '/images/' + img.filename;
    }
  }
  return '';
}

function mapTitleSummary(cdnUrl, raw) {
  var dateStr = raw.release_date || raw.last_air_date || '';
  var yearMatch = String(dateStr).match(/^(\d{4})/);
  return {
    id: raw.id,
    slug: raw.slug || '',
    name: decodeHtmlEntities(raw.name || ''),
    type: raw.type || 'movie',
    score: raw.score || '',
    age: raw.age || null,
    year: yearMatch ? yearMatch[1] : '',
    seasonsCount: typeof raw.seasons_count === 'number' ? raw.seasons_count : 0,
    poster: pickImageUrl(cdnUrl, raw.images, ['poster', 'cover', 'background']),
    cover: pickImageUrl(cdnUrl, raw.images, ['cover', 'background', 'poster']),
    backdrop: pickImageUrl(cdnUrl, raw.images, ['background', 'cover', 'poster']),
    logo: pickExactImageUrl(cdnUrl, raw.images, 'logo')
  };
}

function mapSliders(cdnUrl, rawSliders) {
  var list = Array.isArray(rawSliders) ? rawSliders : [];
  return list
    .map(function (slider) {
      var rawTitles = Array.isArray(slider.titles) ? slider.titles : [];
      return {
        name: slider.name || '',
        label: decodeHtmlEntities(slider.label || slider.name || ''),
        titles: rawTitles.map(function (t) {
          return mapTitleSummary(cdnUrl, t);
        })
      };
    })
    .filter(function (s) {
      return s.titles.length > 0;
    });
}

function getHome(baseUrl) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  return httpGet(base + '/it').then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var cdnUrl = props.cdn_url || '';
    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      sliders: mapSliders(cdnUrl, props.sliders)
    };
  });
}

function getSection(baseUrl, section) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  var sec = section === 'tv' ? 'tv' : 'movie';
  var reqPath = sec === 'tv' ? '/it/tv-shows' : '/it/movies';
  return httpGet(base + reqPath).then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var cdnUrl = props.cdn_url || '';
    var rawGenres = Array.isArray(props.genres) ? props.genres : [];
    var genres = rawGenres
      .filter(function (g) {
        return g && !g.hidden && g.name;
      })
      .map(function (g) {
        return {
          id: g.id,
          name: decodeHtmlEntities(g.name || '')
        };
      });

    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      section: sec,
      sliders: mapSliders(cdnUrl, props.sliders),
      genres: genres
    };
  });
}

function browseGenre(baseUrl, type, genre) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  var mediaType = type === 'tv' ? 'tv' : 'movie';
  var g = (genre || '').toString().trim();
  if (!g) {
    return Promise.resolve({ baseUrl: base, cdnUrl: '', type: mediaType, genre: '', titles: [] });
  }
  var target =
    base +
    '/it/browse/genre?g=' +
    encodeURIComponent(g) +
    '&type=' +
    encodeURIComponent(mediaType);

  return httpGet(target).then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var cdnUrl = props.cdn_url || '';
    var rawTitles = Array.isArray(props.titles) ? props.titles : [];
    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      type: mediaType,
      genre: g,
      titles: rawTitles.map(function (t) {
        return mapTitleSummary(cdnUrl, t);
      })
    };
  });
}

function search(baseUrl, query) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  var q = (query || '').toString().trim();
  if (!q) {
    return Promise.resolve({ baseUrl: base, cdnUrl: '', titles: [] });
  }
  var target = base + '/it/search?q=' + encodeURIComponent(q);
  return httpGet(target).then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var cdnUrl = props.cdn_url || '';
    var rawTitles = Array.isArray(props.titles) ? props.titles : [];
    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      titles: rawTitles.map(function (t) {
        return mapTitleSummary(cdnUrl, t);
      })
    };
  });
}

function getTitle(baseUrl, id, slug, season) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  if (!id) {
    return Promise.reject(new Error('Parametro id mancante'));
  }
  var slugPart = slug ? '-' + slug : '';
  var seasonPart = season ? '/season-' + encodeURIComponent(String(season)) : '';
  var target = base + '/it/titles/' + encodeURIComponent(String(id)) + slugPart + seasonPart;

  return httpGet(target).then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var cdnUrl = props.cdn_url || '';
    var rawTitle = props.title || {};
    var rawSeasons = Array.isArray(rawTitle.seasons) ? rawTitle.seasons : [];

    var dateStr = rawTitle.release_date || rawTitle.last_air_date || '';
    var yearMatch = String(dateStr).match(/^(\d{4})/);

    var title = {
      id: rawTitle.id || id,
      slug: rawTitle.slug || slug || '',
      name: decodeHtmlEntities(rawTitle.name || ''),
      plot: decodeHtmlEntities(rawTitle.plot || ''),
      type: rawTitle.type || 'movie',
      score: rawTitle.score || '',
      year: yearMatch ? yearMatch[1] : '',
      poster: pickImageUrl(cdnUrl, rawTitle.images, ['poster', 'cover', 'background']),
      backdrop: pickImageUrl(cdnUrl, rawTitle.images, ['background', 'cover', 'poster']),
      seasons: rawSeasons.map(function (s) {
        return {
          id: s.id,
          number: s.number,
          episodesCount: typeof s.episodes_count === 'number' ? s.episodes_count : 0
        };
      })
    };

    var loadedSeason = null;
    if (props.loadedSeason) {
      var rawEps = Array.isArray(props.loadedSeason.episodes) ? props.loadedSeason.episodes : [];
      loadedSeason = {
        number: props.loadedSeason.number,
        episodes: rawEps.map(function (ep) {
          return {
            id: ep.id,
            number: ep.number,
            name: decodeHtmlEntities(ep.name || ('Episodio ' + ep.number)),
            plot: decodeHtmlEntities(ep.plot || ''),
            duration: ep.duration || 0,
            thumbnail: pickImageUrl(cdnUrl, ep.images, ['cover', 'poster', 'background'])
          };
        })
      };
    }

    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      title: title,
      loadedSeason: loadedSeason
    };
  });
}

function parseMasterPlaylist(html, embedUrl) {
  var mpMatch = html.match(/window\.masterPlaylist\s*=\s*\{([\s\S]*?)\};/);
  if (!mpMatch) {
    throw new Error('Blocco window.masterPlaylist non trovato nel player');
  }
  var block = mpMatch[1];
  var urlMatch = block.match(/url\s*:\s*['"]([^'"]+)['"]/);
  var tokenMatch = block.match(/['"]?token['"]?\s*:\s*['"]([^'"]+)['"]/);
  var expiresMatch = block.match(/['"]?expires['"]?\s*:\s*['"]([^'"]+)['"]/);
  var asnMatch = block.match(/['"]?asn['"]?\s*:\s*['"]([^'"]*)['"]/);
  var fhdMatch = html.match(/window\.canPlayFHD\s*=\s*(true|false)/);

  if (!urlMatch || !tokenMatch || !expiresMatch) {
    throw new Error('Parametri token/expires/url mancanti in window.masterPlaylist');
  }

  var basePlaylistUrl = decodeHtmlEntities(urlMatch[1]);
  var token = tokenMatch[1];
  var expires = expiresMatch[1];
  var asn = asnMatch ? asnMatch[1] : '';
  var canPlayFHD = fhdMatch ? fhdMatch[1] === 'true' : false;

  var sep = basePlaylistUrl.indexOf('?') !== -1 ? '&' : '?';
  var masterUrl =
    basePlaylistUrl +
    sep +
    'token=' +
    encodeURIComponent(token) +
    '&expires=' +
    encodeURIComponent(expires);

  if (asn) {
    masterUrl += '&asn=' + encodeURIComponent(asn);
  }
  if (canPlayFHD) {
    masterUrl += '&h=1';
  }

  var referer = '';
  try {
    var parsedEmbed = urlModule.parse(embedUrl || basePlaylistUrl);
    if (parsedEmbed.protocol && parsedEmbed.hostname) {
      referer = parsedEmbed.protocol + '//' + parsedEmbed.hostname + '/';
    }
  } catch (e) {}

  return {
    url: masterUrl,
    canPlayFHD: canPlayFHD,
    referer: referer
  };
}

function resolveStream(baseUrl, titleId, episodeId) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  if (!titleId) {
    return Promise.reject(new Error('Parametro titleId mancante'));
  }
  var iframeEndpoint = base + '/it/iframe/' + encodeURIComponent(String(titleId));
  if (episodeId) {
    iframeEndpoint += '?episode_id=' + encodeURIComponent(String(episodeId));
  }

  return httpGet(iframeEndpoint, { Referer: base + '/' }).then(function (iframeRes) {
    var srcMatch = iframeRes.body.match(/<iframe[^>]+src="([^"]+)"/i);
    if (!srcMatch) {
      throw new Error('Iframe video non trovato per questo titolo');
    }
    var embedUrl = decodeHtmlEntities(srcMatch[1]);
    return httpGet(embedUrl, { Referer: base + '/' }).then(function (embedRes) {
      return parseMasterPlaylist(embedRes.body, embedUrl);
    });
  });
}

function health(baseUrl) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  var startedAt = Date.now();
  return httpGet(base + '/it').then(function (res) {
    var dp = extractDataPage(res.body);
    var props = (dp && dp.props) || {};
    var sliders = Array.isArray(props.sliders) ? props.sliders : [];
    return {
      ok: true,
      baseUrl: base,
      latencyMs: Date.now() - startedAt,
      slidersCount: sliders.length
    };
  });
}

function resolveDomain(sourceUrl) {
  var target = (sourceUrl || DOMAIN_SOURCE_URL || '').toString().trim();
  if (!target) {
    return Promise.resolve({
      url: '',
      label: '',
      sourceUrl: '',
      candidates: []
    });
  }

  var blockedHosts = [
    'telegram.me',
    't.me',
    'wa.me',
    'whatsapp.com',
    'facebook.com',
    'twitter.com',
    'x.com'
  ];

  try {
    var parsedTarget = urlModule.parse(target);
    if (parsedTarget.hostname) {
      var targetHost = parsedTarget.hostname.toLowerCase().replace(/^www\./, '');
      blockedHosts.push(targetHost);
    }
  } catch (e) {}

  return httpGet(target).then(function (res) {
    var html = res.body || '';
    var linkRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    var candidates = [];
    var match;

    while ((match = linkRe.exec(html)) !== null) {
      var rawHref = decodeHtmlEntities(match[1]);
      var hostMatch = rawHref.match(/^https?:\/\/([^\/?#]+)/i);
      var host = hostMatch ? hostMatch[1].toLowerCase() : '';
      var blocked = false;
      for (var i = 0; i < blockedHosts.length; i++) {
        if (host === blockedHosts[i] || strEndsWith(host, '.' + blockedHosts[i])) {
          blocked = true;
          break;
        }
      }
      if (!blocked && host) {
        var label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        candidates.push({
          url: normalizeBaseUrl(rawHref),
          label: label
        });
      }
    }

    if (candidates.length === 0) {
      throw new Error('Nessun link di destinazione trovato su ' + target);
    }

    return {
      url: candidates[0].url,
      label: candidates[0].label,
      sourceUrl: target,
      candidates: candidates
    };
  });
}

function getPreview(baseUrl, id) {
  var base;
  try {
    base = normalizeBaseUrl(baseUrl);
  } catch (e) {
    return Promise.reject(e);
  }
  if (!id) {
    return Promise.reject(new Error('Parametro id mancante'));
  }
  var target = base + '/api/titles/preview/' + encodeURIComponent(String(id));
  return httpGet(
    target,
    { Accept: 'application/json' },
    0,
    'POST'
  ).then(function (res) {
    var data;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      throw new Error('Risposta preview non valida: ' + e.message);
    }
    var rawGenres = Array.isArray(data.genres) ? data.genres : [];
    var genres = rawGenres
      .filter(function (g) {
        return g && !g.hidden && g.name;
      })
      .map(function (g) {
        return decodeHtmlEntities(g.name);
      });
    var dateStr = data.release_date || data.last_air_date || '';
    var yearMatch = String(dateStr).match(/^(\d{4})/);
    return {
      id: data.id || id,
      genres: genres,
      runtime: typeof data.runtime === 'number' && data.runtime > 0 ? data.runtime : null,
      quality: data.quality || '',
      year: yearMatch ? yearMatch[1] : ''
    };
  });
}

module.exports = {
  DEFAULT_BASE_URL: DEFAULT_BASE_URL,
  DOMAIN_SOURCE_URL: DOMAIN_SOURCE_URL,
  normalizeBaseUrl: normalizeBaseUrl,
  resolveDomain: resolveDomain,
  getHome: getHome,
  getSection: getSection,
  browseGenre: browseGenre,
  search: search,
  getTitle: getTitle,
  getPreview: getPreview,
  resolveStream: resolveStream,
  health: health
};
