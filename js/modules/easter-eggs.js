/* easter-eggs.js · things that are found, not announced.
 *
 * 1. Konami code (↑↑↓↓←→←→BA): one epoch of "training mode". The page
 *    gets a loss landscape (an ill-conditioned quadratic, drawn as exact
 *    elliptical level sets) and SGD with heavy-ball momentum rolls to the
 *    minimum, overshooting across the valley as momentum does. Esc stops it.
 * 2. Typing "jepa" anywhere: a short, correct fact about JEPA.
 * 3. DevTools console: a note for engineers and a hidden `laren` API.
 * 4. Reading the page three times top to bottom: an overfitting warning.
 * 5. Printing (Ctrl/⌘+P): a two-column camera-ready version (see style.css §11).
 */
(function (LH) {
  'use strict';
  const U = LH.util;
  const root = document.documentElement;
  const TAU = Math.PI * 2;

  const isTyping = (t) => t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) ||
    (t.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/.test(t.type)));

  /* ── 1. Training mode ────────────────────────────────────────────── */
  let training = null;

  function train() {
    if (training) return 'already training';
    const reduced = U.reduced();
    const wrap = document.createElement('div');
    wrap.className = 'train';
    wrap.innerHTML =
      '<canvas class="train__cv" aria-hidden="true"></canvas>' +
      '<div class="train__hud">' +
      '<span class="train__ep">epoch 1/1</span>' +
      '<span class="train__bar" aria-hidden="true"><span></span></span>' +
      '<span class="train__step" aria-hidden="true">0/1000</span>' +
      '<span class="train__loss" aria-hidden="true">loss 2.303</span>' +
      '<button type="button" class="train__x" aria-label="Stop training mode (Escape)">esc</button>' +
      '</div>';
    document.body.append(wrap);
    root.classList.add('is-training');

    const cv = wrap.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const hudBar = wrap.querySelector('.train__bar > span');
    const hudStep = wrap.querySelector('.train__step');
    const hudLoss = wrap.querySelector('.train__loss');
    const hudEp = wrap.querySelector('.train__ep');

    // f(w) = ½ (λ₁u² + λ₂v²) in a rotated frame: condition number ≈ 18.
    const LAM = [1, 0.055];
    const ANG = 0.52;
    const ca = Math.cos(ANG);
    const sa = Math.sin(ANG);
    const toEig = (w) => [ca * w[0] + sa * w[1], -sa * w[0] + ca * w[1]];
    const f = (w) => {
      const e = toEig(w);
      return 0.5 * (LAM[0] * e[0] * e[0] + LAM[1] * e[1] * e[1]);
    };
    const grad = (w) => {
      const e = toEig(w);
      const gu = LAM[0] * e[0];
      const gv = LAM[1] * e[1];
      return [ca * gu - sa * gv, sa * gu + ca * gv];
    };

    // SGD with heavy-ball momentum: v ← βv − η∇f, w ← w + v.
    const STEPS = 1000;
    const LR = 0.012;
    const BETA = 0.9;
    let w = [ca * 1.3 + sa * 3.2, sa * 1.3 - ca * 3.2];
    let vel = [0, 0];
    const path = [w];
    for (let i = 0; i < STEPS; i++) {
      const g = grad(w);
      vel = [BETA * vel[0] - LR * g[0], BETA * vel[1] - LR * g[1]];
      w = [w[0] + vel[0], w[1] + vel[1]];
      path.push(w);
    }
    const f0 = f(path[0]);
    // Start at ln(10) ≈ 2.303, the cross-entropy of a uniform 10-class guess.
    const lossAt = (i) => (i >= STEPS ? 0.042 : 0.042 + (2.303 - 0.042) * Math.sqrt(f(path[i]) / f0));

    let W = 0;
    let H = 0;
    let cx = 0;
    let cy = 0;
    let scale = 1;
    function geom() {
      const s = U.fitCanvas(cv, ctx);
      W = s.w;
      H = s.h;
      const desk = W >= 900;
      cx = desk ? W * 0.64 : W * 0.5;
      cy = H * 0.58;
      let mx = 0;
      let my = 0;
      path.forEach((p) => { mx = Math.max(mx, Math.abs(p[0])); my = Math.max(my, Math.abs(p[1])); });
      scale = Math.min((desk ? W * 0.3 : W * 0.42) / mx, (H * 0.34) / my);
    }

    function render(i) {
      const c = U.palette();
      ctx.clearRect(0, 0, W, H);
      // Level sets are exact ellipses: semi-axes √(2c/λ) along the eigenvectors.
      for (let k = 0; k < 12; k++) {
        const lvl = f0 * 1.3 * Math.pow(0.5, k);
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.sqrt((2 * lvl) / LAM[0]) * scale, Math.sqrt((2 * lvl) / LAM[1]) * scale, -ANG, 0, TAU);
        ctx.strokeStyle = U.alpha(c.accent, 0.1 + 0.02 * k);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      const X = (p) => cx + p[0] * scale;
      const Y = (p) => cy - p[1] * scale;

      ctx.font = U.font.mono(11);
      ctx.fillStyle = c.ink3;
      ctx.strokeStyle = c.ink3;
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 4); ctx.lineTo(cx + 4, cy + 4);
      ctx.moveTo(cx + 4, cy - 4); ctx.lineTo(cx - 4, cy + 4);
      ctx.stroke();
      ctx.fillText('θ*', cx + 7, cy + 14);
      ctx.beginPath();
      ctx.arc(X(path[0]), Y(path[0]), 3.5, 0, TAU);
      ctx.stroke();
      ctx.fillText('θ₀', X(path[0]) + 7, Y(path[0]) - 6);

      ctx.beginPath();
      for (let j = 0; j <= i; j++) {
        if (j) ctx.lineTo(X(path[j]), Y(path[j]));
        else ctx.moveTo(X(path[j]), Y(path[j]));
      }
      ctx.strokeStyle = U.alpha(c.accent, 0.9);
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(X(path[i]), Y(path[i]), 4.5, 0, TAU);
      ctx.fillStyle = c.accent;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = c.paper;
      ctx.stroke();

      hudBar.style.transform = `scaleX(${i / STEPS})`;
      hudStep.textContent = `${i}/${STEPS}`;
      hudLoss.textContent = `loss ${lossAt(i).toFixed(3)}`;
      if (LH.heroJepa) LH.heroJepa.setFit(1 - Math.sqrt(f(path[i]) / f0));
    }

    const DUR = 6.5;
    let raf = 0;
    let t0 = 0;
    let doneTimer = 0;
    function finish() {
      render(STEPS);
      hudEp.textContent = 'epoch 1/1 · converged';
      wrap.classList.add('is-done');
      U.announce('Training converged. Loss 0.042.');
      doneTimer = setTimeout(stop, reduced ? 5000 : 2600);
    }
    function tick(now) {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / 1000 / DUR);
      // Ease so the momentum zig-zag at the start is visible.
      const i = Math.floor(STEPS * Math.pow(p, 1.8));
      if (p >= 1) { finish(); return; }
      render(i);
      raf = requestAnimationFrame(tick);
    }

    function onKey(e) {
      if (e.key === 'Escape') stop();
    }
    function onResize() {
      geom();
    }
    function stop() {
      if (!training) return;
      cancelAnimationFrame(raf);
      clearTimeout(doneTimer);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      wrap.classList.remove('is-in');
      root.classList.remove('is-training');
      if (LH.heroJepa) LH.heroJepa.setFit(0);
      setTimeout(() => wrap.remove(), 320);
      training = null;
    }

    wrap.querySelector('.train__x').addEventListener('click', stop);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    training = { stop };

    geom();
    U.announce('Training mode: one epoch. Press Escape to stop.');
    requestAnimationFrame(() => wrap.classList.add('is-in'));
    if (reduced) finish();
    else raf = requestAnimationFrame(tick);
    return 'epoch 1/1 started · Esc to stop';
  }

  /* ── 2. "jepa" ───────────────────────────────────────────────────── */
  const FACTS = [
    'JEPA stands for Joint-Embedding Predictive Architecture. Yann LeCun proposed it in “A Path Towards Autonomous Machine Intelligence” (2022): predict the representation of what is missing, not its pixels.',
    'LeCun’s cake (NeurIPS 2016): if intelligence is a cake, unsupervised (later: self-supervised) learning is the cake itself, supervised learning the icing, and reinforcement learning the cherry on top.',
    'I-JEPA (Assran et al., CVPR 2023) learns image representations without hand-crafted data augmentations: no crop-and-color-jitter recipe, just prediction in latent space.',
    'Collapse is the classic failure: map every input to the same vector and the prediction loss is exactly zero. I-JEPA guards against it with an EMA target encoder, a stop-gradient and an asymmetric predictor.',
    'Why not just reconstruct? A model that predicts raw samples must also model the noise. A JEPA predicts in a learned space where unpredictable detail can simply be left out.',
    'V-JEPA (Bardes et al., 2024) takes the same idea to video: mask out space-time regions and predict their features, never their pixels.',
    'The “joint embedding” part: x and y are both encoded, and the prediction happens between the two embeddings. Nothing is ever decoded back into input space.',
  ];
  let factIdx = Math.floor(Math.random() * FACTS.length);
  function jepaFact() {
    const fact = FACTS[factIdx % FACTS.length];
    factIdx += 1;
    U.toast(fact, { label: 'jepa', timeout: 11000 });
    return fact;
  }

  /* ── Key listeners: konami + "jepa" ──────────────────────────────── */
  const KONAMI = 'arrowup,arrowup,arrowdown,arrowdown,arrowleft,arrowright,arrowleft,arrowright,b,a';
  function initKeys() {
    let keys = [];
    let typed = '';
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const k = (e.key || '').toLowerCase();
      keys.push(k);
      if (keys.length > 10) keys = keys.slice(-10);
      if (keys.join(',') === KONAMI) {
        keys = [];
        train();
        return;
      }
      if (k.length === 1 && k >= 'a' && k <= 'z') {
        typed = (typed + k).slice(-4);
        if (typed === 'jepa') {
          typed = '';
          jepaFact();
        }
      }
    });
  }

  /* ── 3. Console ──────────────────────────────────────────────────── */
  const CSS = {
    title: 'font: 600 17px/1.6 Newsreader, Georgia, serif; color: #3A6CC4;',
    mono: 'font: 12px/1.45 "IBM Plex Mono", Menlo, Consolas, monospace;',
    dim: 'font: 12px/1.45 "IBM Plex Mono", Menlo, Consolas, monospace; color: #7A808A;',
    accent: 'font: 600 12px/1.45 "IBM Plex Mono", Menlo, Consolas, monospace; color: #3A6CC4;',
  };
  const ASCII = String.raw`
   ~/\/\~~~~~~/\/\~~~~~[░░░░░░░]~~/\/\~~~~
   └──── context ─────┘└── y ──┘
   ŝ_y = g_φ( f_θ(context), m )     prediction
   s_y = f_ema(x)[m]                target
   no pixels were reconstructed in the making of this page`;

  function consoleHello() {
    console.log('%cHello, fellow engineer.', CSS.title);
    console.log('%c' + ASCII, CSS.dim);
    console.log(
      '%cThis page is vanilla HTML/CSS/JS: no framework, no build step, nothing minified.\n' +
      'View source is the documentation. Hiring, collaborating, or want to argue about JEPA?\n' +
      '%clarenher@gmail.com',
      CSS.mono, CSS.accent);
    console.log('%cThere is a hidden API. Try %claren.help()', CSS.mono, CSS.accent);
  }

  function cv() {
    const exp = Array.from(document.querySelectorAll('.ckpt')).map((li) => ({
      checkpoint: li.querySelector('.ckpt__id').textContent.trim(),
      role: li.querySelector('.ckpt__role').textContent.trim(),
      where: li.querySelector('.ckpt__org').textContent.trim(),
      when: li.querySelector('.ckpt__date').textContent.replace(/\s+/g, ' ').trim(),
    }));
    const edu = Array.from(document.querySelectorAll('.tbl tbody tr')).map((tr) => {
      const cells = tr.children;
      const main = (el) => el.firstChild.textContent.replace(/\s+/g, ' ').trim();
      return {
        when: cells[0].textContent.trim(),
        programme: main(cells[1]),
        institution: main(cells[2]),
        grade: cells[3].textContent.replace(/\s+/g, ' ').trim(),
      };
    });
    console.log('%c1. Experience (training log)', CSS.accent);
    console.table(exp);
    console.log('%c2. Education (pre-training)', CSS.accent);
    console.table(edu);
    console.log('%cProjects: TabSynth (github.com/LarenHernandezCalderon/synthetic-data-engine) · Text-to-SQL Agent for Sales Teams (proprietary)\nContact: larenher@gmail.com', CSS.mono);
  }

  function help() {
    const rows = [
      ['laren.help()', 'this list'],
      ['laren.cv()', 'the CV, as console tables'],
      ['laren.temperature(1.5)', 'resample the abstract (0 restores it)'],
      ['laren.seed(7)', 'a new sampling seed'],
      ['laren.train()', 'run one epoch (Esc to stop)'],
      ['laren.jepa()', 'one fact about JEPA'],
      ["laren.theme('dark')", "'light' | 'dark'"],
    ];
    console.log('%c' + rows.map(([a, b]) => a.padEnd(26) + b).join('\n'), CSS.mono);
  }

  function initConsoleApi() {
    const api = {
      help,
      cv,
      temperature(t) {
        if (!LH.temperature || !LH.temperature.set) return 'temperature control not available';
        if (t === undefined) return `temperature = ${LH.temperature.get().toFixed(1)}`;
        const v = LH.temperature.set(t);
        const abs = document.getElementById('abstract');
        if (abs) abs.scrollIntoView({ behavior: U.reduced() ? 'auto' : 'smooth', block: 'center' });
        return `temperature = ${v.toFixed(1)}`;
      },
      seed(n) {
        if (!LH.temperature || !LH.temperature.seed) return 'temperature control not available';
        LH.temperature.seed(n === undefined ? 42 : n);
        return `seed = ${n === undefined ? 42 : n}`;
      },
      train,
      jepa: jepaFact,
      theme(name) {
        const now = root.getAttribute('data-theme');
        let t = now === 'dark' ? 'light' : 'dark';
        if (name === 'latent' || name === 'dark') t = 'dark';
        if (name === 'observed' || name === 'light') t = 'light';
        if (LH.setTheme) LH.setTheme(t);
        return t;
      },
    };
    Object.defineProperty(window, 'laren', { value: Object.freeze(api), configurable: true });
  }

  /* ── 4. Overfitting ──────────────────────────────────────────────── */
  function initOverfit() {
    const footer = document.querySelector('.footer');
    if (!footer) return;
    let done = false;
    try { done = sessionStorage.getItem('lh-overfit') === '1'; } catch (e) { /* ignore */ }
    if (done) return;
    let sawBottom = false;
    let epochs = 1;
    new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) sawBottom = true;
    }).observe(footer);
    window.addEventListener('scroll', () => {
      if (done || !sawBottom || window.scrollY > 120) return;
      sawBottom = false;
      epochs += 1;
      if (epochs >= 3) {
        done = true;
        try { sessionStorage.setItem('lh-overfit', '1'); } catch (e) { /* ignore */ }
        U.toast('Epoch 3 on the same page. Training loss looks great; validation loss is starting to worry. Consider early stopping.', { label: 'overfitting', timeout: 10000 });
      }
    }, { passive: true });
  }

  LH.eggs = {
    init() {
      initKeys();
      initConsoleApi();
      initOverfit();
      consoleHello();
    },
    train,
  };
})(window.LH = window.LH || {});
