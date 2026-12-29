import { mountAurora } from './aurora.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.getElementById('aurora');
if (canvas) mountAurora(canvas, { scale: 0.5, gain: 1.05 });

/* ---- terminal: types a command, then prints testdox-style lines ---- */
const term = document.querySelector('.term');
if (term) {
  const typed = term.querySelector('.t-typed');
  const out = term.querySelector('.t-out');
  const lines = JSON.parse(term.dataset.lines);
  const summary = 'OK（126 篇，2017–2026）';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const type = async (el, text, speed) => {
    for (const ch of text) { el.textContent += ch; await sleep(speed + Math.random() * speed * 0.8); }
  };
  const print = (text, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = text; out.append(p); return p; };

  if (reduce) {
    typed.textContent = typed.dataset.text;
    lines.forEach((l) => print(l));
    print(summary, 't-ok');
  } else {
    (async () => {
      await sleep(700);
      await type(typed, typed.dataset.text, 45);
      await sleep(450);
      for (const l of lines) { const p = print(''); await type(p, l, 28); await sleep(380); }
      await sleep(200);
      print(summary, 't-ok');
    })();
  }

  // gentle 3D tilt that follows the pointer on wide screens
  if (!reduce && matchMedia('(min-width: 1200px) and (pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      term.style.setProperty('--ry', `${-7 + x * 8}deg`);
      term.style.setProperty('--rx', `${3 - y * 6}deg`);
    }, { passive: true });
  }
}

/* ---- count-up for the post total ---- */
const counter = document.querySelector('[data-count]');
if (counter && !reduce) {
  const target = +counter.dataset.count;
  counter.textContent = '0';
  new IntersectionObserver(([e], obs) => {
    if (!e.isIntersecting) return;
    obs.disconnect();
    const t0 = performance.now(), dur = 1400;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      counter.textContent = Math.round(target * (1 - Math.pow(1 - k, 4)));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { threshold: 0.6 }).observe(counter);
}

/* ---- cursor-following glow on post cards ---- */
document.querySelectorAll('.card').forEach((card) => {
  card.addEventListener('pointermove', (e) => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
});
