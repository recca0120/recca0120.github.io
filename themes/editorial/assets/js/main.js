// Entry point, bundled by Hugo (js.Build) into one fingerprinted file.
import { gsap, ScrollTrigger, reduced, $, $$, splitChars, refreshLater } from './lib/motion.js';
import './lib/chrome.js';
import './lib/search.js';
import './lib/embeds.js';
import { initHome } from './pages/home.js';
import { initPost } from './pages/post.js';
import { trackHome, trackPost } from './lib/track-pages.js';

const body = document.body;
if (body.classList.contains('is-home')) { trackHome(); initHome(); }
if (body.classList.contains('is-post')) { trackPost(); initPost(); }

if (!reduced) {
  /* section heads: rule wipe + title chars rise */
  $$('.sec-title').forEach((t) => {
    gsap.from(splitChars(t), { yPercent: 100, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.05, scrollTrigger: { trigger: t, start: 'top 85%' } });
  });
  $$('.sec-head').forEach((h) => {
    gsap.fromTo(h, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.2, ease: 'power3.inOut', clearProps: 'clipPath', scrollTrigger: { trigger: h, start: 'top 88%' } });
  });

  /* list / page headers */
  const pt = $('.page-head .page-title');
  if (pt) {
    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    tl.fromTo('.page-head', { '--rule-s': 0 }, { '--rule-s': 1, duration: 1.1, ease: 'power3.inOut' }, 0)
      .fromTo(splitChars(pt), { yPercent: 90, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, stagger: 0.03 }, 0.15);
    const rest = $$('.page-head > :not(.page-title)');
    if (rest.length) tl.fromTo(rest, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.06 }, 0.35);
  }
  ScrollTrigger.batch('.post-grid--list .card, .nf-page .card, .site-card, .arch-year, .term-rows li', {
    start: 'top 92%', once: true,
    onEnter: (els) => gsap.from(els, { y: 34, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.06 }),
  });
  if (!body.classList.contains('is-post')) {
    $$('.std-page .prose h2').forEach((h) => {
      gsap.fromTo(h, { '--rule-s': 0 }, { '--rule-s': 1, duration: 1, ease: 'expo.inOut', scrollTrigger: { trigger: h, start: 'top 85%' } });
    });
  }
}

refreshLater();
