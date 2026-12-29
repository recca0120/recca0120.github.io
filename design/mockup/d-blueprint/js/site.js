// Shared: drawing trigger + cross-document view transitions.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  // Ink drawings when they come into view (CSS keeps them fully visible when .motion is absent).
  const targets = document.querySelectorAll('.draw, .draw-css');
  if (!root.classList.contains('motion') || !('IntersectionObserver' in window)) {
    targets.forEach((t) => t.classList.add('go'));
  } else {
    const io = new IntersectionObserver((es) => es.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('go'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -12% 0px' });
    targets.forEach((t) => io.observe(t));
  }

  // ---- view transitions ----
  const KEY = 'vt-slug';
  const isPost = (url) => new URL(url, location.href).pathname.endsWith('post.html');
  const clear = () => document.querySelectorAll('.vt-on').forEach((el) => { el.style.viewTransitionName = ''; el.classList.remove('vt-on'); });
  const nameCard = (slug) => {
    clear();
    const card = document.querySelector(`.sheet-card[data-slug="${CSS.escape(slug)}"]`);
    if (!card) return false;
    const img = card.querySelector('.vt-cover');
    const title = card.querySelector('.vt-title');
    img.style.viewTransitionName = 'cover'; title.style.viewTransitionName = 'title';
    img.classList.add('vt-on'); title.classList.add('vt-on');
    return true;
  };

  // Remember which card was clicked; series links / buttons carry data-slug too.
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href]');
    if (!a || !isPost(a.href)) return;
    const holder = a.closest('[data-slug]');
    sessionStorage.setItem(KEY, holder ? holder.dataset.slug : 'ai-refactor-table-per-type');
  });

  const direction = (act) => {
    if (act && act.navigationType === 'traverse' && act.entry && act.from && act.entry.index < act.from.index) return 'back';
    return 'forward';
  };

  addEventListener('pageswap', (ev) => {
    const vt = ev.viewTransition;
    if (!vt) return;
    if (reduce) { vt.skipTransition(); return; }
    vt.types.add(direction(ev.activation));
    // Leaving the home page for the article: the clicked card owns the morph.
    if (document.body.classList.contains('home') && ev.activation && isPost(ev.activation.entry.url)) {
      nameCard(sessionStorage.getItem(KEY) || 'ai-refactor-table-per-type');
    }
  });

  addEventListener('pagereveal', (ev) => {
    const vt = ev.viewTransition;
    if (!vt) return;
    if (reduce) { vt.skipTransition(); return; }
    const act = window.navigation && navigation.activation;
    vt.types.add(direction(act));
    // Coming back to the home page from the article: morph into the card that was opened.
    if (document.body.classList.contains('home') && act && act.from && isPost(act.from.url)) {
      if (nameCard(sessionStorage.getItem(KEY) || 'ai-refactor-table-per-type')) vt.finished.finally(clear);
    }
  });
  // bfcache restore: names must not linger.
  addEventListener('pageshow', (ev) => { if (ev.persisted) clear(); });
})();
