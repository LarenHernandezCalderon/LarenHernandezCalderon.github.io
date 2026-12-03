/* temperature.js · resample the abstract like an LLM decoder.
 *
 * Every swappable word has a tiny "vocabulary": the greedy (true) word, two
 * plausible alternatives and three absurd ones, with fixed logits. At
 * temperature T the distribution is softmax(logits / T); T → 0 is argmax,
 * i.e. the real text. Each word draws once from a seeded uniform u and keeps
 * it, so raising T moves words monotonically from true → plausible → absurd
 * (inverse-CDF sampling with a fixed seed), and T = 0 always restores the text.
 *
 * Proper nouns, roles and degrees are not in the vocabulary: they are masked
 * out of sampling, the way a constrained decoder keeps facts fixed.
 */
(function (LH) {
  'use strict';
  const U = LH.util;

  const LOGITS = [2.0, 0.9, 0.6, -1.2, -1.5, -1.8];

  /* key → [plausible, plausible, absurd, absurd, absurd] (the greedy word is the original) */
  const VOCAB = {
    teach: ['train', 'help', 'bribe', 'politely ask', 'sing to'],
    machines: ['models', 'computers', 'toasters', 'pigeons', 'forklifts'],
    understand: ['model', 'learn', 'forgive', 'gossip about', 'vibe with'],
    industrial: ['mechanical', 'rotating', 'haunted', 'emotional', 'sourdough'],
    systems: ['machinery', 'assets', 'poets', 'cats', 'soap operas'],
    behave: ['evolve', 'operate', 'flirt', 'misbehave', 'meditate'],
    'self-supervised': ['label-free', 'unsupervised', 'self-absorbed', 'self-help', 'vibes-based'],
    learning: ['training', 'pretraining', 'yoga', 'astrology', 'interpretive dance'],
    enjoy: ['love', 'like', 'binge', 'hoard', 'collect'],
    understanding: ['studying', 'analyzing', 'knitting', 'juggling', 'overfitting'],
    building: ['designing', 'implementing', 'baking', 'summoning', 'composting'],
    optimizing: ['tuning', 'improving', 'marinating', 'overclocking', 'decorating'],
    algorithms: ['methods', 'models', 'horoscopes', 'sandwiches', 'spreadsheets'],
    solve: ['tackle', 'address', 'cause', 'ignore', 'invent'],
    real: ['practical', 'concrete', 'imaginary', 'existential', 'other people’s'],
    problems: ['challenges', 'tasks', 'riddles', 'crosswords', 'vibes'],
  };

  function softmax(logits, T) {
    const m = Math.max(...logits);
    const ex = logits.map((l) => Math.exp((l - m) / T));
    const s = ex.reduce((a, b) => a + b, 0);
    return ex.map((e) => e / s);
  }

  function init() {
    const ab = LH.abstract;
    const range = document.getElementById('temp-range');
    const valOut = document.querySelector('[data-temp-val]');
    const noteOut = document.querySelector('[data-temp-note]');
    const box = document.getElementById('temperature');
    if (!ab || !range) return;

    const slots = ab.toks
      .filter((t) => VOCAB[t.dataset.key])
      .map((el) => ({ el, orig: el.textContent, cands: [el.textContent].concat(VOCAB[el.dataset.key]), idx: 0, u: 0 }));

    /* Stratified uniforms, shuffled by a seeded PRNG: spreads the swaps evenly. */
    function reseed(seed) {
      const r = U.rng(seed);
      const us = slots.map((_, i) => (i + 0.5) / slots.length);
      for (let i = us.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [us[i], us[j]] = [us[j], us[i]];
      }
      slots.forEach((s, i) => { s.u = us[i]; });
    }

    function describe(T) {
      if (T === 0) return 'greedy: the actual text';
      if (T < 0.8) return 'sampling: mild paraphrase';
      if (T < 1.4) return 'creative';
      return 'hallucinating';
    }

    let current = 0;
    function apply(T) {
      T = U.clamp(Math.round(T * 10) / 10, 0, 2);
      current = T;
      range.value = String(T);
      valOut.textContent = T.toFixed(1);
      noteOut.textContent = describe(T);
      box.classList.toggle('is-hot', T >= 1.4);

      const probs = T < 0.05 ? null : softmax(LOGITS, T);
      let changed = false;
      slots.forEach((s) => {
        let idx = 0;
        if (probs) {
          let acc = 0;
          idx = probs.length - 1;
          for (let k = 0; k < probs.length; k++) {
            acc += probs[k];
            if (s.u < acc) { idx = k; break; }
          }
        }
        if (idx === s.idx) return;
        changed = true;
        s.idx = idx;
        s.el.textContent = s.cands[idx];
        s.el.classList.toggle('tok--sampled', idx > 0);
        s.el.classList.toggle('tok--absurd', idx >= 3);
        if (idx > 0) s.el.title = `sampled “${s.cands[idx]}” (p = ${probs[idx].toFixed(2)}) · greedy: “${s.orig}”`;
        else s.el.removeAttribute('title');
        if (!U.reduced()) {
          s.el.classList.remove('tok--swap');
          void s.el.offsetWidth;
          s.el.classList.add('tok--swap');
        }
      });
      if (changed) U.emit('lh:abstractchange');
      return T;
    }

    reseed(42);
    range.addEventListener('input', () => apply(Number(range.value)));
    // A printed CV should say what is true.
    window.addEventListener('beforeprint', () => apply(0));

    LH.temperature = Object.assign(LH.temperature || {}, {
      set: (t) => apply(Number(t) || 0),
      get: () => current,
      seed(n) {
        reseed(Number(n) >>> 0);
        slots.forEach((s) => { s.idx = -1; });
        return apply(current);
      },
    });
    apply(Number(range.value) || 0);
  }

  LH.temperature = { init };
})(window.LH = window.LH || {});
