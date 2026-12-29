// Motion core: GSAP + ScrollTrigger + Lenis (vendored, bundled by Hugo's js.Build).
import { gsap } from '../../vendor/gsap/gsap.min.js';
import { ScrollTrigger } from '../../vendor/gsap/ScrollTrigger.min.js';
import Lenis from '../../vendor/lenis/lenis.mjs';

gsap.registerPlugin(ScrollTrigger);
window.__motion = true;

export { gsap, ScrollTrigger };
// set by the inline head script: true only when the reader opted out of motion
export const reduced = !!window.__reduced;
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- smooth scroll (off for reduced motion) ---------- */
export let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 1, anchors: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

export const navH = () => $('.nav')?.offsetHeight || 64;

/** Scroll to an in-page target, keeping the hash and focus in sync. */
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

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

/** Split text nodes into .ch spans (decorative children such as .marker/.strike are kept). */
export function splitChars(el) {
  if (!el) return [];
  if (el.dataset.splitDone) return $$('.ch', el);
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        // Latin words go in a no-wrap .w span so a line can't break between their letters ("R / ust")
        const frag = document.createDocumentFragment();
        let word = null;
        for (const c of n.textContent) {
          if (c === ' ' || c === '\n') { word = null; frag.append(c); continue; }
          const s = document.createElement('span');
          s.className = 'ch';
          s.textContent = c;
          if (CJK.test(c)) { word = null; frag.append(s); continue; }
          if (!word) { word = document.createElement('span'); word.className = 'w'; frag.append(word); }
          word.append(s);
        }
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.matches('.marker, .strike, sup')) walk(n);
    });
  };
  walk(el);
  el.dataset.splitDone = '1';
  return $$('.ch', el);
}

/** Resolve after `pagereveal` has had a chance to set window.__vt. */
export const afterReveal = () => new Promise((r) => requestAnimationFrame(() => r(window.__vt || null)));

/** Refresh trigger positions once fonts/images have settled. */
export function refreshLater() {
  window.addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}
