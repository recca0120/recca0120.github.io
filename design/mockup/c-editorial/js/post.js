import { gsap, ScrollTrigger, reduced, splitChars, scrollToTarget, afterReveal } from './common.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const prose = $('.prose');
const details = $('.toc details');
const pct = $('.toc .pct');
const wide = matchMedia('(min-width: 1280px)');

/* ---------- TOC open state: always open on wide screens ---------- */
const syncToc = () => { if (wide.matches) details.open = true; };
syncToc();
wide.addEventListener('change', syncToc);

/* ---------- TOC links: smooth scroll that keeps anchors working ---------- */
$$('.toc a').forEach((a) => {
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const id = decodeURIComponent(a.hash.slice(1));
    scrollToTarget(document.getElementById(id), a.hash);
    if (!wide.matches) details.open = false;
  });
});

/* ---------- entrance ---------- */
async function intro() {
  const vt = await afterReveal();
  if (reduced) return;
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  if (!vt) {
    // direct load: cover opens, headline assembles
    const chars = splitChars($('.post-title'));
    gsap.set('.post-title', { opacity: 1 });
    tl.fromTo('.post-cover', { clipPath: 'inset(0 0 100% 0 round 14px)' }, { clipPath: 'inset(0 0 0% 0 round 14px)', duration: 1.3, ease: 'expo.inOut' }, 0)
      .fromTo('.post-cover img', { scale: 1.25 }, { scale: 1, duration: 1.8 }, 0)
      .fromTo(chars, { yPercent: 70, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, stagger: 0.018 }, .45);
  } else {
    await vt.finished.catch(() => {});
  }
  tl.fromTo('.post-head [data-in]', { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: .09 }, vt ? 0 : .7)
    .fromTo('.toc', { opacity: 0, x: wide.matches ? 24 : 0, y: wide.matches ? 0 : 16 }, { opacity: 1, x: 0, y: 0, duration: 1 }, '<.1');
}
intro();

/* ---------- reading progress (nav bar + TOC %) ---------- */
ScrollTrigger.create({
  trigger: prose, start: 'top 30%', end: 'bottom bottom',
  onUpdate: (s) => {
    gsap.set('.progress', { scaleX: s.progress });
    pct.textContent = Math.round(s.progress * 100) + '%';
  },
});

/* ---------- TOC active heading + sliding indicator ---------- */
const links = $$('.toc a');
const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean);
const ind = $('.toc-ind');
const tocNav = $('.toc nav');
let current = -1;
function activate(i) {
  if (i === current) return;
  current = i;
  links.forEach((a, k) => a.classList.toggle('is-active', k === i));
  if (i < 0) { gsap.to(ind, { height: 0, duration: .3 }); return; }
  const a = links[i];
  const top = a.getBoundingClientRect().top - tocNav.getBoundingClientRect().top;
  gsap.to(ind, { y: top, height: a.offsetHeight, duration: reduced ? 0 : .55, ease: 'expo.out' });
  if (wide.matches) {
    const box = $('.toc-sticky');
    const at = a.offsetTop;
    if (at < box.scrollTop + 40 || at > box.scrollTop + box.clientHeight - 80) box.scrollTo({ top: at - box.clientHeight / 3, behavior: reduced ? 'auto' : 'smooth' });
  }
}
heads.forEach((h, i) => {
  ScrollTrigger.create({
    trigger: h, start: 'top 40%',
    endTrigger: heads[i + 1] || prose, end: heads[i + 1] ? 'top 40%' : 'bottom 40%',
    onToggle: (s) => { if (s.isActive) activate(i); else if (i === 0 && s.direction < 0) activate(-1); },
  });
});
details.addEventListener('toggle', () => { const i = current; current = -2; activate(i); });

/* ---------- prose motion: tasteful, never on body paragraphs ---------- */
if (!reduced) {
  $$('.prose h2').forEach((h) => {
    gsap.fromTo(h, { '--rule-s': 0 }, { '--rule-s': 1, duration: 1, ease: 'expo.inOut', scrollTrigger: { trigger: h, start: 'top 85%' } });
  });
  $$('.prose [data-reveal]').forEach((el) => {
    gsap.from(el, { y: 32, opacity: 0, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } });
  });
  ScrollTrigger.batch('.post-end .card', {
    start: 'top 90%', once: true,
    onEnter: (els) => gsap.from(els, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: .1 }),
  });
  // cover drifts slightly as the header scrolls away
  gsap.to('.post-cover img', { yPercent: 12, ease: 'none', scrollTrigger: { trigger: '.post-cover', start: 'top top', end: 'bottom top', scrub: true } });
}

window.addEventListener('load', () => ScrollTrigger.refresh());
document.fonts?.ready.then(() => ScrollTrigger.refresh());
