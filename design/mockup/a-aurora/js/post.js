import { mountAurora } from './aurora.js';

const canvas = document.getElementById('aurora');
if (canvas) mountAurora(canvas, { scale: 0.4, gain: 0.9, shift: 0.42 });

/* reading progress fallback when scroll-driven animations are unsupported */
const bar = document.querySelector('.progress span');
const scrollDriven = CSS.supports('animation-timeline: scroll()');

/* scroll spy: active heading = last h2/h3 whose top passed 30% of the viewport */
const heads = [...document.querySelectorAll('.prose h2[id], .prose h3[id]')].filter((h) => !h.closest('.post-foot'));
const links = new Map();
document.querySelectorAll('.toc-list a').forEach((a) => {
  const id = a.dataset.id;
  if (!links.has(id)) links.set(id, []);
  links.get(id).push(a);
});
const sideToc = document.querySelector('.toc');
const ink = document.querySelector('.toc-ink');
let current = null;

const parentH2 = (h) => {
  if (h.tagName === 'H2') return h;
  let i = heads.indexOf(h);
  while (i-- > 0) if (heads[i].tagName === 'H2') return heads[i];
  return null;
};

const activate = (h) => {
  if (h === current) return;
  current = h;
  document.querySelectorAll('.toc-list a.is-active, .toc-list a.is-parent').forEach((a) => a.classList.remove('is-active', 'is-parent'));
  heads.forEach((x) => x.classList.remove('is-active'));
  if (!h) { if (ink) ink.style.setProperty('--th', '0px'); return; }
  const p = parentH2(h);
  if (p) {
    p.classList.add('is-active');
    if (p !== h) (links.get(p.id) || []).forEach((a) => a.classList.add('is-parent'));
  }
  (links.get(h.id) || []).forEach((a) => a.classList.add('is-active'));
  const sideLink = sideToc && sideToc.querySelector(`a[data-id="${CSS.escape(h.id)}"]`);
  if (sideLink && ink && sideToc.offsetParent) {
    const tr = sideToc.getBoundingClientRect(), lr = sideLink.getBoundingClientRect();
    ink.style.setProperty('--ty', `${lr.top - tr.top + sideToc.scrollTop}px`);
    ink.style.setProperty('--th', `${lr.height}px`);
    // keep the active entry visible inside a long TOC
    if (lr.top < tr.top + 40 || lr.bottom > tr.bottom - 40) sideToc.scrollTo({ top: sideLink.offsetTop - tr.height / 2, behavior: 'smooth' });
  }
};

let ticking = false;
const onScroll = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const line = innerHeight * 0.3;
    let active = null;
    for (const h of heads) { if (h.getBoundingClientRect().top <= line) active = h; else break; }
    activate(active);
    if (!scrollDriven && bar) {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max) : 0);
    }
  });
};
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { current = null; onScroll(); });
onScroll();

/* collapse the inline TOC after jumping */
const inline = document.querySelector('.toc-inline');
inline?.addEventListener('click', (e) => { if (e.target.closest('a')) inline.open = false; });

/* copy buttons on code blocks */
document.querySelectorAll('.prose .highlight').forEach((block) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'copy';
  btn.textContent = '複製';
  btn.addEventListener('click', async () => {
    const code = block.querySelector('.lntd:last-child code') || block.querySelector('code');
    try {
      await navigator.clipboard.writeText(code.innerText.replace(/\n$/, ''));
      btn.textContent = '已複製';
      btn.classList.add('done');
      setTimeout(() => { btn.textContent = '複製'; btn.classList.remove('done'); }, 1600);
    } catch { btn.textContent = '無法複製'; }
  });
  block.append(btn);
});
