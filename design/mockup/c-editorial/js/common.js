import { gsap } from 'https://cdn.jsdelivr.net/npm/gsap@3/+esm';
import { ScrollTrigger } from 'https://cdn.jsdelivr.net/npm/gsap@3/ScrollTrigger/+esm';
import Lenis from 'https://cdn.jsdelivr.net/npm/lenis@1/+esm';

gsap.registerPlugin(ScrollTrigger);
window.__motion = true;

export { gsap, ScrollTrigger };
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;

/* ---------- smooth scroll (off for reduced motion) ---------- */
export let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 1, anchors: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

const navH = () => document.querySelector('.nav')?.offsetHeight || 64;

/** Scroll to an in-page target without breaking anchors (hash + focus kept in sync). */
export function scrollToTarget(el, hash) {
  if (!el) return;
  const offset = -(navH() + 24);
  const done = () => {
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  };
  if (hash) history.pushState(null, '', hash);
  if (lenis) lenis.scrollTo(el, { offset, duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), onComplete: done });
  else { window.scrollTo({ top: el.getBoundingClientRect().top + scrollY + offset, behavior: 'auto' }); done(); }
}

/* same-page hash links (nav + footer) */
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('a[href*="#"]');
  if (!a || ev.defaultPrevented || ev.metaKey || ev.ctrlKey) return;
  const url = new URL(a.href, location.href);
  if (url.pathname !== location.pathname) return;
  const target = url.hash === '#top' ? document.body : document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (!target) return;
  ev.preventDefault();
  scrollToTarget(target, url.hash);
});

/* ---------- theme ---------- */
const btn = document.querySelector('.theme-btn');
if (btn) {
  const sync = () => btn.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
  sync();
  btn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => { root.dataset.theme = next; try { localStorage.setItem('c-theme', next); } catch (_) {} sync(); };
    if (document.startViewTransition && !reduced) {
      const r = btn.getBoundingClientRect();
      root.style.setProperty('--tx', `${r.left + r.width / 2}px`);
      root.style.setProperty('--ty', `${r.top + r.height / 2}px`);
      root.classList.add('theme-vt');
      document.startViewTransition(apply).finished.finally(() => root.classList.remove('theme-vt'));
    } else apply();
  });
}

/* ---------- nav border on scroll ---------- */
const nav = document.querySelector('.nav');
ScrollTrigger.create({ start: 8, end: 'max', onToggle: (s) => nav?.classList.toggle('is-scrolled', s.isActive) });

/* ---------- char split (text nodes only; decorative children kept) ---------- */
export function splitChars(el) {
  if (el.dataset.splitDone) return el.querySelectorAll('.ch');
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const c of n.textContent) {
          if (c === ' ' || c === '\n') { frag.append(c); continue; }
          const s = document.createElement('span');
          s.className = 'ch';
          s.textContent = c;
          frag.append(s);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.matches('.marker, .strike')) walk(n);
    });
  };
  walk(el);
  el.dataset.splitDone = '1';
  return el.querySelectorAll('.ch');
}

/* ---------- View Transition: morph the clicked ai-refactor card into the post hero ---------- */
const MORPH = 'ai-refactor-table-per-type';
document.addEventListener('click', (ev) => {
  const a = ev.target.closest(`a[data-slug="${MORPH}"]`);
  if (!a) return;
  document.querySelectorAll('[style*="view-transition-name"]').forEach((n) => n.style.viewTransitionName = '');
  const img = a.querySelector('img');
  const title = a.querySelector('h3, h4, h5');
  if (img) img.style.viewTransitionName = 'cover-ai-refactor';
  if (title) title.style.viewTransitionName = 'title-ai-refactor';
}, true);

/* footer wordmark */
const big = document.querySelector('.foot-big');
if (big) {
  const chars = splitChars(big);
  if (!reduced) {
    gsap.from(chars, {
      yPercent: 105, rotate: 6, ease: 'none', stagger: 0.04,
      scrollTrigger: { trigger: '.site-foot', start: 'top 95%', end: 'top 35%', scrub: 0.8 },
    });
  }
}

/** Wait one frame so `pagereveal` (and window.__vt) has fired before deciding on entrances. */
export const afterReveal = () => new Promise((r) => requestAnimationFrame(() => r(window.__vt || null)));
