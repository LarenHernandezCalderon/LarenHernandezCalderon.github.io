/* portrait.js · Fig. 0, the author sampled from noise.
 *
 * A reverse-diffusion run on a 96×120 grayscale x₀ (portrait-data.js):
 *   x_t = √ᾱ_t · x₀ + √(1 − ᾱ_t) · ε,   ε ~ N(0, I),   cosine schedule, T = 1000,
 * walked from t = T to 0 in 50 deterministic steps. That is exactly the DDIM
 * path you get with an oracle denoiser, one that predicts ε perfectly because
 * it already knows x₀. A real model has to learn that; this one cheats, which
 * is why every seed converges to the same face.
 *
 * Under the image, four 3×3 convolutions of x_t (two Sobel kernels, a
 * Laplacian and a diagonal edge detector), drawn with a diverging map:
 * positive response in the accent, negative in ink, zero is paper. At high t
 * they respond to noise; edges emerge as the signal-to-noise ratio climbs.
 * When the run ends the canvas fades into the real photograph.
 */
(function (LH) {
  'use strict';
  const U = LH.util;

  const T = 1000;
  const STEPS = 50;
  const HOLD = 0.45;      // s of pure noise before the first step
  const DUR = 3.4;        // s for the 50 steps
  const S = 0.008;        // cosine-schedule offset (Nichol & Dhariwal, 2021)

  const KERNELS = [
    { label: '∂x', name: 'Sobel x: vertical edges', k: [-1, 0, 1, -2, 0, 2, -1, 0, 1] },
    { label: '∂y', name: 'Sobel y: horizontal edges', k: [-1, -2, -1, 0, 0, 0, 1, 2, 1] },
    { label: '∇²', name: 'Laplacian: blobs and fine detail', k: [0, 1, 0, 1, -4, 1, 0, 1, 0] },
    { label: '⟋', name: 'diagonal edges', k: [0, 1, 2, -1, 0, 1, -2, -1, 0] },
  ];

  const f = (t) => Math.cos((((t / T) + S) / (1 + S)) * Math.PI / 2) ** 2;
  const abar = (t) => f(t) / f(0);

  function rgb(hex) {
    let h = String(hex).replace('#', '').trim();
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function init() {
    const fig = document.querySelector('.author');
    const data = LH.portraitData;
    const frame = fig && fig.querySelector('.author__frame');
    const release = () => document.documentElement.classList.remove('portrait-pending');
    if (!fig || !frame || !data) { release(); return; }

    const W = data.w;
    const H = data.h;
    const N = W * H;
    const bin = atob(data.luma);
    const x0 = new Float32Array(N);
    for (let i = 0; i < N; i++) x0[i] = bin.charCodeAt(i) / 127.5 - 1;
    const eps = new Float32Array(N);
    const x = new Float32Array(N);

    /* ── DOM: sampler canvas over the photo, meta row, feature maps ──── */
    const canvas = document.createElement('canvas');
    canvas.className = 'author__gen';
    canvas.width = W;
    canvas.height = H;
    canvas.setAttribute('aria-hidden', 'true');
    frame.append(canvas);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);

    const meta = document.createElement('p');
    meta.className = 'author__meta';
    const tLabel = document.createElement('span');
    tLabel.className = 'author__t';
    tLabel.setAttribute('aria-hidden', 'true');
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'author__again';
    again.textContent = 'resample';
    again.setAttribute('aria-label', 'Sample the portrait again from fresh noise');
    meta.append(tLabel, again);

    const strip = document.createElement('div');
    strip.className = 'author__fm';
    strip.setAttribute('role', 'img');
    strip.setAttribute('aria-label', 'Four feature maps of the portrait, one per 3×3 convolution kernel: ' +
      KERNELS.map((k) => k.name).join('; ') + '.');
    const maps = KERNELS.map((K) => {
      const cell = document.createElement('span');
      cell.className = 'fm';
      cell.title = `${K.name}\n[${K.k.slice(0, 3).join(' ')}]\n[${K.k.slice(3, 6).join(' ')}]\n[${K.k.slice(6).join(' ')}]`;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const lab = document.createElement('span');
      lab.className = 'fm__k';
      lab.textContent = K.label;
      cell.append(c, lab);
      strip.append(cell);
      return { K, ctx: c.getContext('2d'), img: null, out: new Float32Array(N) };
    });
    const cap = fig.querySelector('.author__cap');
    fig.insertBefore(meta, cap);
    fig.insertBefore(strip, cap);

    function conv(src, k, out) {
      for (let r = 0; r < H; r++) {
        const r0 = r > 0 ? r - 1 : 0;
        const r2 = r < H - 1 ? r + 1 : H - 1;
        for (let c = 0; c < W; c++) {
          const c0 = c > 0 ? c - 1 : 0;
          const c2 = c < W - 1 ? c + 1 : W - 1;
          out[r * W + c] =
            k[0] * src[r0 * W + c0] + k[1] * src[r0 * W + c] + k[2] * src[r0 * W + c2] +
            k[3] * src[r * W + c0] + k[4] * src[r * W + c] + k[5] * src[r * W + c2] +
            k[6] * src[r2 * W + c0] + k[7] * src[r2 * W + c] + k[8] * src[r2 * W + c2];
        }
      }
    }

    function noise(seed) {
      const r = U.rng(seed);
      for (let i = 0; i < N; i += 2) {           // Box–Muller, two at a time
        const u = Math.max(r(), 1e-9);
        const v = r();
        const m = Math.sqrt(-2 * Math.log(u));
        eps[i] = m * Math.cos(2 * Math.PI * v);
        if (i + 1 < N) eps[i + 1] = m * Math.sin(2 * Math.PI * v);
      }
    }

    /* ── Rendering ──────────────────────────────────────────────────── */
    let tNow = T;
    function render(t) {
      tNow = t;
      const a = abar(t);
      const sa = Math.sqrt(a);
      const sn = Math.sqrt(1 - a);
      for (let i = 0; i < N; i++) x[i] = sa * x0[i] + sn * eps[i];

      // Light: pre-multiply onto the frame colour (the photo is printed with
      // multiply, so the two layers match when they cross-fade). Dark: plain
      // gray; the #vq filter quantises it exactly like the photo.
      const p = U.palette();
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const tint = dark ? [255, 255, 255] : rgb(p.paper2);
      const d = img.data;
      for (let i = 0, j = 0; i < N; i++, j += 4) {
        const v = U.clamp((x[i] + 1) * 0.5, 0, 1);
        d[j] = v * tint[0];
        d[j + 1] = v * tint[1];
        d[j + 2] = v * tint[2];
        d[j + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      drawMaps(x);
      tLabel.textContent = t > 0 ? `xₜ · t = ${String(Math.round(t)).padStart(4, ' ')}` : 'x₀ · t = 0';
    }

    const probe = new Float32Array(Math.ceil(N / 23));
    function drawMaps(src) {
      const p = U.palette();
      const paper = rgb(p.paper);
      const pos = rgb(p.accent);
      const neg = rgb(p.ink);
      maps.forEach((m) => {
        conv(src, m.K.k, m.out);
        // Normalised per frame, the usual way to look at activations: the
        // 98th percentile of |response| (on a strided sample) maps to full ink.
        for (let i = 0, k = 0; i < N; i += 23, k++) probe[k] = Math.abs(m.out[i]);
        probe.sort();
        const scale = probe[Math.floor(probe.length * 0.98)] || 1;
        if (!m.img) m.img = m.ctx.createImageData(W, H);
        const d = m.img.data;
        for (let i = 0, j = 0; i < N; i++, j += 4) {
          const r = U.clamp(m.out[i] / scale, -1, 1);
          const c = r >= 0 ? pos : neg;
          const w = Math.abs(r);
          d[j] = paper[0] + (c[0] - paper[0]) * w;
          d[j + 1] = paper[1] + (c[1] - paper[1]) * w;
          d[j + 2] = paper[2] + (c[2] - paper[2]) * w;
          d[j + 3] = 255;
        }
        m.ctx.putImageData(m.img, 0, 0);
      });
    }

    /* ── Run ────────────────────────────────────────────────────────── */
    let seed = 7;
    let elapsed = 0;
    let step = -1;
    let running = false;

    function begin() {
      noise(seed);
      elapsed = 0;
      step = -1;
      running = true;
      fig.classList.add('is-sampling');
      canvas.classList.remove('is-done');
      again.disabled = true;
      render(T);
      release();
    }

    function finish() {
      running = false;
      fig.classList.remove('is-sampling');      // the photo is now under the canvas
      requestAnimationFrame(() => canvas.classList.add('is-done'));
      again.disabled = false;
    }

    const ctl = U.loop(fig, (dt) => {
      if (!running) return false;
      elapsed += dt;
      const p = U.clamp((elapsed - HOLD) / DUR, 0, 1);
      const s = Math.floor(p * STEPS);
      if (s !== step) {
        step = s;
        render(T * (1 - s / STEPS));
      }
      if (s >= STEPS) { finish(); return false; }
      return true;
    });

    again.addEventListener('click', () => {
      seed += 1;
      begin();
      ctl.wake();
    });

    document.addEventListener('lh:themechange', () => {
      if (running) render(tNow);
      else drawMaps(x0);
    });
    window.addEventListener('beforeprint', () => {
      if (running) { render(0); finish(); }
    });

    if (U.reduced()) {
      // No sampling: the photograph as is, and the feature maps of x₀.
      canvas.hidden = true;
      meta.hidden = true;
      drawMaps(x0);
      release();
      return;
    }
    begin();
    ctl.wake();
  }

  LH.portrait = { init };
})(window.LH = window.LH || {});
