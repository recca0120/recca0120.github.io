// Post: drafting-scale progress, TOC active marker, headings ruled in as they arrive.
(() => {
  const prose = document.getElementById('prose');
  const scale = document.querySelector('.scale');
  const pct = scale.querySelector('.scale-pct');
  const motion = document.documentElement.classList.contains('motion');

  let ticking = false;
  const update = () => {
    ticking = false;
    const r = prose.getBoundingClientRect();
    const total = r.height - innerHeight * 0.6;
    const p = Math.min(1, Math.max(0, (-r.top + innerHeight * 0.25) / total));
    scale.style.setProperty('--p', p.toFixed(4));
    pct.textContent = Math.round(p * 100) + '%';
    scale.classList.toggle('active', p > 0.005);
    scale.classList.toggle('near-end', p > 0.9);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();

  // headings: ruling line draws when the heading enters
  const heads = [...prose.querySelectorAll('h2, h3')];
  if (motion && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }), { rootMargin: '0px 0px -10% 0px' });
    heads.forEach((h) => { if (h.tagName === 'H2') { h.classList.add('rule'); io.observe(h); } });
  }

  // TOC active marker
  const side = document.querySelector('.toc-side');
  const marker = side && side.querySelector('.toc-marker');
  const links = side ? [...side.querySelectorAll('a[href^="#"]')].filter((a) => a.closest('li')) : [];
  const byId = new Map(links.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
  let active = null;
  const setActive = (a) => {
    if (!a || a === active) return;
    if (active) active.removeAttribute('aria-current');
    active = a; a.setAttribute('aria-current', 'true');
    marker.style.height = a.offsetHeight + 'px';
    marker.style.transform = `translateY(${a.offsetTop}px)`;
  };
  if (side && side.offsetParent !== null) {
    const pick = () => {
      let cur = heads[0];
      for (const h of heads) { if (h.getBoundingClientRect().top < innerHeight * 0.3) cur = h; else break; }
      setActive(byId.get(cur.id));
    };
    addEventListener('scroll', () => requestAnimationFrame(pick), { passive: true });
    pick();
  }

  // Inline TOC (< 1280): close after jumping so the reader lands on text.
  const inline = document.querySelector('.toc-inline');
  if (inline) inline.addEventListener('click', (ev) => { if (ev.target.closest('a')) inline.open = false; });
})();
