
// ==UserScript==
// @name         YTM iOS · audio en segundo plano
// @namespace    venice.ai/ytm-ios-bg
// @version      1.0.0
// @description  Evita que YouTube Music (vista móvil) pause la reproducción al salir de la app, bloquear el iPhone, cambiar de pestaña o minimizar.
// @author       Venice
// @match        https://music.youtube.com/*
// @match        https://www.youtube.com/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  /* ================= estado ================= */
  let enabled   = true;   // interruptor maestro
  let userPaused = false; // pausa hecha por ti -> se respeta
  let hasPlayed = false;  // no intentar autoplay antes de tiempo
  let bound     = null;   // <video> actual
  let audioCtx  = null;
  let keepAlive = null;

  const W = window;

  /* ================= 1. visibilidad falsa ================= */
  const realHidden   = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  const realVis      = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  const realHasFocus = Document.prototype.hasFocus;

  const def = (obj, prop, getter) => {
    try { Object.defineProperty(obj, prop, { configurable: true, get: getter }); } catch (_) {}
  };

  const installVisibility = () => {
    def(Document.prototype, 'hidden', function () {
      return enabled ? false : realHidden.get.call(this);
    });
    def(Document.prototype, 'visibilityState', function () {
      return enabled ? 'visible' : realVis.get.call(this);
    });
    def(Document.prototype, 'webkitHidden', function () {
      return enabled ? false : realHidden.get.call(this);
    });
    def(Document.prototype, 'webkitVisibilityState', function () {
      return enabled ? 'visible' : realVis.get.call(this);
    });
    try {
      Document.prototype.hasFocus = function () {
        return enabled ? true : realHasFocus.call(this);
      };
    } catch (_) {}
  };

  /* ================= 2. sesión de audio iOS ================= */
  const setAudioSession = () => {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
  };

  /* ================= 3. mantener el audio despierto ================= */
  const wake = () => {
    try {
      if (!audioCtx) audioCtx = new (W.AudioContext || W.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      if (!keepAlive) {
        const osc  = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        gain.gain.value = 0.0001;  // inaudible pero mantiene la sesión activa
        osc.frequency.value = 60;
        osc.connect(gain).connect(audioCtx.destination);
        osc.start();
        keepAlive = osc;
      }
    } catch (_) {}
  };

  /* ================= 4. elemento de vídeo ================= */
  const video = () =>
    document.querySelector('video.html5-main-video') || document.querySelector('video');

  const click = (sel) => { const b = document.querySelector(sel); if (b) b.click(); };

  const tryPlay = (v) => {
    if (!v || !v.paused) return;
    wake();
    setAudioSession();
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  };

  const onPause = () => {
    if (!enabled || !hasPlayed || userPaused) return;
    // si hay gesto reciente del usuario, es una pausa voluntaria
    if (navigator.userActivation && navigator.userActivation.isActive) {
      userPaused = true;
      return;
    }
    const v = bound;
    const retry = (ms) => setTimeout(() => {
      if (enabled && !userPaused && v && v.paused) tryPlay(v);
    }, ms);
    retry(150);
    retry(900);
    retry(2000);
  };

  const bindVideo = (v) => {
    if (!v || v === bound) return;
    bound = v;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.addEventListener('play',    () => { hasPlayed = true; userPaused = false; setAudioSession(); wake(); });
    v.addEventListener('playing', () => { hasPlayed = true; setAudioSession(); wake(); });
    v.addEventListener('pause',   onPause);
  };

  /* ================= 5. controles de pantalla de bloqueo ================= */
  const bindMediaSession = () => {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const set = (a, f) => { try { ms.setActionHandler(a, f); } catch (_) {} };

    set('play',  () => { userPaused = false; tryPlay(video()); });
    set('pause', () => { userPaused = true; const v = video(); if (v) v.pause(); });
    set('stop',  () => { userPaused = true; const v = video(); if (v) v.pause(); });
    set('previoustrack', () => click('.previous-button'));
    set('nexttrack',     () => click('.next-button'));
    set('seekbackward', (d) => { const v = video(); if (v) v.currentTime = Math.max(0, v.currentTime - (d.seekOffset || 10)); });
    set('seekforward',  (d) => { const v = video(); if (v) v.currentTime += (d.seekOffset || 10); });
    set('seekto',       (d) => { const v = video(); if (v && typeof d.seekTime === 'number') v.currentTime = d.seekTime; });
  };

  /* ================= 6. bucle de vigilancia ================= */
  setInterval(() => {
    if (!enabled) return;
    const v = video();
    if (v) bindVideo(v);
    if (v && !v.paused) {
      try { if (navigator.mediaSession) navigator.mediaSession.playbackState = 'playing'; } catch (_) {}
    }
  }, 500);

  /* ================= 7. eventos propios ================= */
  document.addEventListener('visibilitychange', () => {
    if (!enabled || !hasPlayed || userPaused) return;
    const v = video();
    if (v) setTimeout(() => tryPlay(v), 60);
    wake();
  }, true);

  W.addEventListener('focus',   () => { if (enabled && hasPlayed && !userPaused) tryPlay(video()); });
  W.addEventListener('pageshow', () => { if (enabled) { wake(); bindMediaSession(); } });
  document.addEventListener('touchend', wake, { passive: true, once: true });
  document.addEventListener('click',    wake, { passive: true, once: true });

  /* ================= 8. botón de control ================= */
  const addBadge = () => {
    if (document.getElementById('ytm-bg-badge') || !document.body) return;
    const b = document.createElement('button');
    b.id = 'ytm-bg-badge';
    Object.assign(b.style, {
      position: 'fixed', left: '8px', bottom: '150px', zIndex: '2147483000',
      width: '36px', height: '36px', borderRadius: '50%', border: 'none',
      background: 'rgba(0,0,0,.6)', color: '#7bd88f', fontSize: '11px',
      fontWeight: '700', fontFamily: 'system-ui,sans-serif', opacity: '.6',
      cursor: 'pointer'
    });
    const paint = () => {
      b.textContent = enabled ? 'BG' : 'BG';
      b.style.color = enabled ? '#7bd88f' : '#8a8a8a';
      b.title = enabled ? 'Segundo plano activo (toca para desactivar)' : 'Segundo plano desactivado (toca para activar)';
    };
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      enabled = !enabled;
      paint();
      if (enabled) { const v = video(); if (v && hasPlayed && !userPaused) tryPlay(v); }
    });
    paint();
    document.body.appendChild(b);
  };

  /* ================= arranque ================= */
  installVisibility();
  setAudioSession();
  bindMediaSession();

  document.addEventListener('DOMContentLoaded', () => {
    addBadge();
    bindMediaSession();
    setAudioSession();
  }, { once: true });
})();
