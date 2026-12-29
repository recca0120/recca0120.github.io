// GA events tied to page structure, kept out of pages/*.js so a design layer can
// replace those (its own motion) without losing the tracking. Selectors are the
// contract in DESIGN-LAYERS.md: `main section` (home), `.post .prose`, `.toc a`.
import { track, trackOnce } from './track.js';

const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- home: how far down readers get, and which section they leave from ---------- */
export function trackHome() {
  const sections = $$('main section');
  const name = (sec) => sec.id || [...sec.classList].find((c) => c !== 'sec' && c !== 'wrap') || 'unknown';
  sections.forEach((sec, i) => { sec.dataset.gaSection = name(sec); sec.dataset.gaIndex = i + 1; });
  // a section counts as seen once its top passes 60% of the viewport (the hero is seen on load)
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    const sec = e.target;
    io.unobserve(sec);
    trackOnce('sec:' + sec.dataset.gaSection, 'section_view', { section: sec.dataset.gaSection, section_index: +sec.dataset.gaIndex });
  }), { rootMargin: '0px 0px -40% 0px' });
  sections.forEach((sec) => io.observe(sec));

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    const sec = a?.closest('[data-ga-section]');
    if (!sec) return;
    const url = new URL(a.href, location.href);
    track('select_content', {
      content_type: 'home_link',
      section: sec.dataset.gaSection,
      item_id: url.origin === location.origin ? url.pathname : url.href,
      position: $$('a[href]', sec).indexOf(a) + 1,
    });
  }, true);
}

/* ---------- article: reading progress of the body, TOC use ---------- */
export function trackPost() {
  const prose = document.querySelector('.post .prose');
  if (!prose) return;
  // GA's own scroll event only fires at 90% of the whole page; this is the article body
  const marks = [25, 50, 75, 100];
  const check = () => {
    const r = prose.getBoundingClientRect();
    const done = r.bottom <= innerHeight + 2 ? 100 : ((innerHeight * 0.7 - r.top) / Math.max(1, r.height)) * 100;
    for (const p of marks) if (done >= p - 0.5) trackOnce('read' + p, 'read_progress', { percent: p });
  };
  addEventListener('scroll', check, { passive: true });
  check();

  document.addEventListener('click', (e) => {
    const a = e.target.closest('.toc a');
    if (a) track('toc_click', { heading: a.textContent.trim().slice(0, 100) });
  }, true);
}
