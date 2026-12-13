'use strict';

(function () {
  var SERVICE_URI = 'luna://com.streamapp.webos.service';
  var DEFAULT_DOMAIN = '';
  var STORAGE_KEY_DOMAIN = 'streamapp_base_url';
  var STORAGE_KEY_REMINDER = 'streamapp_devmode_next_reminder';
  var REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
  var NAV_DEBOUNCE_MS = 120;
  var PLAYER_TIMEOUT_MS = 15000;
  var OSD_AUTO_HIDE_MS = 4500;

  var state = {
    view: 'home',
    previousView: 'home',
    baseUrl: loadBaseUrl(),
    homeSliders: [],
    catalogCache: { tv: null, movies: null },
    previewCache: {},
    previewTimerId: null,
    genreMenuOpen: false,
    searchResults: [],
    currentDetail: null,
    currentSeason: null,
    hls: null,
    playerTimeoutId: null,
    stallTimerId: null,
    osdTimerId: null,
    osdVisible: false,
    trackMenuOpen: null,
    isScrubbing: false,
    lastFocusedByView: {},
    lastNavTime: 0,
    retryAction: null,
    toastTimerId: null,
    audioTrackIndex: -1,
    subtitleTrackIndex: -1
  };

  var els = {
    topbar: document.getElementById('topbar'),
    domainPill: document.getElementById('domain-pill'),
    navHome: document.getElementById('nav-home'),
    navTv: document.getElementById('nav-tv'),
    navMovies: document.getElementById('nav-movies'),
    navSearch: document.getElementById('nav-search'),
    navSettings: document.getElementById('nav-settings'),
    viewHome: document.getElementById('view-home'),
    viewCatalog: document.getElementById('view-catalog'),
    viewSearch: document.getElementById('view-search'),
    viewDetail: document.getElementById('view-detail'),
    viewSettings: document.getElementById('view-settings'),
    viewPlayer: document.getElementById('view-player'),
    homeHero: document.getElementById('home-hero'),
    homeSliders: document.getElementById('home-sliders'),
    catalogTitle: document.getElementById('catalog-title'),
    catalogGenreToggle: document.getElementById('catalog-genre-toggle'),
    catalogGenreLabel: document.getElementById('catalog-genre-label'),
    catalogGenreClear: document.getElementById('catalog-genre-clear'),
    catalogGenreMenu: document.getElementById('catalog-genre-menu'),
    catalogHero: document.getElementById('catalog-hero'),
    catalogStatus: document.getElementById('catalog-status'),
    catalogSliders: document.getElementById('catalog-sliders'),
    catalogGrid: document.getElementById('catalog-grid'),
    searchInput: document.getElementById('search-input'),
    searchSubmit: document.getElementById('search-submit'),
    searchStatus: document.getElementById('search-status'),
    searchGrid: document.getElementById('search-grid'),
    detailBackdrop: document.getElementById('detail-backdrop'),
    detailBack: document.getElementById('detail-back'),
    detailPoster: document.getElementById('detail-poster'),
    detailPosterFallback: document.getElementById('detail-poster-fallback'),
    detailTitle: document.getElementById('detail-title'),
    detailBadges: document.getElementById('detail-badges'),
    detailPlot: document.getElementById('detail-plot'),
    detailMovieActions: document.getElementById('detail-movie-actions'),
    detailPlayMovie: document.getElementById('detail-play-movie'),
    detailSeriesSection: document.getElementById('detail-series-section'),
    detailSeasons: document.getElementById('detail-seasons'),
    detailEpisodes: document.getElementById('detail-episodes'),
    settingsDomain: document.getElementById('settings-domain'),
    settingsSave: document.getElementById('settings-save'),
    settingsTest: document.getElementById('settings-test'),
    settingsAutoDomain: document.getElementById('settings-auto-domain'),
    settingsStatus: document.getElementById('settings-status'),
    settingsReminderInfo: document.getElementById('settings-reminder-info'),
    settingsTestReminder: document.getElementById('settings-test-reminder'),
    settingsRefreshLogs: document.getElementById('settings-refresh-logs'),
    settingsLogs: document.getElementById('settings-logs'),
    videoEl: document.getElementById('video-el'),
    playerLoading: document.getElementById('player-loading'),
    playerOsd: document.getElementById('player-osd'),
    osdBack: document.getElementById('osd-back'),
    osdTitle: document.getElementById('osd-title'),
    osdSubtitle: document.getElementById('osd-subtitle'),
    osdTimeCurrent: document.getElementById('osd-time-current'),
    osdTimeDuration: document.getElementById('osd-time-duration'),
    osdProgressTrack: document.getElementById('osd-progress-track'),
    osdProgressFill: document.getElementById('osd-progress-fill'),
    osdProgressThumb: document.getElementById('osd-progress-thumb'),
    osdScrubTooltip: document.getElementById('osd-scrub-tooltip'),
    osdRw: document.getElementById('osd-rw'),
    osdPlay: document.getElementById('osd-play'),
    osdPlayIcon: document.getElementById('osd-play-icon'),
    osdFf: document.getElementById('osd-ff'),
    osdAudio: document.getElementById('osd-audio'),
    osdSubs: document.getElementById('osd-subs'),
    osdTrackMenu: document.getElementById('osd-track-menu'),
    loadingOverlay: document.getElementById('loading-overlay'),
    errorOverlay: document.getElementById('error-overlay'),
    errorTitle: document.getElementById('error-title'),
    errorMessage: document.getElementById('error-message'),
    errorRetry: document.getElementById('error-retry'),
    errorSettings: document.getElementById('error-settings'),
    errorClose: document.getElementById('error-close'),
    devmodeOverlay: document.getElementById('devmode-overlay'),
    devmodeDone: document.getElementById('devmode-done'),
    devmodeLater: document.getElementById('devmode-later'),
    toast: document.getElementById('toast')
  };

  function loadBaseUrl() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY_DOMAIN);
      return normalizeUrl(saved || DEFAULT_DOMAIN);
    } catch (e) {
      return DEFAULT_DOMAIN;
    }
  }

  function normalizeUrl(input) {
    var raw = (input || DEFAULT_DOMAIN || '').toString().trim();
    if (!raw) {
      return '';
    }
    if (!/^https?:\/\//i.test(raw)) {
      raw = 'https://' + raw;
    }
    raw = raw.replace(/^(https?:\/\/)+/i, function (m) {
      return /^http:\/\//i.test(m) ? 'http://' : 'https://';
    });
    return raw.replace(/\/+$/, '');
  }

  function updateDomainDisplay() {
    var host = state.baseUrl ? state.baseUrl.replace(/^https?:\/\//i, '') : 'Non configurato';
    els.domainPill.textContent = host;
    els.settingsDomain.value = state.baseUrl;
  }

  function showToast(msg) {
    if (state.toastTimerId) {
      clearTimeout(state.toastTimerId);
    }
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    state.toastTimerId = setTimeout(function () {
      els.toast.classList.add('hidden');
    }, 2800);
  }

  function showLoading() {
    els.loadingOverlay.classList.remove('hidden');
  }

  function hideLoading() {
    els.loadingOverlay.classList.add('hidden');
  }

  function translateError(errMsg) {
    var txt = String(errMsg || '');
    if (/Timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|socket hang up/i.test(txt)) {
      return 'Sito non raggiungibile (' + state.baseUrl + '). Verifica il Wi-Fi o aggiorna il dominio nelle Impostazioni.';
    }
    if (/Cloudflare|anti-bot/i.test(txt)) {
      return 'Il sito ha attivato una verifica anti-bot non supportata dalla TV. Prova ad aggiornare il dominio nelle Impostazioni.';
    }
    if (/HTTP 403|HTTP 404|HTTP 5\d\d/i.test(txt)) {
      return 'Il sito ha risposto con un errore (' + txt + '). Il dominio potrebbe essere cambiato.';
    }
    if (/non riconosciuta|Iframe video non trovato|masterPlaylist/i.test(txt)) {
      return 'Impossibile estrarre il video da questa pagina (' + txt + ').';
    }
    return txt || 'Si è verificato un errore imprevisto.';
  }

  function showError(title, message, retryFn) {
    hideLoading();
    state.retryAction = typeof retryFn === 'function' ? retryFn : null;
    els.errorTitle.textContent = title || 'Errore';
    els.errorMessage.textContent = translateError(message);
    if (state.retryAction) {
      els.errorRetry.classList.remove('hidden');
    } else {
      els.errorRetry.classList.add('hidden');
    }
    els.errorOverlay.classList.remove('hidden');
    focusElement(state.retryAction ? els.errorRetry : els.errorSettings);
  }

  function hideError() {
    els.errorOverlay.classList.add('hidden');
  }

  function isWebOSTV() {
    return typeof window.PalmServiceBridge !== 'undefined';
  }

  function callService(method, params) {
    if (isWebOSTV() && window.webOS && window.webOS.service && window.webOS.service.request) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        var timer = setTimeout(function () {
          if (!settled) {
            settled = true;
            reject(new Error('Timeout risposta del servizio TV'));
          }
        }, 22000);

        window.webOS.service.request(SERVICE_URI, {
          method: method,
          parameters: params || {},
          onSuccess: function (res) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (res && res.returnValue === false) {
              return reject(new Error(res.errorText || 'Errore dal servizio TV'));
            }
            resolve(res);
          },
          onFailure: function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            var msg = (err && (err.errorText || err.message)) || 'Errore chiamata servizio TV';
            reject(new Error(msg));
          }
        });
      });
    }

    // Fallback locale per anteprima su browser PC (dev-server.js)
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', '/__luna/' + encodeURIComponent(method), true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 22000;
      xhr.onload = function () {
        var res;
        try {
          res = JSON.parse(xhr.responseText);
        } catch (e) {
          return reject(new Error('Risposta non valida dal server locale'));
        }
        if (xhr.status >= 400 || (res && res.returnValue === false)) {
          return reject(new Error((res && res.errorText) || 'Errore dal servizio locale'));
        }
        resolve(res);
      };
      xhr.onerror = function () {
        reject(new Error('Impossibile contattare il server di anteprima PC'));
      };
      xhr.ontimeout = function () {
        reject(new Error('Timeout risposta del server locale'));
      };
      xhr.send(JSON.stringify(params || {}));
    });
  }

  function setActiveNav(navName) {
    var tabs = [els.navHome, els.navTv, els.navMovies, els.navSearch, els.navSettings];
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].getAttribute('data-nav') === navName) {
        tabs[i].classList.add('active');
      } else {
        tabs[i].classList.remove('active');
      }
    }
  }

  function activateSearchInput() {
    els.searchInput.readOnly = false;
    focusElement(els.searchInput);
    try {
      var len = (els.searchInput.value || '').length;
      els.searchInput.setSelectionRange(len, len);
    } catch (e) {}
  }

  function deactivateSearchInput() {
    els.searchInput.readOnly = true;
  }

  function resetSearchView() {
    deactivateSearchInput();
    els.searchInput.value = '';
    els.searchStatus.textContent = '';
    els.searchGrid.innerHTML = '';
    state.searchResults = [];
    delete state.lastFocusedByView.search;
  }

  function switchView(nextView, targetFocusEl) {
    if (state.view === 'search' && nextView !== 'search' && nextView !== 'detail') {
      resetSearchView();
    } else if (state.view && document.activeElement && state.view !== 'player') {
      state.lastFocusedByView[state.view] = document.activeElement;
    }

    if (nextView === 'detail' && state.view !== 'detail' && state.view !== 'player') {
      state.previousView = state.view;
    }

    state.view = nextView;
    toggleGenreMenu(false);
    if (nextView !== 'search') {
      deactivateSearchInput();
    }

    els.viewHome.classList.remove('active');
    els.viewCatalog.classList.remove('active');
    els.viewSearch.classList.remove('active');
    els.viewDetail.classList.remove('active');
    els.viewSettings.classList.remove('active');

    if (nextView === 'player') {
      els.viewPlayer.classList.remove('hidden');
      els.topbar.classList.add('hidden');
      showOsd();
      focusElement(targetFocusEl || els.osdPlay);
      return;
    }

    els.viewPlayer.classList.add('hidden');
    els.topbar.classList.remove('hidden');

    if (nextView === 'home') {
      els.viewHome.classList.add('active');
      setActiveNav('home');
    } else if (nextView === 'tv' || nextView === 'movies') {
      els.viewCatalog.classList.add('active');
      setActiveNav(nextView);
    } else if (nextView === 'search') {
      els.viewSearch.classList.add('active');
      setActiveNav('search');
    } else if (nextView === 'detail') {
      els.viewDetail.classList.add('active');
      var prev = state.previousView;
      if (prev === 'tv' || prev === 'movies' || prev === 'search') {
        setActiveNav(prev);
      } else {
        setActiveNav('home');
      }
    } else if (nextView === 'settings') {
      els.viewSettings.classList.add('active');
      setActiveNav('settings');
    }

    if (targetFocusEl) {
      focusElement(targetFocusEl);
    } else {
      if (nextView === 'search') {
        deactivateSearchInput();
      }
      var remembered = state.lastFocusedByView[nextView];
      if (remembered && document.body.contains(remembered) && isElementVisible(remembered)) {
        focusElement(remembered);
      } else {
        focusDefaultForView(nextView);
      }
    }
  }

  function focusDefaultForView(viewName) {
    if (viewName === 'home') {
      var heroPlay = els.homeHero.querySelector('.btn-hero-play');
      var firstCard = els.homeSliders.querySelector('.title-card');
      focusElement(heroPlay || firstCard || els.navHome);
    } else if (viewName === 'tv' || viewName === 'movies') {
      var catHeroPlay = !els.catalogHero.classList.contains('hidden')
        ? els.catalogHero.querySelector('.btn-hero-play')
        : null;
      var firstCatalogCard = els.viewCatalog.querySelector('.title-card');
      focusElement(catHeroPlay || firstCatalogCard || els.catalogGenreToggle);
    } else if (viewName === 'search') {
      focusElement(els.searchInput);
    } else if (viewName === 'detail') {
      if (!els.detailMovieActions.classList.contains('hidden')) {
        focusElement(els.detailPlayMovie);
      } else {
        var firstEp = els.detailEpisodes.querySelector('.episode-card');
        focusElement(firstEp || els.detailBack);
      }
    } else if (viewName === 'settings') {
      focusElement(els.settingsDomain);
    }
  }

  function createTitleCard(item, options) {
    var opts = options || {};
    var btn = document.createElement('button');
    btn.className = 'title-card focusable';
    btn.setAttribute('type', 'button');

    var artBox = document.createElement('div');
    artBox.className = 'card-art-box';

    var fallback = document.createElement('div');
    fallback.className = 'poster-fallback';
    fallback.textContent = item.name;
    artBox.appendChild(fallback);

    var artSrc = item.cover || item.backdrop || item.poster;
    if (artSrc) {
      var img = document.createElement('img');
      img.className = 'card-art';
      img.alt = item.name;
      img.loading = 'lazy';
      img.src = artSrc;
      img.onload = function () {
        fallback.classList.add('hidden');
      };
      img.onerror = function () {
        img.classList.add('hidden');
        fallback.classList.remove('hidden');
      };
      artBox.appendChild(img);
    }

    if (opts.isTop10) {
      var ribbon = document.createElement('div');
      ribbon.className = 'card-top10-ribbon';
      ribbon.innerHTML = 'TOP<br>10';
      artBox.appendChild(ribbon);
    }

    // Attached bottom metadata tray shown when card is focused/hovered
    var tray = document.createElement('div');
    tray.className = 'card-expand-tray';

    var metaRow = document.createElement('div');
    metaRow.className = 'expand-meta';

    if (item.score) {
      var scoreEl = document.createElement('span');
      scoreEl.className = 'expand-score';
      scoreEl.textContent = '★ ' + item.score;
      metaRow.appendChild(scoreEl);
    }

    var typeEl = document.createElement('span');
    typeEl.textContent = item.type === 'tv' ? 'Serie' : 'Film';
    metaRow.appendChild(typeEl);

    if (item.age) {
      var ageChip = document.createElement('span');
      ageChip.className = 'expand-chip';
      ageChip.textContent = item.age + '+';
      metaRow.appendChild(ageChip);
    }

    if (item.type === 'tv' && item.seasonsCount > 0) {
      var seasonsEl = document.createElement('span');
      seasonsEl.textContent =
        item.seasonsCount + (item.seasonsCount === 1 ? ' stagione' : ' stagioni');
      metaRow.appendChild(seasonsEl);
    } else if (item.year) {
      var yearEl = document.createElement('span');
      yearEl.textContent = item.year;
      metaRow.appendChild(yearEl);
    }

    var runtimeEl = document.createElement('span');
    runtimeEl.className = 'expand-runtime hidden';
    metaRow.appendChild(runtimeEl);

    var hdChip = document.createElement('span');
    hdChip.className = 'expand-chip';
    hdChip.textContent = 'HD';
    metaRow.appendChild(hdChip);

    var genresEl = document.createElement('div');
    genresEl.className = 'expand-genres hidden';

    tray.appendChild(metaRow);
    tray.appendChild(genresEl);

    btn.appendChild(artBox);
    btn.appendChild(tray);
    btn._titleItem = item;

    if (state.previewCache[item.id]) {
      applyPreviewToCard(btn, state.previewCache[item.id]);
    }

    btn.addEventListener('click', function () {
      openTitleDetail(item.id, item.slug);
    });

    return btn;
  }

  function applyPreviewToCard(cardEl, previewData) {
    if (!cardEl || !previewData) return;
    var item = cardEl._titleItem;
    var runtimeEl = cardEl.querySelector('.expand-runtime');
    if (runtimeEl && item && item.type === 'movie' && previewData.runtime) {
      runtimeEl.textContent = previewData.runtime + ' min';
      runtimeEl.classList.remove('hidden');
    }
    var genresEl = cardEl.querySelector('.expand-genres');
    if (genresEl && Array.isArray(previewData.genres) && previewData.genres.length > 0) {
      genresEl.innerHTML = '';
      var slice = previewData.genres.slice(0, 3);
      for (var i = 0; i < slice.length; i++) {
        if (i > 0) {
          var sep = document.createElement('span');
          sep.className = 'expand-sep';
          sep.textContent = '•';
          genresEl.appendChild(sep);
        }
        genresEl.appendChild(document.createTextNode(slice[i]));
      }
      genresEl.classList.remove('hidden');
    }
  }

  function scheduleCardPreview(cardEl) {
    if (state.previewTimerId) {
      clearTimeout(state.previewTimerId);
      state.previewTimerId = null;
    }
    if (!cardEl || !cardEl._titleItem || !cardEl._titleItem.id) return;
    var id = cardEl._titleItem.id;
    if (state.previewCache[id]) {
      applyPreviewToCard(cardEl, state.previewCache[id]);
      return;
    }
    state.previewTimerId = setTimeout(function () {
      callService('getPreview', { baseUrl: state.baseUrl, id: id })
        .then(function (data) {
          state.previewCache[id] = data;
          applyPreviewToCard(cardEl, data);
        })
        .catch(function () {});
    }, 1000);
  }

  function renderHero(container, item) {
    container.innerHTML = '';
    if (!item) {
      container.classList.add('hidden');
      return;
    }

    var bgUrl = item.backdrop || item.cover || item.poster;
    var bg = document.createElement('div');
    bg.className = 'hero-bg';
    if (bgUrl) {
      bg.style.backgroundImage = 'url("' + bgUrl + '")';
    }
    container.appendChild(bg);

    var vignette = document.createElement('div');
    vignette.className = 'hero-vignette';
    container.appendChild(vignette);

    var content = document.createElement('div');
    content.className = 'hero-content';

    var kicker = document.createElement('div');
    kicker.className = 'hero-kicker';
    kicker.textContent = item.type === 'tv' ? 'Serie in evidenza' : 'Film in evidenza';
    content.appendChild(kicker);

    var titleFallback = document.createElement('h1');
    titleFallback.className = 'hero-title-text';
    titleFallback.textContent = item.name;

    if (item.logo) {
      var logoImg = document.createElement('img');
      logoImg.className = 'hero-logo';
      logoImg.alt = item.name;
      logoImg.src = item.logo;
      titleFallback.classList.add('hidden');
      logoImg.onerror = function () {
        logoImg.classList.add('hidden');
        titleFallback.classList.remove('hidden');
      };
      content.appendChild(logoImg);
    }
    content.appendChild(titleFallback);

    var meta = document.createElement('div');
    meta.className = 'hero-meta';
    if (item.score) {
      var sc = document.createElement('span');
      sc.className = 'hero-score';
      sc.textContent = '★ ' + item.score;
      meta.appendChild(sc);
    }
    if (item.year) {
      var yr = document.createElement('span');
      yr.textContent = item.year;
      meta.appendChild(yr);
    }
    if (item.type === 'tv' && item.seasonsCount > 0) {
      var sn = document.createElement('span');
      sn.textContent = item.seasonsCount + (item.seasonsCount === 1 ? ' Stagione' : ' Stagioni');
      meta.appendChild(sn);
    }
    if (item.age) {
      var ag = document.createElement('span');
      ag.className = 'hero-chip';
      ag.textContent = item.age + '+';
      meta.appendChild(ag);
    }
    var hd = document.createElement('span');
    hd.className = 'hero-chip';
    hd.textContent = 'HD';
    meta.appendChild(hd);
    content.appendChild(meta);

    var actions = document.createElement('div');
    actions.className = 'hero-actions';

    var playBtn = document.createElement('button');
    playBtn.className = 'btn-hero-play focusable';
    playBtn.setAttribute('type', 'button');
    playBtn.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>' +
      '<span>' +
      (item.type === 'movie' ? 'Riproduci' : 'Guarda episodi') +
      '</span>';
    playBtn.addEventListener('click', function () {
      if (item.type === 'movie') {
        startPlayback(item.id, null, item.name, 'Film');
      } else {
        openTitleDetail(item.id, item.slug);
      }
    });
    actions.appendChild(playBtn);

    var infoBtn = document.createElement('button');
    infoBtn.className = 'btn-hero-info focusable';
    infoBtn.setAttribute('type', 'button');
    infoBtn.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>' +
      '<span>Altre info</span>';
    infoBtn.addEventListener('click', function () {
      openTitleDetail(item.id, item.slug);
    });
    actions.appendChild(infoBtn);

    content.appendChild(actions);
    container.appendChild(content);
    container.classList.remove('hidden');
  }

  function renderSlidersInto(container, sliders, emptyText) {
    container.innerHTML = '';
    if (!sliders || sliders.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'section-subtitle';
      empty.textContent = emptyText || 'Nessun contenuto trovato.';
      container.appendChild(empty);
      return;
    }

    for (var i = 0; i < sliders.length; i++) {
      var s = sliders[i];
      var section = document.createElement('div');
      section.className = 'slider-section';

      var h2 = document.createElement('h2');
      h2.className = 'slider-title';
      h2.textContent = s.label || s.name;
      section.appendChild(h2);

      var row = document.createElement('div');
      row.className = 'slider-row';
      var isTop10 = s.name === 'top10';
      for (var j = 0; j < s.titles.length; j++) {
        row.appendChild(createTitleCard(s.titles[j], { isTop10: isTop10 }));
      }
      section.appendChild(row);
      container.appendChild(section);
    }
  }

  function renderHomeSkeleton() {
    els.homeHero.innerHTML =
      '<div class="skeleton-hero-stack">' +
      '<div class="skeleton-line skeleton-line-lg skeleton-pulse"></div>' +
      '<div class="skeleton-line skeleton-line-md skeleton-pulse"></div>' +
      '</div>';
    els.homeHero.classList.add('hero-skeleton');
    els.homeHero.classList.remove('hidden');

    els.homeSliders.innerHTML = '';
    for (var r = 0; r < 2; r++) {
      var section = document.createElement('div');
      section.className = 'slider-section';
      var titleSkel = document.createElement('div');
      titleSkel.className = 'skeleton-line-title skeleton-pulse';
      section.appendChild(titleSkel);

      var row = document.createElement('div');
      row.className = 'slider-row';
      for (var c = 0; c < 5; c++) {
        var card = document.createElement('div');
        card.className = 'skeleton-card skeleton-pulse';
        row.appendChild(card);
      }
      section.appendChild(row);
      els.homeSliders.appendChild(section);
    }
  }

  function renderHome(sliders) {
    els.homeHero.classList.remove('hero-skeleton');
    var featured =
      sliders && sliders[0] && sliders[0].titles && sliders[0].titles[0]
        ? sliders[0].titles[0]
        : null;
    renderHero(els.homeHero, featured);
    renderSlidersInto(els.homeSliders, sliders, 'Nessun contenuto trovato nella home.');
  }

  function loadHome(deferRenderPromise) {
    showLoading();
    return callService('getHome', { baseUrl: state.baseUrl })
      .then(function (res) {
        if (!state.baseUrl && res.baseUrl) {
          state.baseUrl = res.baseUrl;
          updateDomainDisplay();
        }
        state.homeSliders = res.sliders || [];
        return Promise.resolve(deferRenderPromise).then(function () {
          hideLoading();
          renderHome(state.homeSliders);
          if (state.view === 'home') {
            focusDefaultForView('home');
          }
        });
      })
      .catch(function (err) {
        return Promise.resolve(deferRenderPromise).then(function () {
          showError('Impossibile caricare la Home', err.message, loadHome);
        });
      });
  }

  function toggleGenreMenu(forceState) {
    var next = typeof forceState === 'boolean' ? forceState : !state.genreMenuOpen;
    state.genreMenuOpen = next;
    if (next) {
      els.catalogGenreMenu.classList.remove('hidden');
      var activeBtn =
        els.catalogGenreMenu.querySelector('.genre-item.active') ||
        els.catalogGenreMenu.querySelector('.genre-item');
      if (activeBtn) {
        focusElement(activeBtn);
      }
    } else {
      els.catalogGenreMenu.classList.add('hidden');
    }
  }

  function renderGenreMenu(viewKey) {
    var cache = state.catalogCache[viewKey];
    els.catalogGenreMenu.innerHTML = '';
    if (!cache) return;

    var allBtn = document.createElement('button');
    allBtn.className = 'genre-item focusable' + (!cache.activeGenre ? ' active' : '');
    allBtn.setAttribute('type', 'button');
    allBtn.textContent = 'Tutti (Suggeriti)';
    allBtn.addEventListener('click', function () {
      selectGenre(viewKey, null);
    });
    els.catalogGenreMenu.appendChild(allBtn);

    var genres = cache.genres || [];
    for (var i = 0; i < genres.length; i++) {
      (function (g) {
        var btn = document.createElement('button');
        btn.className =
          'genre-item focusable' + (cache.activeGenre === g.name ? ' active' : '');
        btn.setAttribute('type', 'button');
        btn.textContent = g.name;
        btn.addEventListener('click', function () {
          selectGenre(viewKey, g.name);
        });
        els.catalogGenreMenu.appendChild(btn);
      })(genres[i]);
    }
  }

  function renderCatalog(viewKey) {
    var cache = state.catalogCache[viewKey];
    if (!cache) return;

    els.catalogTitle.textContent = viewKey === 'tv' ? 'Serie TV' : 'Film';
    renderGenreMenu(viewKey);

    if (cache.activeGenre) {
      renderHero(els.catalogHero, null);
      els.catalogGenreLabel.textContent = 'Genere: ' + cache.activeGenre;
      els.catalogGenreClear.classList.remove('hidden');
      els.catalogSliders.classList.add('hidden');
      els.catalogGrid.classList.remove('hidden');
      els.catalogStatus.classList.remove('hidden');

      var titles = cache.genreTitles || [];
      els.catalogGrid.innerHTML = '';
      if (titles.length === 0) {
        els.catalogStatus.textContent =
          'Nessun titolo trovato per "' + cache.activeGenre + '".';
      } else {
        els.catalogStatus.textContent =
          titles.length + ' titoli in "' + cache.activeGenre + '"';
        for (var i = 0; i < titles.length; i++) {
          els.catalogGrid.appendChild(createTitleCard(titles[i]));
        }
      }
    } else {
      var featuredCatalog =
        cache.sliders && cache.sliders[0] && cache.sliders[0].titles && cache.sliders[0].titles[0]
          ? cache.sliders[0].titles[0]
          : null;
      renderHero(els.catalogHero, featuredCatalog);
      els.catalogGenreLabel.textContent = 'Generi';
      els.catalogGenreClear.classList.add('hidden');
      els.catalogStatus.classList.add('hidden');
      els.catalogGrid.classList.add('hidden');
      els.catalogSliders.classList.remove('hidden');
      renderSlidersInto(
        els.catalogSliders,
        cache.sliders,
        'Nessun contenuto trovato in questa sezione.'
      );
    }
  }

  function selectGenre(viewKey, genreName) {
    var cache = state.catalogCache[viewKey];
    toggleGenreMenu(false);
    if (!cache) return;

    if (!genreName) {
      cache.activeGenre = null;
      cache.genreTitles = [];
      renderCatalog(viewKey);
      focusDefaultForView(viewKey);
      return;
    }

    var apiType = viewKey === 'tv' ? 'tv' : 'movie';
    showLoading('Caricamento "' + genreName + '"...');
    callService('browseGenre', {
      baseUrl: state.baseUrl,
      type: apiType,
      genre: genreName
    })
      .then(function (res) {
        hideLoading();
        cache.activeGenre = genreName;
        cache.genreTitles = res.titles || [];
        renderCatalog(viewKey);
        var firstCard = els.catalogGrid.querySelector('.title-card');
        focusElement(firstCard || els.catalogGenreToggle);
      })
      .catch(function (err) {
        showError('Impossibile caricare il genere', err.message, function () {
          selectGenre(viewKey, genreName);
        });
      });
  }

  function openCatalog(viewKey) {
    var cached = state.catalogCache[viewKey];
    if (cached) {
      renderCatalog(viewKey);
      switchView(viewKey);
      return;
    }

    var apiSection = viewKey === 'tv' ? 'tv' : 'movie';
    var label = viewKey === 'tv' ? 'Serie TV' : 'Film';
    showLoading('Caricamento ' + label + '...');
    callService('getSection', { baseUrl: state.baseUrl, section: apiSection })
      .then(function (res) {
        hideLoading();
        state.catalogCache[viewKey] = {
          sliders: res.sliders || [],
          genres: res.genres || [],
          activeGenre: null,
          genreTitles: []
        };
        renderCatalog(viewKey);
        switchView(viewKey);
        focusDefaultForView(viewKey);
      })
      .catch(function (err) {
        showError('Impossibile caricare ' + label, err.message, function () {
          openCatalog(viewKey);
        });
      });
  }

  function performSearch() {
    deactivateSearchInput();
    try {
      els.searchInput.blur();
    } catch (e) {}
    var q = (els.searchInput.value || '').trim();
    if (!q) {
      showToast('Inserisci un titolo da cercare');
      focusElement(els.searchInput);
      return;
    }
    showLoading();
    callService('search', { baseUrl: state.baseUrl, query: q })
      .then(function (res) {
        hideLoading();
        var titles = res.titles || [];
        state.searchResults = titles;
        els.searchGrid.innerHTML = '';
        if (titles.length === 0) {
          els.searchStatus.textContent = 'Nessun risultato trovato per "' + q + '".';
          focusElement(els.searchInput);
          return;
        }
        els.searchStatus.textContent = titles.length + ' risultati per "' + q + '"';
        for (var i = 0; i < titles.length; i++) {
          els.searchGrid.appendChild(createTitleCard(titles[i]));
        }
        var first = els.searchGrid.querySelector('.title-card');
        if (first) {
          focusElement(first);
        }
      })
      .catch(function (err) {
        showError('Errore durante la ricerca', err.message, performSearch);
      });
  }

  function openTitleDetail(id, slug, seasonNumber) {
    showLoading('Caricamento scheda...');
    callService('getTitle', {
      baseUrl: state.baseUrl,
      id: id,
      slug: slug || '',
      season: seasonNumber || null
    })
      .then(function (res) {
        hideLoading();
        state.currentDetail = res;
        state.currentSeason = res.loadedSeason ? res.loadedSeason.number : null;
        renderDetail(res);
        switchView('detail');
      })
      .catch(function (err) {
        showError('Impossibile aprire il titolo', err.message, function () {
          openTitleDetail(id, slug, seasonNumber);
        });
      });
  }

  function renderDetail(data) {
    var t = data.title;
    if (t.backdrop) {
      els.detailBackdrop.style.backgroundImage = 'url("' + t.backdrop + '")';
    } else {
      els.detailBackdrop.style.backgroundImage = 'none';
    }

    els.detailPosterFallback.textContent = t.name;
    if (t.poster) {
      els.detailPoster.classList.remove('hidden');
      els.detailPosterFallback.classList.add('hidden');
      els.detailPoster.src = t.poster;
      els.detailPoster.onerror = function () {
        els.detailPoster.classList.add('hidden');
        els.detailPosterFallback.classList.remove('hidden');
      };
    } else {
      els.detailPoster.classList.add('hidden');
      els.detailPosterFallback.classList.remove('hidden');
    }

    els.detailTitle.textContent = t.name;
    els.detailPlot.textContent = t.plot || 'Nessuna trama disponibile.';

    els.detailBadges.innerHTML = '';
    var badgeItems = [t.type === 'tv' ? 'Serie TV' : 'Film'];
    if (t.year) badgeItems.push(t.year);
    if (t.score) badgeItems.push('★ ' + t.score);
    if (t.type === 'tv' && t.seasons && t.seasons.length > 0) {
      badgeItems.push(t.seasons.length + (t.seasons.length === 1 ? ' Stagione' : ' Stagioni'));
    }
    for (var i = 0; i < badgeItems.length; i++) {
      var b = document.createElement('span');
      b.className = 'detail-badge';
      b.textContent = badgeItems[i];
      els.detailBadges.appendChild(b);
    }

    if (t.type === 'tv' && t.seasons && t.seasons.length > 0) {
      els.detailMovieActions.classList.add('hidden');
      els.detailSeriesSection.classList.remove('hidden');
      renderSeasonsAndEpisodes(t, data.loadedSeason);
    } else {
      els.detailSeriesSection.classList.add('hidden');
      els.detailMovieActions.classList.remove('hidden');
      els.detailPlayMovie.onclick = function () {
        startPlayback(t.id, null, t.name, 'Film');
      };
    }
  }

  function renderSeasonsAndEpisodes(titleObj, loadedSeason) {
    els.detailSeasons.innerHTML = '';
    var activeNum = loadedSeason ? loadedSeason.number : titleObj.seasons[0].number;

    for (var i = 0; i < titleObj.seasons.length; i++) {
      (function (season) {
        var btn = document.createElement('button');
        btn.className = 'season-btn focusable' + (season.number === activeNum ? ' active' : '');
        btn.textContent = 'Stagione ' + season.number;
        btn.addEventListener('click', function () {
          if (season.number !== state.currentSeason) {
            openTitleDetail(titleObj.id, titleObj.slug, season.number);
          }
        });
        els.detailSeasons.appendChild(btn);
      })(titleObj.seasons[i]);
    }

    els.detailEpisodes.innerHTML = '';
    var eps = loadedSeason && loadedSeason.episodes ? loadedSeason.episodes : [];
    for (var j = 0; j < eps.length; j++) {
      (function (ep) {
        var card = document.createElement('button');
        card.className = 'episode-card focusable';

        var thumbBox = document.createElement('div');
        thumbBox.className = 'episode-thumb-box';
        var fallback = document.createElement('div');
        fallback.className = 'poster-fallback';
        fallback.textContent = 'E' + ep.number;
        thumbBox.appendChild(fallback);

        if (ep.thumbnail) {
          var img = document.createElement('img');
          img.className = 'episode-thumb';
          img.loading = 'lazy';
          img.src = ep.thumbnail;
          img.onload = function () {
            fallback.classList.add('hidden');
          };
          img.onerror = function () {
            img.classList.add('hidden');
            fallback.classList.remove('hidden');
          };
          thumbBox.appendChild(img);
        }

        var info = document.createElement('div');
        info.className = 'episode-info';

        var nameEl = document.createElement('div');
        nameEl.className = 'episode-name';
        nameEl.textContent = ep.number + '. ' + ep.name;
        info.appendChild(nameEl);

        if (ep.duration) {
          var durEl = document.createElement('div');
          durEl.className = 'episode-duration';
          durEl.textContent = ep.duration + ' min';
          info.appendChild(durEl);
        }

        if (ep.plot) {
          var plotEl = document.createElement('div');
          plotEl.className = 'episode-plot';
          plotEl.textContent = ep.plot;
          info.appendChild(plotEl);
        }

        card.appendChild(thumbBox);
        card.appendChild(info);

        card.addEventListener('click', function () {
          var epLabel = 'Stagione ' + activeNum + ' · Episodio ' + ep.number + ' - ' + ep.name;
          startPlayback(titleObj.id, ep.id, titleObj.name, epLabel);
        });

        els.detailEpisodes.appendChild(card);
      })(eps[j]);
    }
  }

  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '00:00';
    var total = Math.floor(sec);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    var mm = (m < 10 ? '0' : '') + m;
    var ss = (s < 10 ? '0' : '') + s;
    if (h > 0) {
      return h + ':' + mm + ':' + ss;
    }
    return mm + ':' + ss;
  }

  function updatePlayButtonIcon() {
    if (!els.osdPlayIcon) return;
    if (els.videoEl.paused) {
      els.osdPlayIcon.innerHTML = '<polygon points="6 3 20 12 6 21 6 3"></polygon>';
    } else {
      els.osdPlayIcon.innerHTML =
        '<rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect>';
    }
  }

  function updateOsdProgress() {
    var cur = els.videoEl.currentTime || 0;
    var dur = els.videoEl.duration || 0;
    els.osdTimeCurrent.textContent = formatTime(cur);
    els.osdTimeDuration.textContent = formatTime(dur);
    var pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    els.osdProgressFill.style.width = pct + '%';
    if (els.osdProgressThumb) {
      els.osdProgressThumb.style.left = pct + '%';
    }
    updatePlayButtonIcon();
  }

  function getTrackRatioFromClientX(clientX) {
    var rect = els.osdProgressTrack.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }

  function seekToRatio(ratio) {
    var dur = els.videoEl.duration;
    if (!isFinite(dur) || dur <= 0) return;
    els.videoEl.currentTime = Math.min(dur, Math.max(0, ratio * dur));
    updateOsdProgress();
    showOsd();
  }

  function showOsd() {
    state.osdVisible = true;
    els.playerOsd.classList.remove('osd-hidden');
    if (state.osdTimerId) {
      clearTimeout(state.osdTimerId);
    }
    state.osdTimerId = setTimeout(function () {
      if (state.view === 'player' && !els.videoEl.paused && !state.trackMenuOpen) {
        state.osdVisible = false;
        els.playerOsd.classList.add('osd-hidden');
      }
    }, OSD_AUTO_HIDE_MS);
  }

  function closeTrackMenu(restoreFocusEl) {
    var prevKind = state.trackMenuOpen;
    state.trackMenuOpen = null;
    els.osdTrackMenu.classList.add('hidden');
    els.osdTrackMenu.innerHTML = '';
    if (restoreFocusEl) {
      focusElement(restoreFocusEl);
    } else if (prevKind === 'audio') {
      focusElement(els.osdAudio);
    } else if (prevKind === 'subs') {
      focusElement(els.osdSubs);
    }
  }

  function openTrackMenu(kind) {
    if (state.trackMenuOpen === kind) {
      closeTrackMenu();
      return;
    }

    if (!state.hls) {
      showToast(kind === 'audio' ? 'Solo audio predefinito' : 'Nessun sottotitolo disponibile');
      return;
    }

    var options = [];
    var title = '';
    if (kind === 'audio') {
      var aTracks = state.hls.audioTracks || [];
      if (aTracks.length === 0) {
        showToast('Solo audio predefinito');
        return;
      }
      title = 'Lingua Audio';
      var activeAudio = state.hls.audioTrack >= 0 ? state.hls.audioTrack : 0;
      for (var i = 0; i < aTracks.length; i++) {
        options.push({
          index: i,
          label: (aTracks[i] && (aTracks[i].name || aTracks[i].lang)) || 'Traccia ' + (i + 1),
          active: i === activeAudio
        });
      }
    } else {
      var sTracks = state.hls.subtitleTracks || [];
      if (sTracks.length === 0) {
        showToast('Nessun sottotitolo disponibile');
        return;
      }
      title = 'Sottotitoli (CC)';
      var activeSub = state.hls.subtitleTrack;
      options.push({
        index: -1,
        label: 'Disattivati',
        active: activeSub < 0
      });
      for (var j = 0; j < sTracks.length; j++) {
        options.push({
          index: j,
          label: (sTracks[j] && (sTracks[j].name || sTracks[j].lang)) || 'Sottotitolo ' + (j + 1),
          active: j === activeSub
        });
      }
    }

    state.trackMenuOpen = kind;
    els.osdTrackMenu.innerHTML = '';

    var header = document.createElement('div');
    header.className = 'osd-track-menu-title';
    header.textContent = title;
    els.osdTrackMenu.appendChild(header);

    for (var k = 0; k < options.length; k++) {
      (function (opt) {
        var btn = document.createElement('button');
        btn.className = 'osd-track-option focusable' + (opt.active ? ' active' : '');
        btn.setAttribute('type', 'button');
        btn.textContent = opt.label;
        btn.addEventListener('click', function () {
          if (kind === 'audio') {
            state.hls.audioTrack = opt.index;
            showToast('Audio: ' + opt.label);
          } else {
            state.hls.subtitleTrack = opt.index;
            state.hls.subtitleDisplay = opt.index >= 0;
            showToast(opt.index >= 0 ? 'Sottotitoli: ' + opt.label : 'Sottotitoli disattivati');
          }
          updateTrackButtons();
          closeTrackMenu(kind === 'audio' ? els.osdAudio : els.osdSubs);
          showOsd();
        });
        els.osdTrackMenu.appendChild(btn);
      })(options[k]);
    }

    els.osdTrackMenu.classList.remove('hidden');
    showOsd();
    var activeBtn =
      els.osdTrackMenu.querySelector('.osd-track-option.active') ||
      els.osdTrackMenu.querySelector('.osd-track-option');
    if (activeBtn) {
      focusElement(activeBtn);
    }
  }

  function cleanupPlayerMedia() {
    closeTrackMenu();
    if (state.playerTimeoutId) {
      clearTimeout(state.playerTimeoutId);
      state.playerTimeoutId = null;
    }
    if (state.stallTimerId) {
      clearInterval(state.stallTimerId);
      state.stallTimerId = null;
    }
    if (state.osdTimerId) {
      clearTimeout(state.osdTimerId);
      state.osdTimerId = null;
    }
    if (state.hls) {
      try {
        state.hls.destroy();
      } catch (e) {}
      state.hls = null;
    }
    try {
      els.videoEl.pause();
      els.videoEl.removeAttribute('src');
      els.videoEl.load();
    } catch (e) {}
    els.playerLoading.classList.add('hidden');
  }

  function stopPlayerAndReturn() {
    cleanupPlayerMedia();
    switchView('detail');
  }

  function updateTrackButtons() {
    if (!state.hls) {
      els.osdSubs.classList.remove('active');
      return;
    }
    var sTracks = state.hls.subtitleTracks || [];
    var subsOn = sTracks.length > 0 && state.hls.subtitleTrack >= 0;
    if (subsOn) {
      els.osdSubs.classList.add('active');
    } else {
      els.osdSubs.classList.remove('active');
    }
  }

  function startPlayback(titleId, episodeId, titleName, subtitleText) {
    showLoading('Preparazione flusso video...');
    callService('resolveStream', {
      baseUrl: state.baseUrl,
      titleId: titleId,
      episodeId: episodeId || null
    })
      .then(function (streamInfo) {
        hideLoading();
        launchVideoStream(streamInfo.url, titleName, subtitleText, function () {
          startPlayback(titleId, episodeId, titleName, subtitleText);
        });
      })
      .catch(function (err) {
        showError('Impossibile avviare il video', err.message, function () {
          startPlayback(titleId, episodeId, titleName, subtitleText);
        });
      });
  }

  function launchVideoStream(streamUrl, titleName, subtitleText, retryFn) {
    cleanupPlayerMedia();
    els.osdTitle.textContent = titleName || 'Riproduzione';
    els.osdSubtitle.textContent = subtitleText || '';
    els.osdSubs.classList.remove('active');
    els.osdProgressFill.style.width = '0%';
    if (els.osdProgressThumb) {
      els.osdProgressThumb.style.left = '0%';
    }
    els.osdTimeCurrent.textContent = '00:00';
    els.osdTimeDuration.textContent = '00:00';
    updatePlayButtonIcon();

    switchView('player', els.osdPlay);
    els.playerLoading.classList.remove('hidden');

    var started = false;
    function markStarted() {
      if (!started) {
        started = true;
        if (state.playerTimeoutId) {
          clearTimeout(state.playerTimeoutId);
          state.playerTimeoutId = null;
        }
        els.playerLoading.classList.add('hidden');
        showOsd();
      }
    }

    state.playerTimeoutId = setTimeout(function () {
      if (!started) {
        cleanupPlayerMedia();
        showError(
          'Timeout caricamento video',
          'Il flusso video non ha risposto entro 15 secondi.',
          retryFn
        );
      }
    }, PLAYER_TIMEOUT_MS);

    var pendingResumeTime = 0;

    els.videoEl.onloadedmetadata = function () {
      markStarted();
      if (pendingResumeTime > 1) {
        try {
          els.videoEl.currentTime = pendingResumeTime;
        } catch (err) {}
        pendingResumeTime = 0;
      }
      var p = els.videoEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {});
      }
    };
    els.videoEl.onplaying = function () {
      markStarted();
      els.playerLoading.classList.add('hidden');
    };
    els.videoEl.onwaiting = function () {
      if (started) {
        els.playerLoading.classList.remove('hidden');
      }
    };
    els.videoEl.ontimeupdate = updateOsdProgress;
    els.videoEl.onpause = updateOsdProgress;
    els.videoEl.onplay = updateOsdProgress;
    els.videoEl.onerror = function () {
      if (!nativeFallbackTried && playNativeFallback(els.videoEl.currentTime)) {
        return;
      }
      cleanupPlayerMedia();
      showError(
        'Errore di riproduzione',
        'Il player della TV non riesce a riprodurre questo flusso.',
        retryFn
      );
    };

    var nativeFallbackTried = false;
    function playNativeFallback(resumeTime) {
      if (nativeFallbackTried) {
        return false;
      }
      nativeFallbackTried = true;
      pendingResumeTime = resumeTime && resumeTime > 1 ? resumeTime : 0;
      if (state.hls) {
        try {
          state.hls.destroy();
        } catch (err) {}
        state.hls = null;
      }
      els.playerLoading.classList.remove('hidden');
      els.videoEl.src = streamUrl;
      if (typeof els.videoEl.load === 'function') {
        els.videoEl.load();
      }
      var playPromise = els.videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(function () {});
      }
      updateTrackButtons();
      return true;
    }

    if (window.Hls && window.Hls.isSupported()) {
      var hls = new window.Hls({
        enableWorker: false,
        maxBufferLength: 15,
        maxMaxBufferLength: 30,
        backBufferLength: 10,
        fragLoadingMaxRetry: 4,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 3,
        startFragPrefetch: true
      });
      state.hls = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(els.videoEl);

      var networkRetries = 0;
      var mediaRetries = 0;
      var lastWatchTime = -1;
      var stalledTicks = 0;
      var nudgedStall = false;

      state.stallTimerId = setInterval(function () {
        if (!started || els.videoEl.paused || els.videoEl.ended) {
          stalledTicks = 0;
          return;
        }
        var cur = els.videoEl.currentTime || 0;
        if (Math.abs(cur - lastWatchTime) < 0.05) {
          stalledTicks++;
          if (stalledTicks === 3 && !nudgedStall && state.hls) {
            nudgedStall = true;
            try {
              state.hls.startLoad(cur);
            } catch (err) {}
          } else if (stalledTicks >= 6) {
            stalledTicks = 0;
            if (!playNativeFallback(cur)) {
              cleanupPlayerMedia();
              showError(
                'Riproduzione bloccata',
                'Il flusso video si è interrotto durante il buffering.',
                retryFn
              );
            }
          }
        } else {
          lastWatchTime = cur;
          stalledTicks = 0;
          nudgedStall = false;
        }
      }, 2000);

      hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
        updateTrackButtons();
        var p = els.videoEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {});
        }
      });

      hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, updateTrackButtons);
      hls.on(window.Hls.Events.SUBTITLE_TRACKS_UPDATED, updateTrackButtons);

      hls.on(window.Hls.Events.ERROR, function (event, data) {
        if (data && data.fatal) {
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
            networkRetries++;
            hls.startLoad();
          } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
            mediaRetries++;
            if (mediaRetries === 2) {
              hls.swapAudioCodec();
            }
            hls.recoverMediaError();
          } else if (!playNativeFallback(els.videoEl.currentTime)) {
            cleanupPlayerMedia();
            showError(
              'Flusso video interrotto',
              'Errore fatale durante la riproduzione HLS (' + (data.details || 'sconosciuto') + ').',
              retryFn
            );
          }
        }
      });
    } else {
      playNativeFallback(0);
    }
  }

  function togglePlayPause() {
    if (els.videoEl.paused) {
      var p = els.videoEl.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } else {
      els.videoEl.pause();
    }
    updateOsdProgress();
    showOsd();
  }

  function seekBy(deltaSec) {
    var dur = els.videoEl.duration;
    var next = (els.videoEl.currentTime || 0) + deltaSec;
    if (next < 0) next = 0;
    if (isFinite(dur) && next > dur) next = dur;
    els.videoEl.currentTime = next;
    updateOsdProgress();
    showOsd();
  }

  function saveDomainSetting() {
    var nextUrl = normalizeUrl(els.settingsDomain.value);
    state.baseUrl = nextUrl;
    state.catalogCache = { tv: null, movies: null };
    state.previewCache = {};
    try {
      window.localStorage.setItem(STORAGE_KEY_DOMAIN, nextUrl);
    } catch (e) {}
    updateDomainDisplay();
    els.settingsStatus.className = 'settings-status ok';
    els.settingsStatus.textContent = 'Dominio salvato: ' + nextUrl;
    showToast('Dominio aggiornato');
    loadHome();
  }

  function testConnectionSetting() {
    var testUrl = normalizeUrl(els.settingsDomain.value);
    els.settingsStatus.className = 'settings-status';
    els.settingsStatus.textContent = 'Test connessione verso ' + testUrl + '...';
    callService('health', { baseUrl: testUrl })
      .then(function (res) {
        els.settingsStatus.className = 'settings-status ok';
        els.settingsStatus.textContent =
          'Connessione riuscita (' + res.latencyMs + ' ms, ' + res.slidersCount + ' sezioni home)';
      })
      .catch(function (err) {
        els.settingsStatus.className = 'settings-status err';
        els.settingsStatus.textContent = 'Errore: ' + translateError(err.message);
      });
  }

  function checkAndSyncDomain(silent) {
    if (!silent) {
      els.settingsStatus.className = 'settings-status';
      els.settingsStatus.textContent = 'Ricerca link aggiornato...';
    }

    return callService('resolveDomain', {})
      .then(function (res) {
        if (!res || !res.url) {
          return false;
        }
        var nextUrl = normalizeUrl(res.url);
        var changed = nextUrl !== state.baseUrl;
        if (changed) {
          state.baseUrl = nextUrl;
          state.catalogCache = { tv: null, movies: null };
          state.previewCache = {};
          try {
            window.localStorage.setItem(STORAGE_KEY_DOMAIN, nextUrl);
          } catch (e) {}
          updateDomainDisplay();
          showToast('Dominio aggiornato: ' + nextUrl.replace(/^https?:\/\//i, ''));
        }
        if (!silent) {
          els.settingsStatus.className = 'settings-status ok';
          els.settingsStatus.textContent = changed
            ? 'Dominio aggiornato automaticamente: ' + nextUrl
            : 'Dominio già aggiornato: ' + nextUrl;
          if (changed) {
            loadHome();
          }
        }
        return changed;
      })
      .catch(function (err) {
        if (!silent) {
          els.settingsStatus.className = 'settings-status err';
          els.settingsStatus.textContent = 'Errore aggiornamento automatico: ' + translateError(err.message);
        }
        return false;
      });
  }

  function getNextReminderTs() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY_REMINDER);
      var parsed = raw ? parseInt(raw, 10) : NaN;
      if (isFinite(parsed) && parsed > 0) {
        return parsed;
      }
      var initial = Date.now() + REMINDER_INTERVAL_MS;
      window.localStorage.setItem(STORAGE_KEY_REMINDER, String(initial));
      return initial;
    } catch (e) {
      return Date.now() + REMINDER_INTERVAL_MS;
    }
  }

  function updateReminderDisplay() {
    if (!els.settingsReminderInfo) return;
    var ts = getNextReminderTs();
    var d = new Date(ts);
    var dd = (d.getDate() < 10 ? '0' : '') + d.getDate();
    var mm = (d.getMonth() + 1 < 10 ? '0' : '') + (d.getMonth() + 1);
    var yyyy = d.getFullYear();
    els.settingsReminderInfo.textContent =
      'Prossimo promemoria automatico: ' + dd + '/' + mm + '/' + yyyy + ' (ogni 30 giorni)';
  }

  function showDevModeReminder() {
    els.devmodeOverlay.classList.remove('hidden');
    focusElement(els.devmodeDone);
  }

  function hideDevModeReminder() {
    els.devmodeOverlay.classList.add('hidden');
    focusDefaultForView(state.view);
  }

  function checkDevModeReminder() {
    if (Date.now() >= getNextReminderTs()) {
      showDevModeReminder();
    }
  }

  function refreshLogs() {
    els.settingsLogs.textContent = 'Lettura log in corso...';
    callService('getLogs', {})
      .then(function (res) {
        var logs = res.logs || [];
        if (logs.length === 0) {
          els.settingsLogs.textContent = 'Nessun log registrato.';
          return;
        }
        var lines = [];
        for (var i = 0; i < logs.length; i++) {
          var l = logs[i];
          lines.push('[' + l.ts + '] [' + l.level + '] ' + l.message);
        }
        els.settingsLogs.textContent = lines.join('\n');
        els.settingsLogs.scrollTop = els.settingsLogs.scrollHeight;
      })
      .catch(function (err) {
        els.settingsLogs.textContent = 'Impossibile leggere i log: ' + err.message;
      });
  }

  /* Spatial / D-Pad Focus Management */
  function isElementVisible(el) {
    if (!el || !el.getClientRects) return false;
    var rects = el.getClientRects();
    if (!rects || rects.length === 0) return false;
    var style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  var supportsSmoothScroll = 'scrollBehavior' in document.documentElement.style;

  function scrollViewToTop(view) {
    if (!view) return;
    var main = document.getElementById('main-content');
    if (main && main.scrollTop) {
      main.scrollTop = 0;
    }
    if (supportsSmoothScroll && typeof view.scrollTo === 'function') {
      try {
        view.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      } catch (e) {}
    }
    view.scrollTop = 0;
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () {
        view.scrollTop = 0;
        if (main && main.scrollTop) {
          main.scrollTop = 0;
        }
      });
    }
  }

  function focusElement(el) {
    if (!el || !isElementVisible(el)) return;
    if (el !== els.searchInput) {
      deactivateSearchInput();
    }
    var prev = document.querySelector('.focusable.is-focused');
    if (prev && prev !== el) {
      prev.classList.remove('is-focused');
    }
    el.classList.add('is-focused');

    var isTopBanner =
      el.closest &&
      (el.closest('.hero-billboard') ||
        el.closest('.catalog-header') ||
        el.closest('.detail-top-actions') ||
        el.closest('.detail-hero'));
    var topBannerView = isTopBanner && el.closest ? el.closest('.view') : null;

    if (topBannerView && !supportsSmoothScroll) {
      topBannerView.scrollTop = 0;
    }

    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      el.focus();
    }

    if (topBannerView) {
      scrollViewToTop(topBannerView);
    } else if (supportsSmoothScroll) {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      } catch (e) {
        el.scrollIntoView(false);
      }
    } else if (typeof el.scrollIntoViewIfNeeded === 'function') {
      el.scrollIntoViewIfNeeded(false);
    } else {
      el.scrollIntoView(false);
    }

    if (el.classList.contains('title-card')) {
      scheduleCardPreview(el);
      var view = el.closest ? el.closest('.view') : null;
      if (view && view.clientHeight > 0) {
        var elRect = el.getBoundingClientRect();
        var viewRect = view.getBoundingClientRect();
        var scaleY = viewRect.height / view.clientHeight;
        var extraBottom = 130 * scaleY;
        if (elRect.bottom + extraBottom > viewRect.bottom) {
          var delta = (elRect.bottom + extraBottom - viewRect.bottom) / scaleY;
          if (supportsSmoothScroll && typeof view.scrollBy === 'function') {
            view.scrollBy({ top: delta, behavior: 'smooth' });
          } else {
            view.scrollTop += delta;
          }
        }
      }
    }
  }

  function getActiveScopeContainers() {
    if (!els.devmodeOverlay.classList.contains('hidden')) {
      return [els.devmodeOverlay];
    }
    if (!els.errorOverlay.classList.contains('hidden')) {
      return [els.errorOverlay];
    }
    if (!els.loadingOverlay.classList.contains('hidden')) {
      return [];
    }
    if (state.view === 'player') {
      if (state.trackMenuOpen) {
        return [els.osdTrackMenu];
      }
      return [els.playerOsd];
    }
    if ((state.view === 'tv' || state.view === 'movies') && state.genreMenuOpen) {
      return [els.catalogGenreMenu, els.catalogGenreToggle];
    }
    var activeView = document.querySelector('#main-content .view.active');
    return activeView ? [els.topbar, activeView] : [els.topbar];
  }

  function getFocusableCandidates() {
    var containers = getActiveScopeContainers();
    var list = [];
    for (var i = 0; i < containers.length; i++) {
      var found = containers[i].querySelectorAll('.focusable');
      for (var j = 0; j < found.length; j++) {
        if (isElementVisible(found[j])) {
          list.push(found[j]);
        }
      }
    }
    return list;
  }

  function moveFocusDirectional(direction) {
    var current = document.activeElement;
    if (!current || !current.classList || !current.classList.contains('focusable')) {
      current = document.querySelector('.focusable.is-focused');
    }

    var candidates = getFocusableCandidates();
    if (candidates.length === 0) return;

    if (!current || candidates.indexOf(current) === -1) {
      focusElement(candidates[0]);
      return;
    }

    // Allow Left/Right cursor inside focused text input only when editable
    if (current.tagName === 'INPUT' && !current.readOnly && (direction === 'left' || direction === 'right')) {
      var pos = current.selectionStart || 0;
      var len = (current.value || '').length;
      if (direction === 'left' && pos > 0) return;
      if (direction === 'right' && pos < len) return;
    }

    // Prefer staying within same horizontal slider row on left/right
    var curRow = current.closest ? current.closest('.slider-row') : null;
    if (curRow && (direction === 'left' || direction === 'right')) {
      var rowCards = curRow.querySelectorAll('.focusable');
      var idx = -1;
      for (var r = 0; r < rowCards.length; r++) {
        if (rowCards[r] === current) {
          idx = r;
          break;
        }
      }
      if (direction === 'right' && idx >= 0 && idx + 1 < rowCards.length) {
        focusElement(rowCards[idx + 1]);
        return;
      }
      if (direction === 'left' && idx > 0) {
        focusElement(rowCards[idx - 1]);
        return;
      }
      return;
    }

    if (current === els.searchInput && direction === 'down') {
      var firstSearchCard = els.searchGrid.querySelector('.title-card');
      if (firstSearchCard) {
        focusElement(firstSearchCard);
        return;
      }
    }

    var curRect = current.getBoundingClientRect();
    var curCx = curRect.left + curRect.width / 2;
    var curCy = curRect.top + curRect.height / 2;

    function pickBestCandidate(pool) {
      var bestCand = null;
      var bestScore = Infinity;

      for (var i = 0; i < pool.length; i++) {
        var cand = pool[i];
        if (cand === current) continue;

        var rect = cand.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var dx = cx - curCx;
        var dy = cy - curCy;

        var isCandidate = false;
        var primaryDist = 0;
        var secondaryDist = 0;

        if (direction === 'right' && dx > 10 && rect.left >= curRect.right - 24) {
          isCandidate = true;
          primaryDist = dx;
          secondaryDist = Math.abs(dy);
        } else if (direction === 'left' && dx < -10 && rect.right <= curRect.left + 24) {
          isCandidate = true;
          primaryDist = -dx;
          secondaryDist = Math.abs(dy);
        } else if (direction === 'down' && rect.top >= curRect.bottom - 8) {
          isCandidate = true;
          primaryDist = Math.max(0, rect.top - curRect.bottom);
          secondaryDist =
            curCx >= rect.left && curCx <= rect.right
              ? 0
              : Math.min(Math.abs(curCx - rect.left), Math.abs(curCx - rect.right));
        } else if (direction === 'up' && rect.bottom <= curRect.top + 8) {
          isCandidate = true;
          primaryDist = Math.max(0, curRect.top - rect.bottom);
          secondaryDist =
            curCx >= rect.left && curCx <= rect.right
              ? 0
              : Math.min(Math.abs(curCx - rect.left), Math.abs(curCx - rect.right));
        }

        if (!isCandidate) continue;

        // Strongly penalize off-axis items so Up/Down stay aligned cleanly
        var score = primaryDist + secondaryDist * 2.5;
        if (score < bestScore) {
          bestScore = score;
          bestCand = cand;
        }
      }

      return bestCand;
    }

    var best = null;
    if (direction === 'up' && !els.topbar.contains(current)) {
      var inViewCandidates = [];
      for (var k = 0; k < candidates.length; k++) {
        if (!els.topbar.contains(candidates[k])) {
          inViewCandidates.push(candidates[k]);
        }
      }
      best = pickBestCandidate(inViewCandidates);
    }

    if (!best) {
      best = pickBestCandidate(candidates);
    }

    if (best) {
      focusElement(best);
    }
  }

  function handleBackKey() {
    if (!els.devmodeOverlay.classList.contains('hidden')) {
      hideDevModeReminder();
      return;
    }
    if (!els.errorOverlay.classList.contains('hidden')) {
      hideError();
      if (state.view === 'player') {
        stopPlayerAndReturn();
      } else {
        focusDefaultForView(state.view);
      }
      return;
    }

    if (state.view === 'player') {
      if (state.trackMenuOpen) {
        closeTrackMenu();
        return;
      }
      stopPlayerAndReturn();
      return;
    }
    if ((state.view === 'tv' || state.view === 'movies') && state.genreMenuOpen) {
      toggleGenreMenu(false);
      focusElement(els.catalogGenreToggle);
      return;
    }
    if (state.view === 'tv' || state.view === 'movies') {
      var cache = state.catalogCache[state.view];
      if (cache && cache.activeGenre) {
        selectGenre(state.view, null);
        return;
      }
      switchView('home');
      return;
    }
    if (state.view === 'detail') {
      switchView(state.previousView || 'home');
      return;
    }
    if (state.view === 'search' || state.view === 'settings') {
      switchView('home');
      return;
    }
    showToast('Premi il tasto Home del telecomando per uscire');
  }

  function onKeyDown(e) {
    var code = e.keyCode || e.which;

    // Back key: webOS Back (461) or Escape (27)
    if (code === 461 || code === 27) {
      e.preventDefault();
      handleBackKey();
      return;
    }

    // Player media keys
    if (state.view === 'player') {
      if (code === 415) {
        // Play
        e.preventDefault();
        if (els.videoEl.paused) togglePlayPause();
        return;
      }
      if (code === 19) {
        // Pause
        e.preventDefault();
        if (!els.videoEl.paused) togglePlayPause();
        return;
      }
      if (code === 179 || code === 32) {
        // Play/Pause or Space
        e.preventDefault();
        togglePlayPause();
        return;
      }
      if (code === 413) {
        // Stop
        e.preventDefault();
        stopPlayerAndReturn();
        return;
      }
      if (code === 412) {
        // Rewind
        e.preventDefault();
        seekBy(-10);
        return;
      }
      if (code === 417) {
        // Fast Forward
        e.preventDefault();
        seekBy(10);
        return;
      }
      if (!state.osdVisible && (code === 37 || code === 38 || code === 39 || code === 40 || code === 13)) {
        e.preventDefault();
        showOsd();
        focusElement(els.osdPlay);
        return;
      }
      showOsd();
    }

    // Directional keys with 120ms debounce
    var dir = null;
    if (code === 37) dir = 'left';
    else if (code === 38) dir = 'up';
    else if (code === 39) dir = 'right';
    else if (code === 40) dir = 'down';

    if (dir) {
      var now = Date.now();
      if (now - state.lastNavTime < NAV_DEBOUNCE_MS) {
        e.preventDefault();
        return;
      }
      state.lastNavTime = now;
      if (state.view === 'player' && document.activeElement === els.osdProgressTrack && (dir === 'left' || dir === 'right')) {
        e.preventDefault();
        seekBy(dir === 'left' ? -10 : 10);
        return;
      }
      if (document.activeElement && document.activeElement.tagName === 'INPUT' && !document.activeElement.readOnly && (dir === 'left' || dir === 'right')) {
        moveFocusDirectional(dir);
        return;
      }
      e.preventDefault();
      moveFocusDirectional(dir);
      return;
    }

    // Enter / OK (13)
    if (code === 13) {
      var active = document.activeElement;
      if (state.view === 'player' && active === els.osdProgressTrack) {
        e.preventDefault();
        togglePlayPause();
        return;
      }
      if (active === els.searchInput) {
        e.preventDefault();
        if (els.searchInput.readOnly) {
          activateSearchInput();
        } else {
          performSearch();
        }
        return;
      }
      if (active === els.settingsDomain) {
        e.preventDefault();
        saveDomainSetting();
        return;
      }
      if (active && active.classList && active.classList.contains('focusable')) {
        e.preventDefault();
        active.click();
      }
    }
  }

  function bindEvents() {
    els.navHome.addEventListener('click', function () {
      switchView('home');
    });
    els.navTv.addEventListener('click', function () {
      openCatalog('tv');
    });
    els.navMovies.addEventListener('click', function () {
      openCatalog('movies');
    });
    els.navSearch.addEventListener('click', function () {
      switchView('search', els.searchInput);
      activateSearchInput();
    });
    els.navSettings.addEventListener('click', function () {
      updateDomainDisplay();
      switchView('settings', els.settingsDomain);
      refreshLogs();
    });

    els.catalogGenreToggle.addEventListener('click', function () {
      toggleGenreMenu();
    });
    els.catalogGenreClear.addEventListener('click', function () {
      if (state.view === 'tv' || state.view === 'movies') {
        selectGenre(state.view, null);
      }
    });

    document.addEventListener('click', function (e) {
      if (!state.genreMenuOpen) return;
      var wrap = els.catalogGenreMenu.parentElement;
      if (wrap && e.target && !wrap.contains(e.target)) {
        toggleGenreMenu(false);
      }
    });

    els.searchInput.addEventListener('click', function () {
      activateSearchInput();
    });
    els.searchSubmit.addEventListener('click', performSearch);
    els.detailBack.addEventListener('click', function () {
      switchView(state.previousView || 'home');
    });

    els.settingsSave.addEventListener('click', saveDomainSetting);
    els.settingsTest.addEventListener('click', testConnectionSetting);
    els.settingsAutoDomain.addEventListener('click', function () {
      checkAndSyncDomain(false);
    });
    els.settingsTestReminder.addEventListener('click', showDevModeReminder);
    els.settingsRefreshLogs.addEventListener('click', refreshLogs);

    els.devmodeDone.addEventListener('click', function () {
      var nextTs = Date.now() + REMINDER_INTERVAL_MS;
      try {
        window.localStorage.setItem(STORAGE_KEY_REMINDER, String(nextTs));
      } catch (e) {}
      updateReminderDisplay();
      hideDevModeReminder();
      showToast('Promemoria spostato di 30 giorni');
    });
    els.devmodeLater.addEventListener('click', hideDevModeReminder);

    els.osdBack.addEventListener('click', stopPlayerAndReturn);
    els.osdPlay.addEventListener('click', togglePlayPause);
    els.osdRw.addEventListener('click', function () {
      seekBy(-10);
    });
    els.osdFf.addEventListener('click', function () {
      seekBy(10);
    });
    els.osdAudio.addEventListener('click', function () {
      openTrackMenu('audio');
    });
    els.osdSubs.addEventListener('click', function () {
      openTrackMenu('subs');
    });

    els.osdProgressTrack.addEventListener('mousedown', function (e) {
      state.isScrubbing = true;
      focusElement(els.osdProgressTrack);
      seekToRatio(getTrackRatioFromClientX(e.clientX));
    });
    els.osdProgressTrack.addEventListener('mousemove', function (e) {
      var ratio = getTrackRatioFromClientX(e.clientX);
      var dur = els.videoEl.duration || 0;
      if (isFinite(dur) && dur > 0) {
        els.osdScrubTooltip.textContent = formatTime(ratio * dur);
        els.osdScrubTooltip.style.left = (ratio * 100) + '%';
        els.osdScrubTooltip.classList.remove('hidden');
      }
      if (state.isScrubbing) {
        seekToRatio(ratio);
      }
    });
    els.osdProgressTrack.addEventListener('mouseleave', function () {
      els.osdScrubTooltip.classList.add('hidden');
    });
    document.addEventListener('mouseup', function () {
      state.isScrubbing = false;
    });
    document.addEventListener('click', function (e) {
      if (!state.trackMenuOpen) return;
      var extras = els.osdTrackMenu.parentElement;
      if (extras && e.target && !extras.contains(e.target)) {
        closeTrackMenu();
      }
    });

    els.viewPlayer.addEventListener('mousemove', function () {
      if (state.view === 'player') {
        showOsd();
      }
    });

    els.errorRetry.addEventListener('click', function () {
      var fn = state.retryAction;
      hideError();
      if (fn) fn();
    });
    els.errorSettings.addEventListener('click', function () {
      hideError();
      cleanupPlayerMedia();
      switchView('settings', els.settingsDomain);
    });
    els.errorClose.addEventListener('click', function () {
      hideError();
      if (state.view === 'player') {
        stopPlayerAndReturn();
      } else {
        focusDefaultForView(state.view);
      }
    });

    document.addEventListener('keydown', onKeyDown);

    document.addEventListener('mouseover', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('.focusable') : null;
      if (t && isElementVisible(t)) {
        focusElement(t);
      }
    });
  }

  function setupDesktopViewportScale() {
    if (isWebOSTV()) return;
    var appEl = document.getElementById('app');
    if (!appEl) return;

    function applyScale() {
      var vw = window.innerWidth || 1920;
      var vh = window.innerHeight || 1080;
      var scale = Math.min(vw / 1920, vh / 1080);
      var offsetX = Math.max(0, (vw - 1920 * scale) / 2);
      var offsetY = Math.max(0, (vh - 1080 * scale) / 2);
      document.documentElement.style.width = '100%';
      document.documentElement.style.height = '100%';
      document.documentElement.style.backgroundColor = '#000000';
      document.body.style.width = '100%';
      document.body.style.height = '100%';
      document.body.style.backgroundColor = '#000000';
      appEl.style.position = 'absolute';
      appEl.style.left = offsetX + 'px';
      appEl.style.top = offsetY + 'px';
      appEl.style.transformOrigin = 'top left';
      appEl.style.transform = 'scale(' + scale + ')';
    }

    applyScale();
    window.addEventListener('resize', applyScale);
  }

  function init() {
    deactivateSearchInput();
    setupDesktopViewportScale();
    updateDomainDisplay();
    updateReminderDisplay();
    bindEvents();
    renderHomeSkeleton();

    if (window.location.search.indexOf('skeleton=1') !== -1) {
      var introEl = document.getElementById('intro-overlay');
      if (introEl) introEl.classList.add('hidden');
      showLoading();
      return;
    }

    var introPromise =
      window.StreamAppIntro && typeof window.StreamAppIntro.play === 'function'
        ? window.StreamAppIntro.play()
        : Promise.resolve();

    if (state.baseUrl) {
      var homePromise = loadHome(introPromise);
      var domainPromise = checkAndSyncDomain(true).then(function (changed) {
        if (changed) {
          return loadHome(introPromise);
        }
      });
      Promise.all([homePromise, domainPromise, introPromise]).then(function () {
        checkDevModeReminder();
      });
    } else {
      showLoading();
      var initialLoad = checkAndSyncDomain(true).then(function () {
        return loadHome(introPromise);
      });
      Promise.all([initialLoad, introPromise]).then(function () {
        checkDevModeReminder();
      });
    }
  }

  init();
})();
