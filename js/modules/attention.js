/* attention.js · one hand-set attention head over the abstract.
 *
 * Hover (or focus) a word: thin arcs are drawn to the words it attends to,
 * stroke width ∝ weight, and the keys are tinted by weight. Weights are set
 * by hand with some semantic sense. Each row sums to 1: whatever is not
 * listed goes to the first token, the way trained heads park spare attention
 * on an "attention sink".
 *
 * This module also tokenises the abstract; temperature.js reuses the tokens.
 */
(function (LH) {
  'use strict';
  const U = LH.util;
  const NS = 'http://www.w3.org/2000/svg';
  const SINK = 'i';

  /* Query → { key: weight }. Keys are lower-cased word types; repeats are "word@n". */
  const ATTN = {
    "master's": { student: 0.38, intelligence: 0.14, artificial: 0.12, mondragon: 0.1, unibertsitatea: 0.08 },
    student: { "master's": 0.36, mondragon: 0.12, unibertsitatea: 0.12, learning: 0.08, intelligence: 0.06 },
    artificial: { intelligence: 0.52, ai: 0.2, machines: 0.06, learning: 0.05 },
    intelligence: { artificial: 0.48, ai: 0.18, understand: 0.07, learning: 0.06 },
    mondragon: { unibertsitatea: 0.58, "master's": 0.12, student: 0.1 },
    unibertsitatea: { mondragon: 0.55, "master's": 0.12, student: 0.1 },
    ai: { artificial: 0.22, intelligence: 0.22, research: 0.2, intern: 0.1, machines: 0.06 },
    research: { intern: 0.3, ai: 0.22, ikerlan: 0.18, understand: 0.06 },
    intern: { research: 0.32, ikerlan: 0.26, ai: 0.12, student: 0.08 },
    ikerlan: { industrial: 0.24, research: 0.18, intern: 0.18, systems: 0.12, machines: 0.06 },
    teach: { machines: 0.38, learning: 0.2, understand: 0.12, 'self-supervised': 0.08 },
    machines: { teach: 0.26, learning: 0.18, understand: 0.16, industrial: 0.12, systems: 0.1 },
    understand: { machines: 0.22, behave: 0.2, understanding: 0.16, how: 0.1, systems: 0.08 },
    industrial: { systems: 0.42, ikerlan: 0.18, machines: 0.14, behave: 0.1 },
    systems: { industrial: 0.4, behave: 0.2, machines: 0.12, understand: 0.06 },
    behave: { systems: 0.36, industrial: 0.16, understand: 0.16, how: 0.12 },
    'self-supervised': { learning: 0.44, machines: 0.16, teach: 0.1, understand: 0.08, behave: 0.04 },
    learning: { 'self-supervised': 0.46, machines: 0.16, teach: 0.14, intelligence: 0.06 },
    enjoy: { understanding: 0.2, building: 0.2, optimizing: 0.2, algorithms: 0.1 },
    understanding: { understand: 0.26, algorithms: 0.22, building: 0.1, optimizing: 0.1 },
    building: { algorithms: 0.34, optimizing: 0.18, understanding: 0.12, solve: 0.08 },
    optimizing: { algorithms: 0.36, building: 0.16, solve: 0.12, problems: 0.08 },
    algorithms: { optimizing: 0.2, building: 0.18, solve: 0.18, problems: 0.14, understanding: 0.08 },
    solve: { problems: 0.42, algorithms: 0.22, real: 0.12 },
    real: { problems: 0.52, solve: 0.14, industrial: 0.08 },
    problems: { solve: 0.34, real: 0.28, algorithms: 0.14, industrial: 0.06 },
  };

  /* Wrap every word of the paragraph's own text in <span class="tok">,
     skipping sidenotes, citations and buttons. */
  function tokenize(p) {
    const skip = (node) => node.parentElement && node.parentElement.closest('.sn, .cite, button, a');
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    const seen = Object.create(null);
    const toks = [];
    nodes.forEach((node) => {
      const parts = node.nodeValue.split(/([A-Za-zÀ-ɏ’'-]+)/);
      if (parts.length === 1) return;
      const frag = document.createDocumentFragment();
      parts.forEach((part, i) => {
        if (i % 2 === 0) {
          if (part) frag.append(part);
          return;
        }
        const type = part.toLowerCase().replace(/’/g, "'");
        const n = (seen[type] = seen[type] === undefined ? 0 : seen[type] + 1);
        const s = document.createElement('span');
        s.className = 'tok';
        s.textContent = part;
        s.dataset.key = n ? `${type}@${n}` : type;
        frag.append(s);
        toks.push(s);
      });
      node.replaceWith(frag);
    });
    return toks;
  }

  function init() {
    const body = document.querySelector('[data-abstract]');
    if (!body) return;

    const toks = tokenize(body);
    const byKey = new Map(toks.map((t) => [t.dataset.key, t]));
    LH.abstract = { body, toks, byKey };

    const queries = toks.filter((t) => ATTN[t.dataset.key]);
    queries.forEach((t, i) => {
      t.classList.add('tok--q');
      t.tabIndex = i === 0 ? 0 : -1;
      t.setAttribute('aria-describedby', 'attn-help');
    });

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'attn');
    svg.setAttribute('aria-hidden', 'true');
    body.append(svg);

    let active = null;

    function clear() {
      active = null;
      body.querySelectorAll('.is-key, .is-query').forEach((el) => {
        el.classList.remove('is-key', 'is-query');
        el.style.removeProperty('--w');
      });
      while (svg.firstChild) svg.firstChild.remove();
    }

    function anchor(el, base) {
      const r = el.getClientRects()[0] || el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - base.left, y: r.top - base.top + 4 };
    }

    function show(q) {
      if (active === q) return;
      clear();
      active = q;
      const row = ATTN[q.dataset.key];
      if (!row) return;

      let rest = 1;
      const targets = [];
      Object.keys(row).forEach((k) => {
        const el = byKey.get(k);
        if (el && el !== q) {
          targets.push([el, row[k]]);
          rest -= row[k];
        }
      });
      const sink = byKey.get(SINK);
      if (sink && sink !== q && rest > 0.02) targets.push([sink, rest]);
      targets.sort((a, b) => b[1] - a[1]);

      q.classList.add('is-query');
      const base = body.getBoundingClientRect();
      const a = anchor(q, base);
      const animate = !U.reduced();
      const paths = [];

      targets.forEach(([el, w], idx) => {
        el.classList.add('is-key');
        el.style.setProperty('--w', w.toFixed(3));
        const b = anchor(el, base);
        const lift = U.clamp(12 + Math.abs(b.x - a.x) * 0.2 + Math.abs(b.y - a.y) * 0.3, 14, 56);
        const top = Math.min(a.y, b.y) - lift;

        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', `M${a.x.toFixed(1)},${a.y.toFixed(1)} C${a.x.toFixed(1)},${top.toFixed(1)} ${b.x.toFixed(1)},${top.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`);
        path.setAttribute('stroke-width', (0.7 + 3.4 * w).toFixed(2));
        path.setAttribute('stroke-opacity', (0.35 + 0.6 * w).toFixed(2));
        svg.append(path);
        paths.push([path, idx]);

        const dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('cx', b.x.toFixed(1));
        dot.setAttribute('cy', b.y.toFixed(1));
        dot.setAttribute('r', (1.3 + 2 * w).toFixed(2));
        svg.append(dot);

        if (w >= 0.12) {
          const t = document.createElementNS(NS, 'text');
          t.setAttribute('x', (b.x + 5).toFixed(1));
          t.setAttribute('y', (b.y - 5).toFixed(1));
          t.textContent = w.toFixed(2).replace(/^0/, '');
          svg.append(t);
        }
      });

      if (animate) {
        paths.forEach(([p, idx]) => {
          const len = p.getTotalLength();
          p.style.transition = 'none';
          p.style.strokeDasharray = `${len}`;
          p.style.strokeDashoffset = `${len}`;
          p.getBoundingClientRect();
          p.style.transition = '';
          p.style.transitionDelay = `${idx * 25}ms`;
          p.style.strokeDashoffset = '0';
        });
      }
    }

    body.addEventListener('pointerover', (e) => {
      const t = e.target.closest && e.target.closest('.tok--q');
      if (t) show(t);
    });
    body.addEventListener('pointerleave', () => {
      if (!body.contains(document.activeElement)) clear();
    });
    document.addEventListener('pointerdown', (e) => {
      if (active && !body.contains(e.target)) clear();
    });
    body.addEventListener('focusin', (e) => {
      const t = e.target.closest('.tok--q');
      if (t) show(t);
    });
    body.addEventListener('focusout', (e) => {
      if (!e.relatedTarget || !body.contains(e.relatedTarget)) clear();
    });

    // Roving tabindex: one tab stop, arrows move between words.
    body.addEventListener('keydown', (e) => {
      const i = queries.indexOf(e.target);
      if (i < 0) return;
      let next = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % queries.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + queries.length) % queries.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = queries.length - 1;
      else if (e.key === 'Escape') { clear(); return; }
      if (next < 0) return;
      e.preventDefault();
      queries.forEach((t, j) => { t.tabIndex = j === next ? 0 : -1; });
      queries[next].focus();
    });

    // Re-anchor after the text changes (temperature) or reflows.
    const redraw = () => {
      if (!active) return;
      const q = active;
      active = null;
      show(q);
    };
    document.addEventListener('lh:abstractchange', redraw);
    window.addEventListener('resize', () => clear());
  }

  LH.attention = { init };
})(window.LH = window.LH || {});
