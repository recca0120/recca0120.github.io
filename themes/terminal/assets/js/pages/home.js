// Terminal home: typed hero prompts, typed section commands, reveal-on-scroll,
// the test-runner print-out. The Three.js matrix lives in js/design-home.js
// (its own bundle, loaded by _partials/design/scripts.html).
import { reduced, $, $$, afterReveal } from '../lib/motion.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function typeInto(el, text, speed = 28) {
  return new Promise((done) => {
    const chars = [...text];
    let i = 0;
    el.textContent = '';
    el.style.visibility = 'visible';
    const tick = () => {
      el.textContent = chars.slice(0, ++i).join('');
      if (i < chars.length) setTimeout(tick, speed + Math.random() * speed * 0.8);
      else done();
    };
    tick();
  });
}

export function initHome() {
  const hero = $('.t-hero');
  if (!hero) return;
  if (reduced) return; // static markup already holds every line

  /* ---------- hero terminal: type each line in turn ---------- */
  const lines = $$('[data-line]', hero).map((el) => ({ el, text: el.textContent }));
  lines.forEach(({ el }) => { el.textContent = ''; });
  (async () => {
    const vt = await afterReveal();
    if (vt) await vt.finished.catch(() => {});
    await wait(350);
    for (const { el, text } of lines) {
      await typeInto(el, text, el.dataset.speed ? +el.dataset.speed : 40);
      await wait(320);
    }
  })();

  /* ---------- reveal + typed section commands ---------- */
  const cmds = $$('.t-cmd[data-cmd]');
  cmds.forEach((c) => { $('.typed', c).textContent = ''; });
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      el.classList.add('in');
      if (el.matches('.t-cmd[data-cmd]')) typeInto($('.typed', el), el.dataset.cmd, 22);
      io.unobserve(el);
    }
  }, { rootMargin: '0px 0px -10% 0px' });
  $$('.rv, .t-runner, .t-repos, .t-cmd[data-cmd], .latest .card').forEach((el) => io.observe(el));
}
