// Loaded synchronously in <head>: cross-document view transition wiring.
// The post page carries static names (CSS); on the home page the names move to whichever card was clicked.
(function () {
  document.documentElement.classList.add('js');
  var isPost = /post\.html$/.test(location.pathname);
  var KEY = 'f-vt-card';

  function cards() { return document.querySelectorAll('.card-link'); }
  function clearNames() {
    document.querySelectorAll('.vt-cover, .vt-title').forEach(function (el) {
      if (!el.closest('.post-page .group')) el.style.viewTransitionName = '';
    });
  }
  function inView(el) {
    var r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }
  function name(card) {
    if (!card) return;
    var c = card.querySelector('.vt-cover'), t = card.querySelector('.vt-title');
    if (c && inView(c)) c.style.viewTransitionName = 'vt-cover';
    if (t && inView(t)) t.style.viewTransitionName = 'vt-title';
  }
  function cardAt(i) {
    var list = cards();
    if (i != null && list[i]) return list[i];
    return document.querySelector('.card-link[data-slug="ai-refactor-table-per-type"]');
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.card-link');
    if (!a) return;
    sessionStorage.setItem(KEY, Array.prototype.indexOf.call(cards(), a));
  }, true);

  // old document: about to be swapped out
  addEventListener('pageswap', function (e) {
    if (!e.viewTransition || isPost) return;
    var to = e.activation && e.activation.entry && e.activation.entry.url || '';
    if (!/post\.html/.test(to)) return;
    clearNames();
    name(cardAt(sessionStorage.getItem(KEY)));
  });

  // new document: first frame
  addEventListener('pagereveal', function (e) {
    if (!e.viewTransition) return;
    var act = window.navigation && navigation.activation;
    var from = act && act.from ? act.from.url : '';
    var back = false;
    if (act && act.navigationType === 'traverse' && act.from && act.entry) back = act.entry.index < act.from.index;
    if (!isPost && /post\.html/.test(from)) back = true;
    var root = document.documentElement;
    if (back) root.classList.add('vt-back');
    if (!isPost && /post\.html/.test(from)) name(cardAt(sessionStorage.getItem(KEY)));
    e.viewTransition.finished.finally(function () {
      root.classList.remove('vt-back');
      if (!isPost) clearNames();
    });
  });
})();
