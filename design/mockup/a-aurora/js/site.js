// Shared behaviour: nav state, scroll reveal, cross-document view transition wiring.
const root = document.documentElement;
root.classList.add('js');
const KEY = 'aurora-vt';
const MORPH_SLUG = 'ai-refactor-table-per-type';

document.addEventListener('DOMContentLoaded', () => {
/* nav turns into frosted glass once the page scrolls */
const nav = document.querySelector('.nav');
if (nav) {
  const onScroll = () => nav.classList.toggle('is-stuck', scrollY > 24);
  onScroll();
  addEventListener('scroll', onScroll, { passive: true });
}

/* scroll reveal */
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
});

/* ---------- view transitions ---------- */
// Only one element per page may carry a given view-transition-name, so the
// "morph" marker moves to whichever card the reader actually clicked.
const setMorph = (card) => {
  document.querySelectorAll('[data-morph]').forEach((el) => el.removeAttribute('data-morph'));
  if (card && card.dataset.slug === MORPH_SLUG) card.setAttribute('data-morph', '');
};

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  const card = a.closest('[data-card]');
  if (card) setMorph(card);
  const ctx = {
    x: (e.clientX || innerWidth / 2) / innerWidth * 100,
    y: (e.clientY || innerHeight / 2) / innerHeight * 100,
    card: card ? card.id : null,
  };
  sessionStorage.setItem(KEY, JSON.stringify(ctx));
});

addEventListener('pagereveal', (e) => {
  if (!e.viewTransition) return;
  let ctx = {};
  try { ctx = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch {}
  const from = navigation?.activation?.from?.url || '';
  const isHome = !!document.querySelector('.home');
  const back = isHome && /post\.html/.test(from);
  let x = ctx.x ?? 50, y = ctx.y ?? 40;

  if (back) {
    e.viewTransition.types?.add('back');
    const card = ctx.card && document.getElementById(ctx.card);
    if (card) {
      setMorph(card);
      const r = card.getBoundingClientRect();
      x = (r.left + r.width / 2) / innerWidth * 100;
      y = (r.top + Math.min(r.height, 220) / 2) / innerHeight * 100;
    }
  } else {
    e.viewTransition.types?.add('forward');
  }
  root.style.setProperty('--vt-x', x + '%');
  root.style.setProperty('--vt-y', y + '%');
});
