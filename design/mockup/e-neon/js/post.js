/* Article: active TOC item lights up like a sign; reading progress tube
   (CSS scroll-driven animation where supported, rAF-throttled fallback). */
(function () {
  var heads = [].slice.call(document.querySelectorAll('.prose h2[id], .prose h3[id]'));
  var links = [].slice.call(document.querySelectorAll('.toc-side a[href^="#"], .toc-inline a[href^="#"]'));
  function setActive(id) {
    links.forEach(function (a) {
      var on = decodeURIComponent(a.getAttribute('href').slice(1)) === id;
      a.classList.toggle('is-lit', on);
      if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
  }
  var current = null;
  function pick() {
    var y = 140, id = heads.length ? heads[0].id : null;
    for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top - y <= 0) id = heads[i].id; else break; }
    if (heads.length && heads[0].getBoundingClientRect().top > innerHeight * 0.6) id = null;
    if (id !== current) { current = id; setActive(id); }
  }

  var fill = document.querySelector('.progress-fill');
  var native = CSS.supports && CSS.supports('animation-timeline: scroll()');
  var art = document.querySelector('.post');
  function progress() {
    if (native || !fill) return;
    var r = art.getBoundingClientRect();
    var total = r.height - innerHeight;
    var p = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
    fill.style.transform = 'scaleX(' + p + ')';
  }
  var ticking = false;
  addEventListener('scroll', function () {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () { ticking = false; pick(); progress(); });
  }, { passive: true });
  addEventListener('resize', progress);
  pick(); progress();

  // collapse the inline TOC after choosing a section
  var det = document.querySelector('.toc-inline');
  if (det) det.addEventListener('click', function (e) { if (e.target.closest('a')) det.open = false; });
})();
