// Site chrome: nav, theme toggle, menu, hash links, view-transition hand-off,
// footer wordmark, copy buttons.
import { gsap, ScrollTrigger, reduced, lenis, $, $$, scrollToTarget, splitChars } from './motion.js';
import { track } from './track.js';

const root = document.documentElement;

/* ---------- same-page hash links ---------- */
document.addEventListener('click', (ev) => {
  const a = ev.target.closest('a[href*="#"]');
  if (!a || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.shiftKey || a.closest('.toc')) return;
  const url = new URL(a.href, location.href);
  if (url.pathname !== location.pathname || !url.hash) return;
  const target = url.hash === '#top' ? document.body : document.getElementById(decodeURIComponent(url.hash.slice(1)));
  if (!target) return;
  ev.preventDefault();
  scrollToTarget(target, url.hash === '#top' ? location.pathname + location.search : url.hash);
});

/* ---------- theme ---------- */
const media = matchMedia('(prefers-color-scheme: dark)');
const stored = () => { try { return localStorage.getItem('theme'); } catch (_) { return null; } };
const btn = $('.theme-btn');
const syncThemeUI = () => {
  btn?.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
  const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
  $$('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', paper));
};
function applyTheme(next, persist) {
  root.dataset.theme = next;
  if (persist) { try { localStorage.setItem('theme', next); } catch (_) {} }
  syncThemeUI();
  window.dispatchEvent(new CustomEvent('themechange', { detail: next }));
}
syncThemeUI();
btn?.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  track('theme_change', { theme: next });
  if (document.startViewTransition && !reduced) {
    const r = btn.getBoundingClientRect();
    root.style.setProperty('--tx', `${r.left + r.width / 2}px`);
    root.style.setProperty('--ty', `${r.top + r.height / 2}px`);
    root.classList.add('theme-vt');
    document.startViewTransition(() => applyTheme(next, true)).finished.finally(() => root.classList.remove('theme-vt'));
  } else applyTheme(next, true);
});
media.addEventListener('change', (e) => {
  const s = stored();
  if (s !== 'light' && s !== 'dark' && !['light', 'dark'].includes(root.dataset.themeDefault)) applyTheme(e.matches ? 'dark' : 'light', false);
});

/* ---------- motion toggle (opt-out persists in localStorage) ---------- */
const mbtn = $('.motion-btn');
if (mbtn) {
  mbtn.setAttribute('aria-pressed', String(!reduced));
  mbtn.addEventListener('click', () => {
    track('motion_change', { motion: reduced ? 'on' : 'off' });
    try { reduced ? localStorage.removeItem('motion') : localStorage.setItem('motion', 'off'); } catch (_) {}
    const u = new URL(location.href);
    u.searchParams.delete('motion');
    location.replace(u);
  });
}

/* ---------- nav ---------- */
const nav = $('.nav');
ScrollTrigger.create({ start: 8, end: 'max', onToggle: (s) => nav?.classList.toggle('is-scrolled', s.isActive) });

const menu = $('.nav-menu');
if (menu) {
  const summary = $('summary', menu);
  const sync = () => {
    summary.setAttribute('aria-expanded', String(menu.open));
    root.classList.toggle('menu-open', menu.open);
    if (lenis) menu.open ? lenis.stop() : lenis.start();
  };
  sync();
  menu.addEventListener('toggle', sync);
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) menu.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); } });
  matchMedia('(min-width: 900px)').addEventListener('change', (e) => { if (e.matches) menu.open = false; });
}

/* ⌘K on Apple platforms, Ctrl K elsewhere */
if (!/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) $$('[data-kbd]').forEach((k) => (k.textContent = 'Ctrl K'));

/* ---------- view transitions: hand the morph names to the clicked card ---------- */
let lastVtLink = null;
document.addEventListener('click', (e) => { lastVtLink = e.target.closest('a[data-vt]'); }, true);
window.addEventListener('pageswap', (ev) => {
  if (!ev.viewTransition) return;
  const url = ev.activation?.entry?.url;
  if (!url) return;
  const path = new URL(url).pathname;
  let link = lastVtLink && new URL(lastVtLink.href).pathname === path ? lastVtLink : null;
  if (!link) link = $$('a[data-vt]').find((a) => new URL(a.href).pathname === path) || null;
  if (!link) return;
  $$('.post-cover img, .post-title').forEach((n) => (n.style.viewTransitionName = 'none'));
  const img = $('img', link);
  const title = $('[data-vt-title]', link);
  if (img) img.style.viewTransitionName = 'post-cover';
  if (title) title.style.viewTransitionName = 'post-title';
});

/* ---------- footer wordmark ---------- */
const big = $('.foot-big');
if (big) {
  const chars = splitChars(big);
  if (!reduced) {
    gsap.from(chars, {
      yPercent: 105, rotate: 6, ease: 'none', stagger: 0.04,
      // clamp(): on pages too short to scroll that far, the wordmark still finishes at the bottom
      scrollTrigger: { trigger: '.site-foot', start: 'clamp(top 95%)', end: 'clamp(top 35%)', scrub: 0.8 },
    });
  }
}

/* ---------- copy buttons ---------- */
const canCopy = !!navigator.clipboard?.writeText;
function flash(button) {
  const label = button.getAttribute('aria-label');
  button.classList.add('is-done');
  button.setAttribute('aria-label', button.dataset.copied || label);
  setTimeout(() => { button.classList.remove('is-done'); button.setAttribute('aria-label', label); }, 1800);
}
if (canCopy) {
  $$('.code-copy, [data-copy-link]').forEach((b) => (b.hidden = false));
  document.addEventListener('click', async (e) => {
    const code = e.target.closest('.code-copy');
    const link = e.target.closest('[data-copy-link]');
    try {
      if (code) {
        const box = code.closest('.code');
        const el = $('.lntd:last-child code', box) || $('pre code', box) || $('pre', box);
        await navigator.clipboard.writeText(el.textContent.replace(/\n$/, ''));
        flash(code);
        track('copy_code', { language: $('.code-lang', box)?.textContent.trim() || 'none' });
      } else if (link) {
        await navigator.clipboard.writeText(link.dataset.copyLink);
        flash(link);
        track('share', { method: 'copy_link', content_type: 'article', item_id: location.pathname });
      }
    } catch (_) { /* clipboard denied: nothing to do */ }
  });
}
