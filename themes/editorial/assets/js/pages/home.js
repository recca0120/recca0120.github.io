// Home: kinetic hero, colophon counters, pinned series, projects, latest posts.
import { gsap, ScrollTrigger, reduced, $, $$, splitChars, afterReveal, navH } from '../lib/motion.js';
import { track, trackOnce } from '../lib/track.js';

export function initHome() {
  trackHome();
  const hero = $('.hero');
  if (!hero) return;
  const lines = $$('.headline [data-split]');
  const chars = lines.map((l) => splitChars(l));
  const term = $('.term');
  const typed = $$('[data-type]', term);
  const outs = $$('[data-out]', term);

  /* ---------- typing ---------- */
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

  /* ---------- load sequence ---------- */
  (async () => {
    const vt = await afterReveal();
    if (vt) await vt.finished.catch(() => {});
    if (reduced) return;

    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    tl.set('.masthead', { opacity: 1, '--rule-s': 0 })
      .to('.masthead', { '--rule-s': 1, duration: 1.1, ease: 'power3.inOut' }, 0)
      .from('.masthead > span', { y: 14, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.25);
    chars.forEach((cs, i) => {
      tl.fromTo(cs, { yPercent: 115, rotate: 7, opacity: 1 }, { yPercent: 0, rotate: 0, opacity: 1, duration: 1.25, stagger: 0.045 }, 0.35 + i * 0.22);
    });
    tl.fromTo(term, { opacity: 0, clipPath: 'inset(0 100% 0 0 round 14px)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0 round 14px)', duration: 1.1, ease: 'power4.inOut' }, 1.2)
      .fromTo('.scroll-cue', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 2.2);
    let at = 2.1;
    typed.forEach((t, i) => {
      const len = t.textContent.length * 0.042;
      tl.add(typeLine(t), at);
      at += len + 0.35;
      if (outs[i]) { tl.fromTo(outs[i], { opacity: 0, x: -6 }, { opacity: 1, x: 0, duration: 0.35, ease: 'power2.out' }, at); at += 0.55; }
    });
  })();

  if (reduced) return;

  /* ---------- scroll-scrubbed headline: strike 擋路, mark 開路 ---------- */
  const blockChars = $$('.hl-block .ch');
  gsap.set('.hl-block', { '--st': 0 });
  gsap.set('.hl-open', { '--mk': 0 });
  const muted = () => getComputedStyle(document.documentElement).getPropertyValue('--muted').trim();
  const build = (pinned) => {
    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: pinned
        ? { trigger: hero, start: () => 'top top+=' + navH(), end: '+=75%', pin: true, scrub: 0.6, anticipatePin: 1 }
        : { trigger: hero, start: 'top top', end: 'bottom 30%', scrub: 0.6 },
    });
    tl.to('.hl-block', { '--st': 1, duration: 1 }, 0)
      .to(blockChars, { color: muted, yPercent: 8, stagger: 0.1, duration: 0.6 }, 0.25)
      .to('.hl-open', { '--mk': 1, duration: 1, ease: 'power2.inOut' }, 0.6)
      .to('.hl-open .ch', { color: '#04140C', duration: 0.4 }, 0.9)
      .to('.hl-line:first-child .hl-inner', { xPercent: 4, duration: 2 }, 0)
      .to('.hl-line:last-child .hl-inner', { xPercent: -4, duration: 2 }, 0);
    if (pinned) tl.to('.hero-foot', { y: -30, opacity: 0.55, duration: 1 }, 1.2);
    return tl;
  };
  const mm = gsap.matchMedia();
  mm.add('(min-width: 768px) and (min-height: 640px)', () => { build(true); });
  mm.add('(max-width: 767px), (max-height: 639px)', () => { build(false); });

  /* ---------- colophon ---------- */
  const countUp = (el) => {
    const to = +el.dataset.count;
    const o = { v: 0 };
    return gsap.to(o, { v: to, duration: 1.6, ease: 'power3.out', onUpdate: () => { el.textContent = Math.round(o.v); } });
  };
  ScrollTrigger.create({
    trigger: '.colophon', start: 'top 70%', once: true,
    onEnter: () => {
      countUp($('.colo-big'));
      $$('.colo-cats .n').forEach(countUp);
      gsap.fromTo('.colo-cats .bar i', { scaleX: 0 }, { scaleX: 1, duration: 1.3, ease: 'expo.out', stagger: 0.06 });
      gsap.fromTo('.colo-years .line', { scaleX: 0 }, { scaleX: 1, duration: 1.4, ease: 'power3.inOut', delay: 0.3 });
      gsap.fromTo('.colo-tags a', { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: 'expo.out', stagger: 0.035, delay: 0.4 });
    },
  });

  /* ---------- featured series: pinned horizontal scroll (>= 1024px) ---------- */
  const pin = $('.series-pin');
  if (pin) {
    const smm = gsap.matchMedia();
    smm.add('(min-width: 1024px)', () => {
      const track = $('.series-track');
      const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);
      pin.classList.add('is-pinned');
      const tween = gsap.to(track, {
        x: () => -dist(), ease: 'none',
        scrollTrigger: {
          trigger: pin, start: () => 'top top+=' + navH(), end: () => '+=' + dist(), pin: true, scrub: 0.8,
          invalidateOnRefresh: true, anticipatePin: 1,
          onUpdate: (s) => gsap.set('.series-progress i', { scaleX: s.progress }),
        },
      });
      $$('.feature').forEach((f, i) => {
        const t = splitChars($('.feature-title', f));
        const st = i === 0 ? { trigger: f, start: 'top 75%' } : { trigger: f, containerAnimation: tween, start: 'left 70%' };
        gsap.from(t, { yPercent: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.06, scrollTrigger: st });
        gsap.fromTo($$('img', f), { scale: 1.25 }, {
          scale: 1, ease: 'none',
          scrollTrigger: i === 0 ? { trigger: f, start: 'top bottom', end: 'top top', scrub: true } : { trigger: f, containerAnimation: tween, start: 'left right', end: 'center center', scrub: true },
        });
      });
      // keyboard users tabbing into an off-screen card: scroll the page to it
      const onFocus = (e) => {
        const f = e.target.closest('.feature');
        if (!f) return;
        const st = tween.scrollTrigger;
        const x = Math.min(dist(), Math.max(0, f.offsetLeft - (window.innerWidth - f.offsetWidth) / 2));
        window.scrollTo(0, st.start + (dist() ? (x / dist()) * (st.end - st.start) : 0));
      };
      track.addEventListener('focusin', onFocus);
      return () => { pin.classList.remove('is-pinned'); track.removeEventListener('focusin', onFocus); };
    });
    smm.add('(max-width: 1023px)', () => {
      $$('.feature').forEach((f) => {
        const t = splitChars($('.feature-title', f));
        gsap.from(t, { yPercent: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.06, scrollTrigger: { trigger: f, start: 'top 80%' } });
        gsap.from(f, { y: 60, scale: 0.97, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: f, start: 'top 92%' } });
      });
    });
  }

  /* ---------- projects ---------- */
  ScrollTrigger.batch('.proj-list li', {
    start: 'top 92%', once: true,
    onEnter: (els) => {
      gsap.from(els, { y: 26, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07 });
      els.forEach((li) => { const n = $('[data-count]', li); if (n) countUp(n); });
    },
  });

  /* ---------- latest posts: cover wipe ---------- */
  ScrollTrigger.batch('.latest .card', {
    start: 'top 90%', once: true,
    onEnter: (els) => {
      els.forEach((c, i) => {
        const tl = gsap.timeline({ delay: i * 0.09 });
        tl.fromTo($$('.card-cover', c), { clipPath: 'inset(100% 0 0 0 round 10px)' }, { clipPath: 'inset(0% 0 0 0 round 10px)', duration: 1.1, ease: 'expo.inOut', clearProps: 'clipPath' })
          .fromTo($$('.card-cover img', c), { scale: 1.3 }, { scale: 1, duration: 1.5, ease: 'expo.out', clearProps: 'transform' }, 0)
          .from($$('.card-meta, .card-title, .card-desc', c), { y: 18, opacity: 0, duration: 0.8, ease: 'expo.out', stagger: 0.06 }, 0.45);
      });
    },
  });
}

/* ---------- GA: how far down the home page readers get, and which section they leave from ---------- */
function trackHome() {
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
    const links = $$('a[href]', sec);
    const url = new URL(a.href, location.href);
    track('select_content', {
      content_type: 'home_link',
      section: sec.dataset.gaSection,
      item_id: url.origin === location.origin ? url.pathname : url.href,
      position: links.indexOf(a) + 1,
    });
  }, true);
}
