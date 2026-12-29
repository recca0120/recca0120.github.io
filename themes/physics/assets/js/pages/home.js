// physics home: typing line in the hero, mosaic tiles and year bars stacking in.
// The block playground itself is js/physics.js (its own bundle, home only).
import { gsap, ScrollTrigger, reduced, $, $$ } from '../lib/motion.js';

export function initHome() {
  if (!$('.hero')) return;
  if (reduced) return;

  /* ---------- typing: cycles through the latest titles, the link follows ---------- */
  const out = $('.typing-out');
  if (out) {
    let lines = [], links = [];
    try { lines = JSON.parse(out.dataset.lines || '[]'); links = JSON.parse(out.dataset.links || '[]'); } catch (_) {}
    if (lines.length > 1) {
      let li = 0, ci = [...lines[0]].length, del = true;
      out.classList.add('is-typing');
      const tick = () => {
        const line = [...lines[li]];
        if (del) {
          ci--; out.textContent = line.slice(0, Math.max(ci, 0)).join('');
          if (ci <= 0) { del = false; li = (li + 1) % lines.length; ci = 0; if (links[li]) out.href = links[li]; return setTimeout(tick, 380); }
          return setTimeout(tick, 18);
        }
        ci++; out.textContent = line.slice(0, ci).join('');
        if (ci >= line.length) { del = true; return setTimeout(tick, 3600); }
        setTimeout(tick, 55 + Math.random() * 50);
      };
      setTimeout(tick, 4200);
    }
  }

  /* ---------- mosaic tiles drop in, year bars stack up ---------- */
  const tiles = $$('.tm-cell');
  if (tiles.length) {
    gsap.from(tiles, {
      y: -60, opacity: 0, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.04,
      scrollTrigger: { trigger: '.tm-grid', start: 'top 85%', once: true },
    });
  }
  const bars = $$('.yr-bar');
  if (bars.length) {
    gsap.from(bars, {
      scaleY: 0, transformOrigin: '50% 100%', duration: 0.9, ease: 'bounce.out', stagger: 0.05,
      scrollTrigger: { trigger: '.yr-chart', start: 'top 88%', once: true },
    });
  }
  ScrollTrigger.batch('.sr, .latest .card, .proj-list li', {
    start: 'top 92%', once: true,
    onEnter: (els) => gsap.from(els, { y: 40, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.06 }),
  });
}
