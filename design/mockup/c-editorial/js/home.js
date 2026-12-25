import { gsap, ScrollTrigger, reduced, splitChars, afterReveal } from './common.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const hero = $('.hero');
const lines = $$('.headline [data-split]');
const chars = lines.map((l) => [...splitChars(l)]);
const term = $('.term');
const typed = $$('[data-type]', term);
const outs = $$('[data-out]', term);

/* ---------------- typing ---------------- */
function typeLine(el, speed = 0.042) {
  const full = el.textContent;
  const o = { n: 0 };
  el.textContent = '';
  el.style.visibility = 'visible';
  return gsap.to(o, {
    n: full.length, duration: full.length * speed, ease: 'none',
    onUpdate: () => { el.textContent = full.slice(0, Math.round(o.n)); },
  });
}

/* ---------------- hero load sequence ---------------- */
async function intro() {
  const vt = await afterReveal();
  if (vt) await vt.finished.catch(() => {});

  if (reduced) {
    gsap.set([...chars.flat(), '.hero [data-in]'], { opacity: 1 });
    typed.forEach((t) => (t.style.visibility = 'visible'));
    return;
  }

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.set('.masthead', { opacity: 1, '--rule-s': 0 })
    .to('.masthead', { '--rule-s': 1, duration: 1.1, ease: 'power3.inOut' }, 0)
    .from('.masthead > span', { y: 14, opacity: 0, duration: .8, stagger: .08 }, .25);

  chars.forEach((cs, i) => {
    tl.fromTo(cs, { yPercent: 115, rotate: 7, opacity: 1 }, {
      yPercent: 0, rotate: 0, opacity: 1, duration: 1.25, stagger: 0.045,
    }, 0.35 + i * 0.22);
  });
  tl.fromTo('.statement', { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1 }, 1.15)
    .fromTo(term, { opacity: 0, clipPath: 'inset(0 100% 0 0 round 14px)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0 round 14px)', duration: 1.1, ease: 'power4.inOut' }, 1.2)
    .fromTo('.scroll-cue', { opacity: 0 }, { opacity: 1, duration: .8 }, 2.2);

  // terminal: type command, print output, type command, print output
  let at = 2.1;
  typed.forEach((t, i) => {
    const len = t.textContent.length * 0.042;
    tl.add(typeLine(t), at);
    at += len + 0.35;
    if (outs[i]) { tl.fromTo(outs[i], { opacity: 0, x: -6 }, { opacity: 1, x: 0, duration: .35, ease: 'power2.out' }, at); at += 0.55; }
  });
}
intro();

/* ---------------- scroll-scrubbed headline transform ---------------- */
if (!reduced) {
  const mm = gsap.matchMedia();
  const blockChars = $$('.hl-block .ch');
  gsap.set('.hl-block', { '--st': 0 });
  gsap.set('.hl-open', { '--mk': 0 });
  const muted = () => getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
  const build = (pinned) => {
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: pinned
        ? { trigger: hero, start: 'top top+=' + ($('.nav').offsetHeight), end: '+=75%', pin: true, scrub: 0.6, anticipatePin: 1 }
        : { trigger: hero, start: 'top top', end: 'bottom 30%', scrub: 0.6 },
    });
    tl.to('.hl-block', { '--st': 1, duration: 1 }, 0)
      .to(blockChars, { color: muted, yPercent: 8, stagger: .1, duration: .6 }, .25)
      .to('.hl-open', { '--mk': 1, duration: 1, ease: 'power2.inOut' }, .6)
      .to('.hl-open .ch', { color: '#04140C', duration: .4 }, .9)
      .to('.hl-line:first-child .hl-inner', { xPercent: 4, duration: 2 }, 0)
      .to('.hl-line:last-child .hl-inner', { xPercent: -4, duration: 2 }, 0);
    if (pinned) tl.to('.hero-foot', { y: -30, opacity: .55, duration: 1 }, 1.2);
    return tl;
  };
  mm.add('(min-width: 768px) and (min-height: 640px)', () => { build(true); });
  mm.add('(max-width: 767px), (max-height: 639px)', () => { build(false); });
}

