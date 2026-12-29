/* Cross-document View Transitions. Loaded synchronously in <head> so the
   pagereveal listener exists before the first render of the incoming page.
   - forward (home -> post): signs power down, the post powers on.
   - back (post -> home): the home page rolls up like a 鐵捲門 (rolling shutter).
   The ai-refactor card's cover + title morph into the post hero + h1. Names are
   put on the clicked card only, and restored onto the same card on the way back. */
(function () {
  var KEY = 'e-neon-card';
  var isPost = /post\.html$/.test(location.pathname);
  if (!isPost && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('boot');

  function card(id) { return id && document.querySelector('[data-card="' + id + '"]'); }
  function name(el) {
    if (!el) return;
    var c = el.querySelector('[data-vt="cover"]');
    var t = el.querySelector('[data-vt="title"]');
    if (c) c.style.viewTransitionName = 'post-cover';
    if (t) t.style.viewTransitionName = 'post-title';
  }
  function clear() {
    document.querySelectorAll('[data-vt]').forEach(function (n) { n.style.viewTransitionName = ''; });
  }

  // home: remember which card was used, and name it just before the old snapshot
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[data-card]');
    if (!a) return;
    try { sessionStorage.setItem(KEY, a.dataset.card); } catch (_) {}
    clear();
    if (a.hasAttribute('data-morph')) name(a);
  });

  addEventListener('pageswap', function (ev) {
    if (!ev.viewTransition) return;
    ev.viewTransition.types.add(isPost ? 'back' : 'forward');
  });

  addEventListener('pagereveal', function (ev) {
    if (!ev.viewTransition) return;
    ev.viewTransition.types.add(isPost ? 'forward' : 'back');
    if (!isPost) {
      var id = null;
      try { id = sessionStorage.getItem(KEY); } catch (_) {}
      var el = card(id);
      if (!el || !el.hasAttribute('data-morph')) el = document.querySelector('[data-card="latest-ai-refactor-table-per-type"]');
      // only morph back if the card is near the viewport; otherwise a plain shutter
      if (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom > -200 && r.top < innerHeight + 200) name(el);
      }
      ev.viewTransition.finished.finally(clear);
    }
  });

  // bfcache restore: drop names left from the forward click
  addEventListener('pageshow', function (ev) { if (ev.persisted && !isPost) setTimeout(clear, 1200); });
})();
