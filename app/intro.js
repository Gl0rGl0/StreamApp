(function () {
  'use strict';

  var FADE_MS = 450;
  var SAFETY_TIMEOUT_MS = 4800;

  function playIntro() {
    var overlay = document.getElementById('intro-overlay');
    var video = document.getElementById('intro-video');

    if (!overlay || !video) {
      if (overlay) overlay.classList.add('hidden');
      return Promise.resolve();
    }

    return new Promise(function (resolve) {
      var finished = false;
      var safetyTimer = null;

      function finish() {
        if (finished) return;
        finished = true;
        if (safetyTimer) clearTimeout(safetyTimer);
        video.removeEventListener('ended', finish);
        video.removeEventListener('error', finish);

        overlay.classList.add('fade-out');
        setTimeout(function () {
          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch (_) {}
          overlay.classList.add('hidden');
          resolve();
        }, FADE_MS);
      }

      video.addEventListener('ended', finish);
      video.addEventListener('error', finish);
      safetyTimer = setTimeout(finish, SAFETY_TIMEOUT_MS);

      // Try unmuted autoplay first (supported in webOS TV apps); fallback to muted if blocked
      video.muted = false;
      var p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          video.muted = true;
          var pMuted = video.play();
          if (pMuted && typeof pMuted.catch === 'function') {
            pMuted.catch(finish);
          }
        });
      }
    });
  }

  window.StreamAppIntro = {
    play: playIntro
  };
})();
