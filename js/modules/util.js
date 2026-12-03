/* util.js · shared helpers for every module.
 *
 * Classic script (not an ES module) so the page also works from file://.
 * Every module attaches itself to one namespace: window.LH.
 */
(function (LH) {
  'use strict';

  const root = document.documentElement;
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* Integer hash → [0, 1). Deterministic, so a signal, its noise and its
     jitter look identical on every frame and every visit. */
  function hash(n) {
    let x = (n | 0) ^ 0x2c1b3c6d;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }

  /* Small seeded PRNG (mulberry32). */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Current palette, read from the CSS custom properties (single source of
     truth). Cached until the theme changes. */
  let pal = null;
  function palette() {
    if (pal) return pal;
    const cs = getComputedStyle(root);
    const g = (n) => cs.getPropertyValue(n).trim();
    pal = {
      paper: g('--paper'), paper2: g('--paper-2'),
      ink: g('--ink'), ink2: g('--ink-2'), ink3: g('--ink-3'),
      rule: g('--rule'), accent: g('--accent'),
    };
    return pal;
  }
  document.addEventListener('lh:themechange', () => { pal = null; });

  /* "#rrggbb" + alpha → "rgba(...)" */
  function alpha(hex, a) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  const font = {
    mono: (px, w = 400) => `${w} ${px}px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace`,
    serif: (px, style = 'normal', w = 400) => `${style} ${w} ${px}px "Newsreader", Georgia, serif`,
  };

  /* Size a canvas backing store to its CSS box × devicePixelRatio (capped at 2). */
  function fitCanvas(canvas, ctx) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h, dpr };
  }

  /* requestAnimationFrame loop that only runs while `el` is on screen and the
     tab is visible. `frame(dt)` may return false to go idle (nothing is
     moving); call wake() when something changes. */
  function loop(el, frame) {
    let onScreen = false;
    let raf = 0;
    let last = 0;
    let idle = false;
    const can = () => onScreen && !document.hidden;

    function tick(now) {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
      last = now;
      raf = 0;
      if (frame(dt) === false) { idle = true; last = 0; return; }
      if (can()) raf = requestAnimationFrame(tick);
      else last = 0;
    }
    function start() {
      if (!raf && can() && !idle) raf = requestAnimationFrame(tick);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }

    const io = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) start(); else stop();
    }, { rootMargin: '120px 0px' });
    io.observe(el);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

    return {
      wake() { idle = false; start(); },
      get running() { return !!raf; },
      get visible() { return onScreen; },
    };
  }

  /* Toasts: small paper slips, bottom-left, announced politely. */
  function toast(message, opts) {
    const o = Object.assign({ label: 'note', timeout: 8000 }, opts);
    const host = document.querySelector('.toasts');
    if (!host) return () => {};
    const el = document.createElement('div');
    el.className = 'toast';
    const label = document.createElement('span');
    label.className = 'toast__label';
    label.textContent = o.label;
    const msg = document.createElement('p');
    msg.className = 'toast__msg';
    msg.textContent = message;
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'toast__x';
    x.setAttribute('aria-label', 'Dismiss');
    x.textContent = '×';
    el.append(label, msg, x);
    host.append(el);
    while (host.children.length > 2) host.firstElementChild.remove();
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));

    let timer = 0;
    const close = () => {
      clearTimeout(timer);
      el.classList.remove('is-in');
      setTimeout(() => el.remove(), 260);
    };
    x.addEventListener('click', close);
    if (o.timeout) timer = setTimeout(close, o.timeout);
    return close;
  }

  /* Screen-reader-only announcement. */
  function announce(text) {
    const live = document.getElementById('sr-live');
    if (!live) return;
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 60);
  }

  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

  LH.util = {
    clamp, lerp, smoothstep, hash, rng, palette, alpha, font, fitCanvas, loop,
    toast, announce, emit,
    reduced: () => mqReduce.matches,
    mqReduce,
  };
})(window.LH = window.LH || {});
