/* figures.js · the project figures.
 *
 * TabSynth: a private spreadsheet goes in, a synthetic one comes out. The
 * synthetic cells are "denoised" character by character, respecting each
 * column's type; then the sheet is noised and the next sample is drawn.
 *
 * Text-to-SQL: a question arrives token by token, the k = 3 most
 * similar solved (question, SQL) pairs are retrieved as few-shot examples,
 * then SQL is decoded token by token. The same query cycles through
 * Spanish, Basque and English. Schema and examples are illustrative.
 */
(function (LH) {
  'use strict';
  const U = LH.util;

  /* ── TabSynth · a private spreadsheet in, a synthetic one out ───────
     The synthetic cells are sampled by "denoising" their characters: each
     starts as noise of the right type (letters for text columns, digits for
     numbers, so the schema is respected), and resolves at its own step. Then
     the sheet is noised again and the next sample is drawn. All names are
     invented, on both sides. */
  const SAMPLES = [
    [['Leire Arana', '33', 'Bilbao', '40,700'], ['Unai Gómez', '30', 'Donostia', '36,400'], ['Nerea Olano', '45', 'Gasteiz', '51,300']],
    [['Irati Zubia', '35', 'Donostia', '42,900'], ['Asier Prieto', '28', 'Bilbao', '34,600'], ['Amaia Elorza', '47', 'Gasteiz', '53,000']],
    [['Ainhoa Mendi', '32', 'Bilbao', '39,800'], ['Gorka Ibarra', '31', 'Donostia', '37,200'], ['Edurne Sáez', '44', 'Gasteiz', '50,600']],
  ];
  const LOWER = 'abcdefghijklmnopqrstuvwxyz';
  const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const DIGIT = '0123456789';

  function tabsynth(viz) {
    const cells = Array.from(viz.querySelectorAll('td[data-syn]'));
    const state = viz.querySelector('[data-ts-state]');
    if (!cells.length) return;
    const IDLE = 'same schema · new rows';
    if (U.reduced()) return;   // the static sample in the markup stays

    const rnd = U.rng(11);
    // Per character: its reveal threshold in [0, 1).
    let thresholds = [];
    let sample = 0;
    const target = () => SAMPLES[sample].flat();
    function plan() {
      thresholds = target().map((v) => Array.from(v, () => 0.08 + 0.84 * rnd()));
    }
    function noiseChar(ch) {
      if (/[0-9]/.test(ch)) return DIGIT[Math.floor(rnd() * 10)];
      if (/[A-ZÁÉÍÓÚ]/.test(ch)) return UPPER[Math.floor(rnd() * 26)];
      if (/[a-záéíóúñ]/.test(ch)) return LOWER[Math.floor(rnd() * 26)];
      return ch;   // spaces, commas: structure survives the noise
    }
    function render(p) {
      const vals = target();
      cells.forEach((td, i) => {
        const v = vals[i];
        let noisy = '';
        let out = '';
        for (let k = 0; k < v.length; k++) {
          if (p >= thresholds[i][k]) { if (noisy) { out += `<span class="nz">${noisy}</span>`; noisy = ''; } out += v[k]; }
          else { noisy += noiseChar(v[k]); }
        }
        if (noisy) out += `<span class="nz">${noisy}</span>`;
        td.innerHTML = out;
      });
    }

    // Cycle (s): 0–0.6 noise · 0.6–3.2 denoise · 3.2–7.6 hold · 7.6–8.4 re-noise.
    const NOISE = 0.6, DEN = 2.6, HOLD = 4.4, RENOISE = 0.8;
    const CYCLE = NOISE + DEN + HOLD + RENOISE;
    let time = DEN + NOISE;   // start on a finished sample: no flash of noise on load
    let acc = 0;
    plan();
    const ctl = U.loop(viz, (dt) => {
      time += dt;
      if (time >= CYCLE) { time -= CYCLE; sample = (sample + 1) % SAMPLES.length; plan(); }
      acc += dt;
      if (acc < 0.06) return true;   // ~16 updates per second is enough for text
      acc = 0;
      let p;
      if (time < NOISE) { p = 0; state.textContent = 'sampling · t = 1000'; }
      else if (time < NOISE + DEN) {
        p = U.smoothstep(0, 1, (time - NOISE) / DEN);
        state.textContent = `sampling · t = ${String(Math.round(1000 * (1 - p))).padStart(4, ' ')}`;
      } else if (time < NOISE + DEN + HOLD) { p = 1; state.textContent = IDLE; }
      else { p = 1 - (time - NOISE - DEN - HOLD) / RENOISE; state.textContent = 'noising'; }
      render(p);
      return true;
    });
    ctl.wake();
  }

  /* ── Fig. 3 · Text-to-SQL ─────────────────────────────────────────── */
  const LANGS = [
    {
      code: 'es',
      q: '¿Cuántos pedidos se recibieron en marzo?',
      shots: ['¿Pedidos recibidos en febrero?', '¿Ventas por región?', '¿Clientes nuevos en 2025?'],
    },
    {
      code: 'eu',
      q: 'Zenbat eskaera jaso ziren martxoan?',
      shots: ['Otsaileko eskaerak?', 'Salmentak eskualdeka?', 'Bezero berriak 2025ean?'],
    },
    {
      code: 'en',
      q: 'How many orders were received in March?',
      shots: ['Orders received in February?', 'Sales by region?', 'New customers in 2025?'],
    },
  ];
  const SHOT_SQL = ['SELECT COUNT(*) … = 2', 'SELECT region, SUM(…', 'SELECT COUNT(DISTINCT …'];
  const SIMS = [0.94, 0.8, 0.72];   // bar lengths: retrieval similarity, illustrative
  // Tokens carry their leading space, as BPE tokens do.
  const SQL = [
    ['SELECT', 'kw'], [' COUNT', 'fn'], ['(*)', 'fn'], [' FROM', 'kw'], [' orders', 'id'],
    [' WHERE', 'kw'], [' MONTH', 'fn'], ['(', 'fn'], ['order', 'id'], ['_date', 'id'], [')', 'fn'],
    [' =', ''], [' 3', 'num'], [';', ''],
  ];

  function sqlviz(viz) {
    if (U.reduced()) return;
    const anim = document.createElement('div');
    anim.className = 'sqlviz sqlviz--anim';
    anim.setAttribute('aria-hidden', 'true');
    anim.innerHTML =
      '<div class="sqlviz__row"><span class="sqlviz__k">q</span><span class="sqlviz__q" data-q></span></div>' +
      '<div class="sqlviz__row"><span class="sqlviz__k">k=3</span><ol class="sqlviz__shots" data-shots></ol></div>' +
      '<div class="sqlviz__row"><span class="sqlviz__k">sql</span><code class="sqlviz__sql" data-sql></code></div>';
    viz.append(anim);
    viz.closest('.proj').classList.add('is-animated');

    const qEl = anim.querySelector('[data-q]');
    const shotsEl = anim.querySelector('[data-shots]');
    const sqlEl = anim.querySelector('[data-sql]');

    const DUR = 7;   // seconds per language
    let lang = -1;
    let schedule = [];   // [time, element]
    let time = 0;

    function build(i) {
      const L = LANGS[i];
      qEl.textContent = '';
      shotsEl.textContent = '';
      sqlEl.textContent = '';
      schedule = [];
      let t = 0.2;

      L.q.split(' ').forEach((w, k) => {
        const s = document.createElement('span');
        s.className = 'tk';
        s.textContent = (k ? ' ' : '') + w;
        qEl.append(s);
        schedule.push([t, s]);
        t += 0.07;
      });
      const tag = document.createElement('span');
      tag.className = 'tk sqlviz__lang';
      tag.textContent = L.code;
      qEl.append(tag);
      schedule.push([t, tag]);

      t += 0.35;
      L.shots.forEach((q, k) => {
        const li = document.createElement('li');
        li.style.setProperty('--s', SIMS[k]);
        const bar = document.createElement('span');
        bar.className = 'sqlviz__sim';
        const txt = document.createElement('span');
        txt.className = 'sqlviz__shot';
        txt.append(q + ' ');
        const arrow = document.createElement('span');
        arrow.className = 'sqlviz__arrow';
        arrow.textContent = '→';
        txt.append(arrow, ' ' + SHOT_SQL[k]);
        li.append(bar, txt);
        shotsEl.append(li);
        schedule.push([t, li]);
        t += 0.22;
      });

      t += 0.45;
      SQL.forEach(([tok, cls]) => {
        const s = document.createElement('span');
        s.className = 'tk' + (cls ? ' ' + cls : '');
        s.textContent = tok;
        sqlEl.append(s);
        schedule.push([t, s]);
        t += 0.11;
      });
    }

    const ctl = U.loop(viz, (dt) => {
      if (U.reduced()) return false;
      time += dt;
      const i = Math.floor(time / DUR) % LANGS.length;
      const local = time % DUR;
      if (i !== lang) {
        lang = i;
        build(i);
      }
      schedule.forEach(([t, node]) => node.classList.toggle('on', local >= t));
      anim.classList.toggle('is-out', local > DUR - 0.45);
      return true;
    });
    U.mqReduce.addEventListener('change', () => {
      if (U.reduced()) viz.closest('.proj').classList.remove('is-animated');
      else viz.closest('.proj').classList.add('is-animated');
      ctl.wake();
    });
  }

  LH.figures = {
    init() {
      const t = document.querySelector('[data-viz="tabsynth"]');
      if (t) tabsynth(t);
      const s = document.querySelector('[data-viz="sql"]');
      if (s) sqlviz(s);
    },
  };
})(window.LH = window.LH || {});
