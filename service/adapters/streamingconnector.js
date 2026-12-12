'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const urlModule = require('url');
const zlib = require('zlib');

function loadEnvFiles() {
  const candidates = [
    path.join(__dirname, '..', '.env'),
    path.join(__dirname, '..', '..', '.env')
  ];
  for (let i = 0; i < candidates.length; i++) {
    const envPath = candidates[i];
    if (!fs.existsSync(envPath)) continue;
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (let j = 0; j < lines.length; j++) {
        const line = lines[j].trim();
        if (!line || line.charAt(0) === '#') continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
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

const DEFAULT_BASE_URL = (process.env.STREAM_BASE_URL || '').trim();
const DOMAIN_SOURCE_URL = (process.env.DOMAIN_SOURCE_URL || '').trim();
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;

function normalizeBaseUrl(input) {
  let raw = (input || DEFAULT_BASE_URL || '').toString().trim();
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
  const redirects = typeof redirectCount === 'number' ? redirectCount : 0;
  const httpMethod = method || 'GET';
  return new Promise(function (resolve, reject) {
    let parsed;
    try {
      parsed = urlModule.parse(targetUrl);
    } catch (e) {
      return reject(new Error('URL non valido: ' + targetUrl));
    }

    if (!parsed.protocol || !parsed.hostname) {
      return reject(new Error('URL incompleto: ' + targetUrl));
    }

    const lib = parsed.protocol === 'http:' ? http : https;
    const headers = Object.assign(
      {
        'User-Agent': USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
        'Accept-Encoding': 'gzip, deflate'
      },
      httpMethod === 'POST' ? { 'Content-Length': 0 } : {},
      extraHeaders || {}
    );

    const options = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: parsed.path || '/',
      method: httpMethod,
      headers: headers
    };

    const req = lib.request(options, function (res) {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) {
          return reject(new Error('Troppi redirect HTTP (' + status + ')'));
        }
        const nextUrl = urlModule.resolve(targetUrl, res.headers.location);
        return httpGet(nextUrl, extraHeaders, redirects + 1, httpMethod).then(resolve, reject);
      }

      const chunks = [];
      res.on('data', function (chunk) {
        chunks.push(chunk);
      });

      res.on('end', function () {
        const rawBuf = Buffer.concat(chunks);
        const encoding = ((res.headers && res.headers['content-encoding']) || '').toLowerCase();

        function finishWithBuffer(err, decodedBuf) {
          if (err) {
            return reject(new Error('Errore decompressione risposta: ' + err.message));
          }
          const body = decodedBuf.toString('utf8');
          if (status < 200 || status >= 300) {
            return reject(new Error('HTTP ' + status + ' su ' + targetUrl));
          }
          resolve({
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
      req.destroy(new Error('Timeout connessione verso ' + parsed.hostname));
    });

    req.on('error', function (err) {
      reject(err);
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
  const match = html.match(/data-page="([^"]+)"/);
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
  const base = cdnUrl.replace(/\/+$/, '');
  for (let i = 0; i < preferredTypes.length; i++) {
    const targetType = preferredTypes[i];
    for (let j = 0; j < images.length; j++) {
      const img = images[j];
      if (img && img.type === targetType && img.filename) {
        return base + '/images/' + img.filename;
      }
    }
  }
  const first = images[0];
  if (first && first.filename) {
    return base + '/images/' + first.filename;
  }
  return '';
}

function pickExactImageUrl(cdnUrl, images, targetType) {
  if (!cdnUrl || !Array.isArray(images) || images.length === 0) {
    return '';
  }
  const base = cdnUrl.replace(/\/+$/, '');
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    if (img && img.type === targetType && img.filename) {
      return base + '/images/' + img.filename;
    }
  }
  return '';
}

function mapTitleSummary(cdnUrl, raw) {
  const dateStr = raw.release_date || raw.last_air_date || '';
  const yearMatch = String(dateStr).match(/^(\d{4})/);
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
  const list = Array.isArray(rawSliders) ? rawSliders : [];
  return list
    .map(function (slider) {
      const rawTitles = Array.isArray(slider.titles) ? slider.titles : [];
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
  const base = normalizeBaseUrl(baseUrl);
  return httpGet(base + '/it').then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const cdnUrl = props.cdn_url || '';
    return {
      baseUrl: base,
      cdnUrl: cdnUrl,
      sliders: mapSliders(cdnUrl, props.sliders)
    };
  });
}

function getSection(baseUrl, section) {
  const base = normalizeBaseUrl(baseUrl);
  const sec = section === 'tv' ? 'tv' : 'movie';
  const reqPath = sec === 'tv' ? '/it/tv-shows' : '/it/movies';
  return httpGet(base + reqPath).then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const cdnUrl = props.cdn_url || '';
    const rawGenres = Array.isArray(props.genres) ? props.genres : [];
    const genres = rawGenres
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
  const base = normalizeBaseUrl(baseUrl);
  const mediaType = type === 'tv' ? 'tv' : 'movie';
  const g = (genre || '').toString().trim();
  if (!g) {
    return Promise.resolve({ baseUrl: base, cdnUrl: '', type: mediaType, genre: '', titles: [] });
  }
  const target =
    base +
    '/it/browse/genre?g=' +
    encodeURIComponent(g) +
    '&type=' +
    encodeURIComponent(mediaType);

  return httpGet(target).then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const cdnUrl = props.cdn_url || '';
    const rawTitles = Array.isArray(props.titles) ? props.titles : [];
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
  const base = normalizeBaseUrl(baseUrl);
  const q = (query || '').toString().trim();
  if (!q) {
    return Promise.resolve({ baseUrl: base, cdnUrl: '', titles: [] });
  }
  const target = base + '/it/search?q=' + encodeURIComponent(q);
  return httpGet(target).then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const cdnUrl = props.cdn_url || '';
    const rawTitles = Array.isArray(props.titles) ? props.titles : [];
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
  const base = normalizeBaseUrl(baseUrl);
  if (!id) {
    return Promise.reject(new Error('Parametro id mancante'));
  }
  const slugPart = slug ? '-' + slug : '';
  const seasonPart = season ? '/season-' + encodeURIComponent(String(season)) : '';
  const target = base + '/it/titles/' + encodeURIComponent(String(id)) + slugPart + seasonPart;

  return httpGet(target).then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const cdnUrl = props.cdn_url || '';
    const rawTitle = props.title || {};
    const rawSeasons = Array.isArray(rawTitle.seasons) ? rawTitle.seasons : [];

    const dateStr = rawTitle.release_date || rawTitle.last_air_date || '';
    const yearMatch = String(dateStr).match(/^(\d{4})/);

    const title = {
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

    let loadedSeason = null;
    if (props.loadedSeason) {
      const rawEps = Array.isArray(props.loadedSeason.episodes) ? props.loadedSeason.episodes : [];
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
  const mpMatch = html.match(/window\.masterPlaylist\s*=\s*\{([\s\S]*?)\};/);
  if (!mpMatch) {
    throw new Error('Blocco window.masterPlaylist non trovato nel player');
  }
  const block = mpMatch[1];
  const urlMatch = block.match(/url\s*:\s*['"]([^'"]+)['"]/);
  const tokenMatch = block.match(/['"]?token['"]?\s*:\s*['"]([^'"]+)['"]/);
  const expiresMatch = block.match(/['"]?expires['"]?\s*:\s*['"]([^'"]+)['"]/);
  const asnMatch = block.match(/['"]?asn['"]?\s*:\s*['"]([^'"]*)['"]/);
  const fhdMatch = html.match(/window\.canPlayFHD\s*=\s*(true|false)/);

  if (!urlMatch || !tokenMatch || !expiresMatch) {
    throw new Error('Parametri token/expires/url mancanti in window.masterPlaylist');
  }

  const basePlaylistUrl = decodeHtmlEntities(urlMatch[1]);
  const token = tokenMatch[1];
  const expires = expiresMatch[1];
  const asn = asnMatch ? asnMatch[1] : '';
  const canPlayFHD = fhdMatch ? fhdMatch[1] === 'true' : false;

  const sep = basePlaylistUrl.indexOf('?') !== -1 ? '&' : '?';
  let masterUrl =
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

  let referer = '';
  try {
    const parsedEmbed = urlModule.parse(embedUrl || basePlaylistUrl);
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
  const base = normalizeBaseUrl(baseUrl);
  if (!titleId) {
    return Promise.reject(new Error('Parametro titleId mancante'));
  }
  let iframeEndpoint = base + '/it/iframe/' + encodeURIComponent(String(titleId));
  if (episodeId) {
    iframeEndpoint += '?episode_id=' + encodeURIComponent(String(episodeId));
  }

  return httpGet(iframeEndpoint, { Referer: base + '/' }).then(function (iframeRes) {
    const srcMatch = iframeRes.body.match(/<iframe[^>]+src="([^"]+)"/i);
    if (!srcMatch) {
      throw new Error('Iframe video non trovato per questo titolo');
    }
    const embedUrl = decodeHtmlEntities(srcMatch[1]);
    return httpGet(embedUrl, { Referer: base + '/' }).then(function (embedRes) {
      return parseMasterPlaylist(embedRes.body, embedUrl);
    });
  });
}

function health(baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  const startedAt = Date.now();
  return httpGet(base + '/it').then(function (res) {
    const dp = extractDataPage(res.body);
    const props = (dp && dp.props) || {};
    const sliders = Array.isArray(props.sliders) ? props.sliders : [];
    return {
      ok: true,
      baseUrl: base,
      latencyMs: Date.now() - startedAt,
      slidersCount: sliders.length
    };
  });
}

function resolveDomain(sourceUrl) {
  const target = (sourceUrl || DOMAIN_SOURCE_URL || '').toString().trim();
  if (!target) {
    return Promise.resolve({
      url: '',
      label: '',
      sourceUrl: '',
      candidates: []
    });
  }

  const blockedHosts = [
    'telegram.me',
    't.me',
    'wa.me',
    'whatsapp.com',
    'facebook.com',
    'twitter.com',
    'x.com'
  ];

  try {
    const parsedTarget = urlModule.parse(target);
    if (parsedTarget.hostname) {
      const targetHost = parsedTarget.hostname.toLowerCase().replace(/^www\./, '');
      blockedHosts.push(targetHost);
    }
  } catch (e) {}

  return httpGet(target).then(function (res) {
    const html = res.body || '';
    const linkRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const candidates = [];
    let match;

    while ((match = linkRe.exec(html)) !== null) {
      const rawHref = decodeHtmlEntities(match[1]);
      const hostMatch = rawHref.match(/^https?:\/\/([^\/?#]+)/i);
      const host = hostMatch ? hostMatch[1].toLowerCase() : '';
      let blocked = false;
      for (let i = 0; i < blockedHosts.length; i++) {
        if (host === blockedHosts[i] || host.endsWith('.' + blockedHosts[i])) {
          blocked = true;
          break;
        }
      }
      if (!blocked && host) {
        const label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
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
  const base = normalizeBaseUrl(baseUrl);
  if (!id) {
    return Promise.reject(new Error('Parametro id mancante'));
  }
  const target = base + '/api/titles/preview/' + encodeURIComponent(String(id));
  return httpGet(
    target,
    { Accept: 'application/json' },
    0,
    'POST'
  ).then(function (res) {
    let data;
    try {
      data = JSON.parse(res.body);
    } catch (e) {
      throw new Error('Risposta preview non valida: ' + e.message);
    }
    const rawGenres = Array.isArray(data.genres) ? data.genres : [];
    const genres = rawGenres
      .filter(function (g) {
        return g && !g.hidden && g.name;
      })
      .map(function (g) {
        return decodeHtmlEntities(g.name);
      });
    const dateStr = data.release_date || data.last_air_date || '';
    const yearMatch = String(dateStr).match(/^(\d{4})/);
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
