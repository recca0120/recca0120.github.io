// Blueprint home: the drawings ink themselves in stroke by stroke as they come
// into view (CSS keyframes on pathLength=1 strokes, see design.css .draw/.go),
// the data-flow pulses loop only while their drawing is on screen and the tab
// is visible, and the hero note types out one takeaway after another.
// With `reduced` nothing starts: no pre-states apply (no html.motion), every
// line and label is drawn, and the first note stays put.
import { reduced, $, $$ } from '../lib/motion.js';

export function initHome() {
  const draws = $$('.draw, .draw-css');
  if (reduced || !('IntersectionObserver' in window)) {
    draws.forEach((d) => d.classList.add('go'));
    return;
  }
  const root = document.documentElement;
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    en.target.classList.toggle('off', !en.isIntersecting);
    if (en.isIntersecting) en.target.classList.add('go');
  }), { rootMargin: '0px 0px -12% 0px' });
  draws.forEach((d) => io.observe(d));
  const onVis = () => root.classList.toggle('bp-hidden', document.hidden);
  document.addEventListener('visibilitychange', onVis);
  onVis();
  typeNotes();
}

function typeNotes() {
  const el = $('.hero .note');
  if (!el) return;
  const out = $('.note-text', el);
  const sr = $('.sr-only', el);
  let notes;
  try { notes = JSON.parse(el.dataset.notes); } catch (e) { return; }
  if (!out || !notes || notes.length < 2) return;
  let onScreen = true;
  new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; }).observe(el);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const idle = async () => { while (document.hidden || !onScreen) await wait(600); };
  let i = 0;
  (async () => {
    await wait(3200);
    for (;;) {
      await idle();
      const cur = notes[i];
      for (let n = cur.length; n >= 0; n--) { out.textContent = cur.slice(0, n); await wait(18); }
      i = (i + 1) % notes.length;
      const next = notes[i];
      if (sr) sr.textContent = next;
      await wait(260);
      for (let n = 1; n <= next.length; n++) { out.textContent = next.slice(0, n); await wait(n % 7 === 0 ? 120 : 55); }
      await wait(3600);
    }
  })();
}
