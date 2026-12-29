// Blueprint article (from editorial pages/post.js): the print slides out and develops,
// the title is wiped in, h2 rules ink across (--rule-s), reading progress + TOC marker.
import { gsap, ScrollTrigger, reduced, $, $$, scrollToTarget, afterReveal } from '../lib/motion.js';

export function initPost() {
  const prose = $('.post .prose');
  if (!prose) return;
  const details = $('.toc details');
  const pct = $('.toc .pct');
  const wide = matchMedia('(min-width: 1280px)');

  /* ---------- TOC open state: always open on wide screens ---------- */
  if (details) {
    const syncToc = () => { if (wide.matches) details.open = true; };
    syncToc();
    wide.addEventListener('change', syncToc);
    $$('.toc a').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        scrollToTarget(document.getElementById(decodeURIComponent(a.hash.slice(1))), a.hash);
        if (!wide.matches) details.open = false;
      });
    });
  }

  /* ---------- entrance ---------- */
  (async () => {
    const vt = await afterReveal();
    if (reduced) return;
    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    if (!vt) {
      /* the print slides out of the plan chest left to right, then develops
         from cyanotype to full colour */
      const title = $('.post-title');
      gsap.set(title, { opacity: 1 });
      if ($('.post-cover')) {
        tl.fromTo('.post-cover', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.1, ease: 'power3.inOut' }, 0)
          .fromTo('.post-cover img', { filter: 'grayscale(1) sepia(1) hue-rotate(170deg) saturate(2.2) brightness(.8)' }, { filter: 'grayscale(0) sepia(0) hue-rotate(0deg) saturate(1) brightness(1)', duration: 1.6, ease: 'power2.inOut', clearProps: 'filter' }, 0.7)
          .fromTo('.post-cover .reg', { opacity: 0, scale: 1.6 }, { opacity: 1, scale: 1, duration: 0.6, stagger: 0.12 }, 0.9);
      }
      /* lettered in left to right (a clip, not split chars: keeps Latin words whole when wrapping) */
      tl.fromTo(title, { clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% 0% -10% 0)', duration: 1.2, ease: 'power2.inOut', clearProps: 'clipPath' }, 0.35);
    } else {
      await vt.finished.catch(() => {});
    }
    tl.fromTo('.post-head [data-in]:not(.post-dek)', { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.09 }, vt ? 0 : 0.7);
    if ($('.toc')) tl.fromTo('.toc', { opacity: 0, x: wide.matches ? 24 : 0, y: wide.matches ? 0 : 16 }, { opacity: 1, x: 0, y: 0, duration: 1 }, '<.1');
    if ($('.series-box')) tl.fromTo('.series-box', { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 1 }, '<.1');
  })();

  /* ---------- reading progress (nav bar + TOC %) ---------- */
  const bar = $('.nav .progress');
  ScrollTrigger.create({
    trigger: prose, start: 'top 30%', end: 'bottom bottom',
    onUpdate: (s) => {
      if (bar) bar.style.transform = `scaleX(${s.progress})`;
      if (pct) pct.textContent = Math.round(s.progress * 100) + '%';
    },
  });

  /* ---------- TOC active heading + sliding indicator ---------- */
  if (details) {
    const links = $$('.toc a');
    const heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
    const ind = $('.toc-ind');
    const tocNav = $('.toc-nav');
    const box = $('.toc-sticky');
    let current = -1;
    const activate = (i) => {
      if (i === current) return;
      current = i;
      links.forEach((a, k) => {
        a.classList.toggle('is-active', k === i);
        if (k === i) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
      if (i < 0) { gsap.to(ind, { height: 0, duration: 0.3 }); return; }
      const a = links[i];
      const top = a.getBoundingClientRect().top - tocNav.getBoundingClientRect().top;
      gsap.to(ind, { y: top, height: a.offsetHeight, duration: reduced ? 0 : 0.55, ease: 'expo.out' });
      if (wide.matches && box.scrollHeight > box.clientHeight) {
        const at = a.offsetTop;
        if (at < box.scrollTop + 40 || at > box.scrollTop + box.clientHeight - 80) box.scrollTo({ top: at - box.clientHeight / 3, behavior: reduced ? 'auto' : 'smooth' });
      }
    };
    heads.forEach((h, i) => {
      if (!h) return;
      const next = heads.slice(i + 1).find(Boolean);
      ScrollTrigger.create({
        trigger: h, start: 'top 40%',
        endTrigger: next || prose, end: next ? 'top 40%' : 'bottom 40%',
        onToggle: (s) => { if (s.isActive) activate(i); else if (i === 0 && s.direction < 0) activate(-1); },
      });
    });
    details.addEventListener('toggle', () => { const i = current; current = -2; activate(i); });
  }

  if (reduced) return;

  /* ---------- prose motion: tasteful, never on body paragraphs ---------- */
  $$('.prose h2').forEach((h) => {
    gsap.fromTo(h, { '--rule-s': 0 }, { '--rule-s': 1, duration: 1, ease: 'expo.inOut', scrollTrigger: { trigger: h, start: 'top 85%' } });
  });
  $$('.prose [data-reveal]').forEach((el) => {
    gsap.from(el, { y: 32, opacity: 0, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 92%' } });
  });
  ScrollTrigger.batch('.post-end .card', {
    start: 'top 90%', once: true,
    onEnter: (els) => gsap.from(els, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.1 }),
  });
  if ($('.post-cover img')) {
    gsap.to('.post-cover img', { yPercent: 12, ease: 'none', scrollTrigger: { trigger: '.post-cover', start: 'top top', end: 'bottom top', scrub: true } });
  }
}
