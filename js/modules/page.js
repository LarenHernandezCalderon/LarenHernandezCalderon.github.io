/* page.js · page chrome: theme switch, reading progress, running head,
 * scroll-spy, sidenotes, reveal-on-scroll, copy buttons.
 */
(function (LH) {
  'use strict';
  const U = LH.util;
  const root = document.documentElement;
  const THEME_KEY = 'lh-theme';

  /* ── Theme: light / dark, following the OS ───────────────────────── */
  function initTheme() {
    const btn = document.querySelector('.theme-switch');
    let animTimer = 0;

    function apply(theme, opts) {
      const o = Object.assign({ animate: true, store: true }, opts);
      if (o.animate && !U.reduced()) {
        root.classList.add('theme-anim');
        clearTimeout(animTimer);
        animTimer = setTimeout(() => root.classList.remove('theme-anim'), 420);
      }
      root.setAttribute('data-theme', theme);
      if (btn) btn.setAttribute('aria-checked', String(theme === 'dark'));
      if (o.store) {
        try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* private mode */ }
      }
      U.emit('lh:themechange', { theme });
    }

    if (btn) {
      btn.setAttribute('aria-checked', String(root.getAttribute('data-theme') === 'dark'));
      btn.addEventListener('click', () => apply(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));
    }

    // Follow the OS until the visitor makes a choice.
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      let stored = null;
      try { stored = localStorage.getItem(THEME_KEY); } catch (err) { /* ignore */ }
      if (!stored) apply(e.matches ? 'dark' : 'light', { store: false });
    });

    // Print in ink on paper, whatever the screen theme is.
    let beforePrint = null;
    window.addEventListener('beforeprint', () => {
      beforePrint = root.getAttribute('data-theme');
      if (beforePrint !== 'light') apply('light', { animate: false, store: false });
    });
    window.addEventListener('afterprint', () => {
      if (beforePrint && beforePrint !== 'light') apply(beforePrint, { animate: false, store: false });
      beforePrint = null;
    });

    LH.setTheme = (t) => apply(t);
  }

  /* ── Progress bar, running head, scroll-spy ──────────────────────── */
  function initScroll() {
    const bar = document.querySelector('.progress__bar');
    const head = document.querySelector('.runhead');
    const links = Array.from(document.querySelectorAll('.toc-list a'));
    const labels = Array.from(document.querySelectorAll('[data-runhead-sec]'));
    const ids = ['abstract', 'experience', 'education', 'projects', 'contact'];
    const names = {
      abstract: 'Abstract', experience: '1. Experience', education: '2. Education',
      projects: '3. Projects', contact: '4. Contact',
    };
    const sections = ids.map((id) => document.getElementById(id)).filter(Boolean);
    let current = '';
    let ticking = false;

    function setActive(id) {
      if (id === current) return;
      current = id;
      links.forEach((a) => {
        if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
      labels.forEach((el) => { el.textContent = names[id] || ''; });
    }

    function update() {
      ticking = false;
      const max = root.scrollHeight - window.innerHeight;
      const y = window.scrollY;
      if (bar) bar.style.transform = `scaleX(${max > 0 ? U.clamp(y / max, 0, 1) : 0})`;
      if (head) head.classList.toggle('is-stuck', y > 8);

      // Active section: the last one whose top has crossed 35% of the viewport.
      let id = sections.length ? sections[0].id : '';
      const line = window.innerHeight * 0.35;
      for (const s of sections) if (s.getBoundingClientRect().top <= line) id = s.id;
      if (max > 0 && y >= max - 4 && sections.length) id = sections[sections.length - 1].id;
      setActive(id);
    }

    const request = () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    };
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request);
    update();

    // Compact contents dropdown: close on choice, outside click, or Escape.
    const details = document.querySelector('.runhead__toc');
    if (details) {
      details.addEventListener('click', (e) => {
        if (e.target.closest('a')) details.open = false;
      });
      document.addEventListener('pointerdown', (e) => {
        if (details.open && !details.contains(e.target)) details.open = false;
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && details.open) {
          details.open = false;
          details.querySelector('summary').focus();
        }
      });
    }
  }

  /* ── Sidenotes: margin on desktop, fold-out notes on small screens ── */
  function initSidenotes() {
    const wide = window.matchMedia('(min-width: 60em)');
    const refs = Array.from(document.querySelectorAll('.sn__ref'));

    const sync = () => refs.forEach((b) => {
      const sn = b.closest('.sn');
      b.setAttribute('aria-expanded', String(wide.matches || sn.classList.contains('is-open')));
    });

    refs.forEach((b) => b.addEventListener('click', () => {
      const sn = b.closest('.sn');
      if (wide.matches) {
        // Already visible in the margin: point at it.
        const note = sn.querySelector('.sidenote');
        note.classList.remove('is-flash');
        void note.offsetWidth;
        note.classList.add('is-flash');
      } else {
        sn.classList.toggle('is-open');
      }
      sync();
    }));

    wide.addEventListener('change', sync);
    sync();
  }

  /* ── Reveal: a quiet fade-up, once, below the fold only ──────────── */
  function initReveal() {
    const els = Array.from(document.querySelectorAll('.reveal'));
    if (!els.length || U.reduced() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add('is-in');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });

    // Anything already on screen is shown immediately (no flash on reload).
    const vh = window.innerHeight;
    els.forEach((el) => {
      if (el.getBoundingClientRect().top < vh) el.classList.add('is-in');
      else io.observe(el);
    });
    root.classList.add('reveal-ready');
  }

  /* ── Copy buttons ────────────────────────────────────────────────── */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      // file:// and older browsers: fall back to a hidden textarea.
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  function initCopy() {
    document.querySelectorAll('[data-copy], [data-copy-target]').forEach((btn) => {
      const original = btn.textContent;
      btn.addEventListener('click', async () => {
        const target = btn.getAttribute('data-copy-target');
        const text = target ? document.getElementById(target).textContent : btn.getAttribute('data-copy');
        const ok = await copyText(text);
        btn.textContent = ok ? 'copied' : 'press ⌘/Ctrl+C';
        btn.classList.toggle('is-done', ok);
        U.announce(ok ? 'Copied to clipboard' : 'Copy failed');
        setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove('is-done');
        }, 1600);
      });
    });
  }

  LH.page = {
    init() {
      initTheme();
      initScroll();
      initSidenotes();
      initReveal();
      initCopy();
    },
  };
})(window.LH = window.LH || {});
