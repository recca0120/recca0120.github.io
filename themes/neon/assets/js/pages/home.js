// Home (neon): the signs power on one by one (the second sign buzzes on and keeps
// one loose tube), the LED ticker types the latest titles, the alley signs light
// up as they scroll in. The rain itself is js/neon-street.js (its own bundle).
// Reduced motion: nothing here runs; every sign is simply lit, the ticker static.
import { reduced, $, $$ } from '../lib/motion.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// seq: alternating durations, starting with "on"; ends lit
function stutter(el, seq) {
  let p = Promise.resolve();
  seq.forEach((ms, i) => {
    p = p.then(() => { el.classList.toggle('is-off', i % 2 === 1); return wait(ms); });
  });
  return p.then(() => el.classList.remove('is-off'));
}

export function initHome() {
  const hero = $('.hero');
  if (!hero) return;
  const root = document.documentElement;
  const signs = $$('[data-sign]', hero);
  if (reduced) { root.classList.add('neon-boot'); return; }

  /* ---------- power-on sequence ---------- */
  signs.forEach((s) => s.classList.add('is-off'));
  root.classList.add('neon-boot');
  const main = signs[0];
  const buzz = $('.is-buzz', hero);
  const rest = signs.filter((s) => s !== main && s !== buzz);

  (async () => {
    const vt = window.__vt;
    if (vt) await vt.finished.catch(() => {});
    await wait(250);
    await stutter(main, [60, 90, 40, 180, 70, 60]);
    rest.forEach((s, i) => setTimeout(() => stutter(s, [50, 70, 30]), i * 220));
    await wait(900);
    if (buzz) await stutter(buzz, [40, 300, 30, 120, 25, 40, 30, 600, 50, 90, 400]);
    loose();
  })();

  // one tube on the buzzing sign never quite settles; now and then another sign blinks
  function loose() {
    const chars = buzz ? $$('.sign-v > span', buzz) : [];
    const c = chars[chars.length - 2] || chars[0];
    if (c) {
      (function tick() {
        if (!document.hidden) stutter(c, [40, 60, 30, 110]);
        setTimeout(tick, 2600 + Math.random() * 5200);
      })();
    }
    (function amb() {
      const s = signs[(Math.random() * signs.length) | 0];
      if (!document.hidden && s && s !== main) stutter(s, [30, 50, 20]);
      setTimeout(amb, 7000 + Math.random() * 9000);
    })();
  }

  /* ---------- LED ticker ---------- */
  const tk = $('.ticker');
  if (tk) {
    let lines = [];
    try { lines = JSON.parse(tk.dataset.lines || '[]'); } catch (_) {}
    const live = $('.ticker-live', tk);
    if (lines.length && live) {
      let li = 0;
      live.textContent = '';
      tk.classList.add('is-typing');
      const type = () => {
        const s = lines[li];
        let i = 0;
        const step = () => {
          if (document.hidden) { setTimeout(step, 400); return; }
          live.textContent = s.slice(0, ++i);
          if (i < s.length) { setTimeout(step, 60 + Math.random() * 50); return; }
          setTimeout(() => {
            live.classList.add('is-wipe');
            setTimeout(() => { live.classList.remove('is-wipe'); live.textContent = ''; li = (li + 1) % lines.length; type(); }, 420);
          }, 2800);
        };
        step();
      };
      type();
    }
  }

  /* ---------- alley signs: power on when they scroll into view ---------- */
  const alley = $$('.alley-sign');
  alley.forEach((a) => a.classList.add('is-off'));
  const io = new IntersectionObserver((en) => {
    en.forEach((x) => {
      if (!x.isIntersecting) return;
      io.unobserve(x.target);
      const i = alley.indexOf(x.target);
      setTimeout(() => stutter(x.target, [40, 70, 30]), (i % 12) * 90);
    });
  }, { threshold: 0.4 });
  alley.forEach((a) => io.observe(a));
}