/* ---------------- colophon ---------------- */
function countUp(el, from = 0) {
  const to = +el.dataset.count;
  const o = { v: from };
  return gsap.to(o, { v: to, duration: 1.6, ease: 'power3.out', onUpdate: () => { el.textContent = Math.round(o.v); } });
}
if (!reduced) {
  ScrollTrigger.create({
    trigger: '.colophon', start: 'top 70%', once: true,
    onEnter: () => {
      countUp($('.colo-big'));
      $$('.colo-cats .n').forEach((n) => countUp(n));
      gsap.fromTo('.colo-cats .bar i', { scaleX: 0 }, { scaleX: 1, duration: 1.3, ease: 'expo.out', stagger: .06 });
      gsap.fromTo('.colo-years .line', { scaleX: 0 }, { scaleX: 1, duration: 1.4, ease: 'power3.inOut', delay: .3 });
      gsap.fromTo('.colo-tags span', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: .9, ease: 'expo.out', stagger: .035, delay: .4 });
    },
  });
}

/* ---------------- section titles: char rise ---------------- */
if (!reduced) {
  $$('.sec-title').forEach((t) => {
    const cs = splitChars(t);
    gsap.from(cs, { yPercent: 100, opacity: 0, duration: 1, ease: 'expo.out', stagger: .05, scrollTrigger: { trigger: t, start: 'top 85%' } });
  });
  $$('.sec-head').forEach((h) => {
    gsap.fromTo(h, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.2, ease: 'power3.inOut', scrollTrigger: { trigger: h, start: 'top 88%' } });
  });
}

/* ---------------- featured series: pinned horizontal ---------------- */
if (!reduced) {
  const mm = gsap.matchMedia();
  mm.add('(min-width: 1024px)', () => {
    const pin = $('.series-pin');
    const track = $('.series-track');
    const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);
    pin.classList.add('is-pinned');
    const tween = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: {
        trigger: pin, start: () => 'top top+=' + document.querySelector('.nav').offsetHeight, end: () => '+=' + dist(), pin: true, scrub: 0.8,
        invalidateOnRefresh: true, anticipatePin: 1,
        onUpdate: (s) => gsap.set('.series-progress i', { scaleX: s.progress }),
      },
    });
    $$('.feature').forEach((f, i) => {
      const t = splitChars($('.feature-title', f));
      const st = i === 0 ? { trigger: f, start: 'top 75%' } : { trigger: f, containerAnimation: tween, start: 'left 70%' };
      gsap.from(t, { yPercent: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: .06, scrollTrigger: st });
      gsap.fromTo($$('img', f), { scale: 1.25 }, { scale: 1, ease: 'none', scrollTrigger: i === 0 ? { trigger: f, start: 'top bottom', end: 'top top', scrub: true } : { trigger: f, containerAnimation: tween, start: 'left right', end: 'center center', scrub: true } });
    });
    return () => pin.classList.remove('is-pinned');
  });
  mm.add('(max-width: 1023px)', () => {
    $$('.feature').forEach((f) => {
      const t = splitChars($('.feature-title', f));
      gsap.from(t, { yPercent: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: .06, scrollTrigger: { trigger: f, start: 'top 80%' } });
      gsap.from(f, { y: 60, scale: .97, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: f, start: 'top 92%' } });
    });
  });
}

/* ---------------- projects ---------------- */
if (!reduced) {
  ScrollTrigger.batch('.proj-list li', {
    start: 'top 92%', once: true,
    onEnter: (els) => {
      gsap.from(els, { y: 26, opacity: 0, duration: .9, ease: 'expo.out', stagger: .07 });
      els.forEach((li) => { const n = $('[data-count]', li); if (n) countUp(n); });
    },
  });
}

/* ---------------- latest posts ---------------- */
if (!reduced) {
  ScrollTrigger.batch('.latest .card', {
    start: 'top 90%', once: true,
    onEnter: (els) => {
      els.forEach((c, i) => {
        const tl = gsap.timeline({ delay: i * .09 });
        tl.fromTo($('.card-cover', c), { clipPath: 'inset(100% 0 0 0 round 10px)' }, { clipPath: 'inset(0% 0 0 0 round 10px)', duration: 1.1, ease: 'expo.inOut' })
          .fromTo($('.card-cover img', c), { scale: 1.3 }, { scale: 1, duration: 1.5, ease: 'expo.out', clearProps: 'transform' }, 0)
          .from($$('.card-meta, .card-title, .card-desc', c), { y: 18, opacity: 0, duration: .8, ease: 'expo.out', stagger: .06 }, .45);
      });
    },
  });
}

window.addEventListener('load', () => ScrollTrigger.refresh());
document.fonts?.ready.then(() => ScrollTrigger.refresh());
