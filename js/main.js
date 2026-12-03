/* main.js · entry point.
 *
 * Every module in js/modules/ registers itself on window.LH; this file starts
 * them in order. Each init is isolated: if one module fails, the rest of the
 * page still works (and the error is reported once, with its name).
 * Classic deferred scripts run after parsing, so the DOM is ready here.
 * Each module starts in its own task, in order, so that no single task keeps
 * the main thread (and the first tap or key press) waiting.
 */
(function (LH) {
  'use strict';

  const steps = [
    ['page', LH.page],               // theme, progress, scroll-spy, sidenotes, reveal, copy
    ['portrait', LH.portrait],       // Fig. 0
    ['attention', LH.attention],     // tokenises the abstract (temperature depends on it)
    ['temperature', LH.temperature],
    ['figures', LH.figures],         // Fig. 2, Fig. 3
    ['easter-eggs', LH.eggs],
  ];

  const later = window.scheduler && typeof window.scheduler.postTask === 'function'
    ? (fn) => window.scheduler.postTask(fn, { priority: 'user-visible' })
    : (fn) => setTimeout(fn, 0);

  function start(i) {
    if (i >= steps.length) return;
    const [name, mod] = steps[i];
    if (mod && typeof mod.init === 'function') {
      try {
        mod.init();
      } catch (err) {
        console.error(`[${name}] failed to start:`, err);
      }
    }
    later(() => start(i + 1));
  }
  start(0);

  // Canvas text uses the web fonts: redraw once they have arrived. The font
  // stylesheet loads asynchronously, so 'ready' may resolve before any font
  // was requested; 'loadingdone' catches the faces that arrive later.
  if (document.fonts) {
    let queued = false;
    const redraw = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; LH.util.emit('lh:redraw'); });
    };
    if (document.fonts.ready) document.fonts.ready.then(redraw);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', redraw);
  }
})(window.LH = window.LH || {});
