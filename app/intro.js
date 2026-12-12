(function () {
  'use strict';

  var DURATION = 4.2; // seconds

  function playIntro() {
    var overlay = document.getElementById('intro-overlay');
    var canvas = document.getElementById('intro-canvas');
    if (!overlay || !canvas) {
      return Promise.resolve();
    }

    var ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      overlay.classList.add('hidden');
      return Promise.resolve();
    }

    var DPR = Math.min(window.devicePixelRatio || 1, 2);
    var gCanvas = document.createElement('canvas');
    var gCtx = gCanvas.getContext('2d');

    var grainCanvas = document.createElement('canvas');
    grainCanvas.width = 160;
    grainCanvas.height = 160;
    var grainCtx = grainCanvas.getContext('2d');
    var grainPattern = null;

    (function generateFilmGrain() {
      var img = grainCtx.createImageData(grainCanvas.width, grainCanvas.height);
      var data = img.data;
      for (var i = 0; i < data.length; i += 4) {
        var v = (Math.random() * 255) | 0;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 16;
      }
      grainCtx.putImageData(img, 0, 0);
      grainPattern = ctx.createPattern(grainCanvas, 'repeat');
    })();

    var W = 0;
    var H = 0;
    var currentTime = 0;

    function clamp(v, min, max) {
      if (min === undefined) min = 0;
      if (max === undefined) max = 1;
      return Math.max(min, Math.min(max, v));
    }
    function lerp(a, b, t) {
      return a + (b - a) * t;
    }
    function invLerp(a, b, v) {
      return clamp((v - a) / (b - a), 0, 1);
    }

    function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
    function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function easeInQuart(t) { return t * t * t * t; }
    function easeInExpo(t) { return t <= 0 ? 0 : Math.pow(2, 10 * t - 10); }
    function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

    function mulberry32(seed) {
      return function () {
        var t = (seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    // Sculptural 3D Ribbon "G" Geometry
    var RIBBON_W = 34;

    function samplePath(commands, stepsPerCurve) {
      if (stepsPerCurve === undefined) stepsPerCurve = 36;
      var pts = [];
      var cx = 0;
      var cy = 0;
      for (var c = 0; c < commands.length; c++) {
        var cmd = commands[c];
        if (cmd.type === 'M') {
          cx = cmd.x;
          cy = cmd.y;
          pts.push({ x: cx, y: cy });
        } else if (cmd.type === 'L') {
          var steps = Math.max(4, Math.ceil(Math.hypot(cmd.x - cx, cmd.y - cy) / 4));
          for (var i = 1; i <= steps; i++) {
            var t = i / steps;
            pts.push({ x: lerp(cx, cmd.x, t), y: lerp(cy, cmd.y, t) });
          }
          cx = cmd.x;
          cy = cmd.y;
        } else if (cmd.type === 'C') {
          var x0 = cx;
          var y0 = cy;
          for (var j = 1; j <= stepsPerCurve; j++) {
            var tj = j / stepsPerCurve;
            var mt = 1 - tj;
            var px = mt * mt * mt * x0 + 3 * mt * mt * tj * cmd.x1 + 3 * mt * tj * tj * cmd.x2 + tj * tj * tj * cmd.x;
            var py = mt * mt * mt * y0 + 3 * mt * mt * tj * cmd.y1 + 3 * mt * tj * tj * cmd.y2 + tj * tj * tj * cmd.y;
            pts.push({ x: px, y: py });
          }
          cx = cmd.x;
          cy = cmd.y;
        }
      }
      var totalLen = 0;
      pts[0].len = 0;
      for (var k = 1; k < pts.length; k++) {
        totalLen += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
        pts[k].len = totalLen;
      }
      return { pts: pts, totalLen: totalLen };
    }

    var seg1Path = samplePath([
      { type: 'M', x: 52, y: -56 },
      { type: 'C', x1: 50, y1: -90, x2: 30, y2: -102, x: 0, y: -102 },
      { type: 'C', x1: -36, y1: -102, x2: -54, y2: -82, x: -54, y: -42 },
      { type: 'L', x: -54, y: 42 },
      { type: 'C', x1: -54, y1: 82, x2: -36, y2: 102, x: 2, y: 102 },
      { type: 'C', x1: 30, y1: 102, x2: 50, y2: 92, x: 56, y: 72 }
    ]);

    var seg2Path = samplePath([
      { type: 'M', x: 52, y: 98 },
      { type: 'L', x: 52, y: 2 }
    ]);

    var seg3Path = samplePath([
      { type: 'M', x: 69, y: 8 },
      { type: 'L', x: 0, y: 8 }
    ]);

    function tracePartialPath(targetCtx, sampled, progress) {
      var targetLen = sampled.totalLen * clamp(progress, 0, 1);
      var pts = sampled.pts;
      if (targetLen <= 0.01) return false;

      targetCtx.beginPath();
      targetCtx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i++) {
        if (pts[i].len <= targetLen) {
          targetCtx.lineTo(pts[i].x, pts[i].y);
        } else {
          var prev = pts[i - 1];
          var segLen = pts[i].len - prev.len;
          var frac = segLen > 0 ? (targetLen - prev.len) / segLen : 0;
          targetCtx.lineTo(lerp(prev.x, pts[i].x, frac), lerp(prev.y, pts[i].y, frac));
          break;
        }
      }
      return true;
    }

    function drawSculpturalG(targetCtx, tSec, glintProgress) {
      var p1 = easeOutQuart(invLerp(0.04, 0.72, tSec));
      var p2 = easeInOutCubic(invLerp(0.46, 0.86, tSec));
      var p3 = easeOutQuart(invLerp(0.68, 1.02, tSec));

      targetCtx.save();
      targetCtx.lineCap = 'butt';
      targetCtx.lineJoin = 'round';

      if (p1 > 0.001) {
        targetCtx.save();
        targetCtx.shadowColor = 'rgba(0, 0, 0, 0.75)';
        targetCtx.shadowBlur = 22;
        targetCtx.shadowOffsetY = 8;

        var grad1 = targetCtx.createLinearGradient(-72, -110, 68, 115);
        grad1.addColorStop(0.0, '#ff1f2d');
        grad1.addColorStop(0.32, '#e50914');
        grad1.addColorStop(0.68, '#b50710');
        grad1.addColorStop(1.0, '#6e0309');

        tracePartialPath(targetCtx, seg1Path, p1);
        targetCtx.lineWidth = RIBBON_W;
        targetCtx.strokeStyle = grad1;
        targetCtx.stroke();

        targetCtx.shadowColor = 'transparent';
        targetCtx.shadowBlur = 0;
        targetCtx.shadowOffsetY = 0;

        var spineGrad = targetCtx.createLinearGradient(-72, 0, -36, 0);
        spineGrad.addColorStop(0.0, 'rgba(255, 110, 115, 0.28)');
        spineGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.06)');
        spineGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.05)');
        spineGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.42)');
        tracePartialPath(targetCtx, seg1Path, p1);
        targetCtx.lineWidth = RIBBON_W;
        targetCtx.strokeStyle = spineGrad;
        targetCtx.stroke();

        tracePartialPath(targetCtx, seg1Path, p1);
        targetCtx.lineWidth = 2.2;
        targetCtx.strokeStyle = 'rgba(255, 195, 195, 0.22)';
        targetCtx.stroke();

        targetCtx.restore();
      }

      if (p2 > 0.001) {
        targetCtx.save();

        targetCtx.save();
        targetCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        targetCtx.shadowBlur = 16;
        targetCtx.shadowOffsetX = -8;
        targetCtx.shadowOffsetY = 5;
        tracePartialPath(targetCtx, seg2Path, p2);
        targetCtx.lineWidth = RIBBON_W;
        targetCtx.strokeStyle = '#5c0207';
        targetCtx.stroke();
        targetCtx.restore();

        var grad2 = targetCtx.createLinearGradient(35, 98, 69, 2);
        grad2.addColorStop(0.0, '#78040a');
        grad2.addColorStop(0.35, '#c70812');
        grad2.addColorStop(0.75, '#e50914');
        grad2.addColorStop(1.0, '#ff2a36');

        tracePartialPath(targetCtx, seg2Path, p2);
        targetCtx.lineWidth = RIBBON_W;
        targetCtx.strokeStyle = grad2;
        targetCtx.stroke();

        var topY = lerp(98, 2, p2);
        targetCtx.fillStyle = 'rgba(255, 160, 160, 0.26)';
        targetCtx.fillRect(66.5, topY, 2.5, 98 - topY);

        targetCtx.restore();
      }

      if (p3 > 0.001) {
        targetCtx.save();

        targetCtx.save();
        targetCtx.shadowColor = 'rgba(0, 0, 0, 0.88)';
        targetCtx.shadowBlur = 14;
        targetCtx.shadowOffsetX = -2;
        targetCtx.shadowOffsetY = 9;
        tracePartialPath(targetCtx, seg3Path, p3);
        targetCtx.lineWidth = RIBBON_W - 2;
        targetCtx.strokeStyle = '#5c0207';
        targetCtx.stroke();
        targetCtx.restore();

        var grad3 = targetCtx.createLinearGradient(69, -8, 0, 24);
        grad3.addColorStop(0.0, '#ff2b37');
        grad3.addColorStop(0.45, '#e50914');
        grad3.addColorStop(1.0, '#96050c');

        tracePartialPath(targetCtx, seg3Path, p3);
        targetCtx.lineWidth = RIBBON_W - 2;
        targetCtx.strokeStyle = grad3;
        targetCtx.stroke();

        var leftX = lerp(69, 0, p3);
        targetCtx.fillStyle = 'rgba(255, 200, 200, 0.42)';
        targetCtx.fillRect(leftX, -8, 69 - leftX, 2.5);

        targetCtx.restore();
      }

      if (glintProgress > 0 && glintProgress < 1) {
        targetCtx.save();
        targetCtx.globalCompositeOperation = 'source-atop';
        var gx = lerp(-130, 130, glintProgress);
        var glintGrad = targetCtx.createLinearGradient(gx - 35, -120, gx + 35, 120);
        glintGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
        glintGrad.addColorStop(0.5, 'rgba(255,235,235,0.42)');
        glintGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
        targetCtx.fillStyle = glintGrad;
        targetCtx.fillRect(-100, -140, 200, 280);
        targetCtx.restore();
      }

      targetCtx.restore();
    }

    var rng = mulberry32(20261212);

    var internalFibers = [];
    for (var i = 0; i < 84; i++) {
      var u = (i / 83) * 2 - 1;
      var typeRoll = rng();
      var color;
      if (typeRoll < 0.24) color = '#080102';
      else if (typeRoll < 0.44) color = '#ff8a80';
      else if (typeRoll < 0.56) color = '#fff0f0';
      else if (typeRoll < 0.80) color = '#ff1724';
      else color = '#9b040c';

      internalFibers.push({
        x: u * 86 + (rng() - 0.5) * 2.5,
        w: 0.9 + rng() * 2.8,
        color: color,
        delay: Math.abs(u) * 0.22 + rng() * 0.1
      });
    }

    function pickChromaticColor(uVal, randVal) {
      var absU = Math.abs(uVal);
      var c;
      if (absU < 0.14) {
        c = ['#ff1a24', '#ff4d6d', '#ffe5ec', '#e50914', '#ff758f'];
      } else if (absU < 0.34) {
        c = ['#e50914', '#ff5400', '#ff9e00', '#ff006e', '#ffd166', '#ff2a54'];
      } else if (absU < 0.62) {
        c = ['#ff007f', '#00f5d4', '#00bbf9', '#9b5de5', '#ffbe0b', '#fb5607', '#3a86ff'];
      } else {
        c = ['#1d4ed8', '#2563eb', '#0ea5e9', '#7c3aed', '#06b6d4', '#4f46e5', '#be123c'];
      }
      return c[(randVal * c.length) | 0];
    }

    var lightBars = [];
    var layerSpecs = [
      { layer: 0, count: 36, minW: 18, maxW: 54, speedMul: 0.65, alphaMin: 0.18, alphaMax: 0.36 },
      { layer: 1, count: 72, minW: 4, maxW: 16, speedMul: 1.05, alphaMin: 0.45, alphaMax: 0.82 },
      { layer: 2, count: 48, minW: 1, maxW: 3.5, speedMul: 1.45, alphaMin: 0.65, alphaMax: 1.00 }
    ];

    for (var sIdx = 0; sIdx < layerSpecs.length; sIdx++) {
      var spec = layerSpecs[sIdx];
      for (var bIdx = 0; bIdx < spec.count; bIdx++) {
        var rawU = rng() * 2 - 1;
        var u0 = Math.sign(rawU) * Math.pow(Math.abs(rawU), 1.25);
        lightBars.push({
          layer: spec.layer,
          u0: u0,
          baseW: lerp(spec.minW, spec.maxW, rng()),
          color: pickChromaticColor(u0, rng()),
          alpha: lerp(spec.alphaMin, spec.alphaMax, rng()),
          speed: (0.28 + Math.abs(u0) * 1.45) * spec.speedMul,
          fadeOutDelay: rng() * 0.42
        });
      }
    }

    // Procedural Web Audio API ("Tudum" + Spectrum Swell)
    var audioCtx = null;
    var activeNodes = [];

    function stopAllAudio() {
      for (var n = 0; n < activeNodes.length; n++) {
        try {
          if (activeNodes[n].stop) activeNodes[n].stop();
          if (activeNodes[n].disconnect) activeNodes[n].disconnect();
        } catch (_) {}
      }
      activeNodes = [];
    }

    function triggerTudumAudio() {
      try {
        var AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        audioCtx = new AudioContextClass();
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(function () {});
        }
        if (audioCtx.state !== 'running') return;

        var now = audioCtx.currentTime + 0.02;
        var master = audioCtx.createGain();
        master.gain.value = 0.85;
        var comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.ratio.value = 6;
        master.connect(comp);
        comp.connect(audioCtx.destination);
        activeNodes.push(master, comp);

        var t1 = now + 0.18;
        var sub1 = audioCtx.createOscillator();
        var sub1Gain = audioCtx.createGain();
        sub1.type = 'sine';
        sub1.frequency.setValueAtTime(112, t1);
        sub1.frequency.exponentialRampToValueAtTime(42, t1 + 0.28);
        sub1Gain.gain.setValueAtTime(0.0001, t1);
        sub1Gain.gain.linearRampToValueAtTime(0.85, t1 + 0.012);
        sub1Gain.gain.exponentialRampToValueAtTime(0.001, t1 + 0.36);
        sub1.connect(sub1Gain);
        sub1Gain.connect(master);
        sub1.start(t1);
        sub1.stop(t1 + 0.40);
        activeNodes.push(sub1, sub1Gain);

        var click1 = audioCtx.createOscillator();
        var click1Filter = audioCtx.createBiquadFilter();
        var click1Gain = audioCtx.createGain();
        click1.type = 'triangle';
        click1.frequency.setValueAtTime(240, t1);
        click1.frequency.exponentialRampToValueAtTime(85, t1 + 0.07);
        click1Filter.type = 'lowpass';
        click1Filter.frequency.value = 420;
        click1Gain.gain.setValueAtTime(0.0001, t1);
        click1Gain.gain.linearRampToValueAtTime(0.45, t1 + 0.006);
        click1Gain.gain.exponentialRampToValueAtTime(0.001, t1 + 0.09);
        click1.connect(click1Filter);
        click1Filter.connect(click1Gain);
        click1Gain.connect(master);
        click1.start(t1);
        click1.stop(t1 + 0.11);
        activeNodes.push(click1, click1Filter, click1Gain);

        var t2 = now + 0.55;
        var sub2 = audioCtx.createOscillator();
        var sub2Gain = audioCtx.createGain();
        sub2.type = 'sine';
        sub2.frequency.setValueAtTime(96, t2);
        sub2.frequency.exponentialRampToValueAtTime(34, t2 + 0.55);
        sub2Gain.gain.setValueAtTime(0.0001, t2);
        sub2Gain.gain.linearRampToValueAtTime(1.0, t2 + 0.015);
        sub2Gain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.95);
        sub2.connect(sub2Gain);
        sub2Gain.connect(master);
        sub2.start(t2);
        sub2.stop(t2 + 1.0);
        activeNodes.push(sub2, sub2Gain);

        var brass = audioCtx.createOscillator();
        var brassFilter = audioCtx.createBiquadFilter();
        var brassGain = audioCtx.createGain();
        brass.type = 'sawtooth';
        brass.frequency.setValueAtTime(68, t2);
        brass.frequency.exponentialRampToValueAtTime(34, t2 + 0.45);
        brassFilter.type = 'lowpass';
        brassFilter.frequency.setValueAtTime(520, t2);
        brassFilter.frequency.exponentialRampToValueAtTime(140, t2 + 0.75);
        brassGain.gain.setValueAtTime(0.0001, t2);
        brassGain.gain.linearRampToValueAtTime(0.28, t2 + 0.02);
        brassGain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.85);
        brass.connect(brassFilter);
        brassFilter.connect(brassGain);
        brassGain.connect(master);
        brass.start(t2);
        brass.stop(t2 + 0.9);
        activeNodes.push(brass, brassFilter, brassGain);

        var tSwell = now + 1.30;
        var tPeak = now + 2.55;
        var tEnd = now + 4.05;

        var padFilter = audioCtx.createBiquadFilter();
        padFilter.type = 'lowpass';
        padFilter.Q.value = 2.4;
        padFilter.frequency.setValueAtTime(180, tSwell);
        padFilter.frequency.exponentialRampToValueAtTime(2800, tPeak);
        padFilter.frequency.exponentialRampToValueAtTime(220, tEnd);

        var padGain = audioCtx.createGain();
        padGain.gain.setValueAtTime(0.0001, tSwell);
        padGain.gain.linearRampToValueAtTime(0.32, tPeak);
        padGain.gain.exponentialRampToValueAtTime(0.0008, tEnd);

        padFilter.connect(padGain);
        padGain.connect(master);
        activeNodes.push(padFilter, padGain);

        var chordFreqs = [
          { f: 73.42, pan: 0.0, type: 'triangle', detune: 0 },
          { f: 146.83, pan: -0.4, type: 'sawtooth', detune: -6 },
          { f: 220.00, pan: 0.4, type: 'sawtooth', detune: 5 },
          { f: 293.66, pan: -0.7, type: 'sawtooth', detune: -9 },
          { f: 329.63, pan: 0.7, type: 'triangle', detune: 7 },
          { f: 440.00, pan: 0.0, type: 'sine', detune: 3 }
        ];

        for (var vIdx = 0; vIdx < chordFreqs.length; vIdx++) {
          var v = chordFreqs[vIdx];
          var osc = audioCtx.createOscillator();
          osc.type = v.type;
          osc.frequency.setValueAtTime(v.f, tSwell);
          osc.detune.setValueAtTime(v.detune, tSwell);

          if (audioCtx.createStereoPanner) {
            var panner = audioCtx.createStereoPanner();
            panner.pan.value = v.pan;
            osc.connect(panner);
            panner.connect(padFilter);
            activeNodes.push(panner);
          } else {
            osc.connect(padFilter);
          }

          osc.start(tSwell);
          osc.stop(tEnd + 0.05);
          activeNodes.push(osc);
        }
      } catch (_) {}
    }

    function renderFrame(tSec) {
      if (W === 0 || H === 0) return;

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, W, H);

      var cx = W * 0.5;
      var cy = H * 0.5;
      var baseScale = Math.min(W, H) / 410;

      if (tSec < 2.25) {
        var glowIn = easeOutCubic(invLerp(0.0, 0.75, tSec));
        var glowOut = 1 - easeInOutCubic(invLerp(1.65, 2.25, tSec));
        var pulse = 1 + Math.sin(tSec * 4.5) * 0.06;
        var glowAlpha = glowIn * glowOut * 0.42;

        if (glowAlpha > 0.005) {
          var rad = Math.min(W, H) * (0.46 + invLerp(1.15, 2.05, tSec) * 0.55) * pulse;
          var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
          rg.addColorStop(0.0, 'rgba(229, 9, 20, ' + glowAlpha + ')');
          rg.addColorStop(0.45, 'rgba(155, 5, 14, ' + (glowAlpha * 0.45) + ')');
          rg.addColorStop(1.0, 'rgba(5, 5, 7, 0)');
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, W, H);
        }
      }

      if (tSec < 2.15) {
        gCtx.clearRect(0, 0, W, H);

        var zoom;
        if (tSec <= 1.18) {
          zoom = lerp(0.90, 1.05, easeOutCubic(invLerp(0.0, 1.18, tSec)));
        } else {
          var zt = invLerp(1.18, 2.08, tSec);
          zoom = 1.05 + easeInExpo(zt) * 15.5;
        }

        var gAlpha = 1 - easeInOutCubic(invLerp(1.82, 2.12, tSec));
        var glintProg = invLerp(0.92, 1.38, tSec);

        gCtx.save();
        gCtx.translate(cx, cy);
        gCtx.scale(baseScale * zoom, baseScale * zoom);
        drawSculpturalG(gCtx, tSec, glintProg);

        var fracT = invLerp(1.15, 1.98, tSec);
        if (fracT > 0) {
          gCtx.globalCompositeOperation = 'source-atop';
          for (var fIdx = 0; fIdx < internalFibers.length; fIdx++) {
            var f = internalFibers[fIdx];
            var ft = clamp((fracT - f.delay) / (1 - f.delay), 0, 1);
            if (ft <= 0) continue;
            var stretch = 1 + easeInQuart(ft) * 3.5;
            gCtx.globalAlpha = easeOutCubic(ft) * 0.92;
            gCtx.fillStyle = f.color;
            gCtx.fillRect(f.x - f.w * 0.5, -140 * stretch, f.w, 280 * stretch);
          }
        }
        gCtx.restore();

        ctx.save();
        ctx.globalAlpha = gAlpha;
        ctx.drawImage(gCanvas, 0, 0);
        ctx.restore();
      }

      if (tSec > 1.72 && tSec < 4.18) {
        var curtainIn = easeOutCubic(invLerp(1.72, 2.12, tSec));
        var travelT = invLerp(1.72, 3.85, tSec);
        var colorBloom = easeInOutCubic(invLerp(1.80, 2.45, tSec));
        var dissipateBase = invLerp(3.32, 4.16, tSec);

        var bloomAlpha = curtainIn * (1 - easeInOutCubic(invLerp(3.15, 3.95, tSec))) * 0.32;
        if (bloomAlpha > 0.005) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          var hg = ctx.createLinearGradient(0, cy - H * 0.22, 0, cy + H * 0.22);
          hg.addColorStop(0.0, 'rgba(0,0,0,0)');
          hg.addColorStop(0.5, 'rgba(255, 90, 120, ' + bloomAlpha + ')');
          hg.addColorStop(1.0, 'rgba(0,0,0,0)');
          ctx.fillStyle = hg;
          ctx.fillRect(0, cy - H * 0.22, W, H * 0.44);
          ctx.restore();
        }

        ctx.save();
        for (var lIdx = 0; lIdx < lightBars.length; lIdx++) {
          var bar = lightBars[lIdx];
          var localFade = clamp((dissipateBase - bar.fadeOutDelay) / (1 - bar.fadeOutDelay), 0, 1);
          if (localFade >= 1) continue;

          var accel = Math.pow(travelT, 1.45) * bar.speed;
          var uNow = bar.u0 * (1 + accel * 2.2) + Math.sign(bar.u0) * accel * 0.35;
          var x = cx + uNow * (W * 0.55);

          var widthGrowth = 1 + accel * 1.15;
          var widthShrink = 1 - easeInQuart(localFade) * 0.92;
          var w = Math.max(0.8 * DPR, bar.baseW * DPR * widthGrowth * widthShrink);

          if (x + w < -20 || x - w > W + 20) continue;

          var alpha = bar.alpha * curtainIn * (1 - easeOutCubic(localFade));
          if (alpha <= 0.01) continue;

          ctx.globalCompositeOperation = bar.layer === 0 ? 'screen' : 'lighter';
          ctx.globalAlpha = alpha;

          var lg = ctx.createLinearGradient(x, 0, x, H);
          var activeColor = colorBloom < 0.25 && bar.layer < 2 ? '#e50914' : bar.color;
          lg.addColorStop(0.0, 'rgba(0,0,0,0)');
          lg.addColorStop(0.14, activeColor);
          lg.addColorStop(0.50, activeColor);
          lg.addColorStop(0.86, activeColor);
          lg.addColorStop(1.0, 'rgba(0,0,0,0)');

          ctx.fillStyle = lg;
          ctx.fillRect(x - w * 0.5, 0, w, H);
        }
        ctx.restore();
      }

      var vig = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.32, cx, cy, Math.max(W, H) * 0.72);
      vig.addColorStop(0.0, 'rgba(0,0,0,0)');
      vig.addColorStop(1.0, 'rgba(5,5,7,0.68)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      if (grainPattern) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = grainPattern;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round((rect.width || window.innerWidth) * DPR));
      H = Math.max(1, Math.round((rect.height || window.innerHeight) * DPR));
      canvas.width = W;
      canvas.height = H;
      gCanvas.width = W;
      gCanvas.height = H;
      renderFrame(currentTime);
    }

    resize();
    window.addEventListener('resize', resize);
    triggerTudumAudio();

    return new Promise(function (resolve) {
      var lastTimestamp = null;
      var finished = false;

      function finish() {
        if (finished) return;
        finished = true;
        window.removeEventListener('resize', resize);
        overlay.classList.add('fade-out');
        setTimeout(function () {
          overlay.classList.add('hidden');
          stopAllAudio();
          if (audioCtx && audioCtx.close) {
            audioCtx.close().catch(function () {});
          }
          resolve();
        }, 450);
      }

      function loop(now) {
        if (finished) return;
        if (lastTimestamp === null) lastTimestamp = now;
        var dt = Math.min((now - lastTimestamp) / 1000, 0.05);
        lastTimestamp = now;

        currentTime = Math.min(currentTime + dt, DURATION);
        renderFrame(currentTime);

        if (currentTime < DURATION) {
          requestAnimationFrame(loop);
        } else {
          finish();
        }
      }

      requestAnimationFrame(loop);
    });
  }

  window.StreamAppIntro = {
    play: playIntro
  };
})();
