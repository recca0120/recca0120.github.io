// Mermaid (only present on pages with diagrams) and lazy Giscus comments.
// Both follow the light/dark theme live.
import { $, $$, ScrollTrigger } from './motion.js';

const isDark = () => document.documentElement.dataset.theme === 'dark';

/* ---------- Mermaid ---------- */
const mermaidTag = $('#mermaid-js');
if (mermaidTag) {
  const nodes = $$('pre.mermaid');
  nodes.forEach((n) => (n.dataset.src = n.textContent));
  const draw = async () => {
    const m = window.mermaid;
    if (typeof m?.initialize !== 'function') return;
    const cfg = mermaidTag.dataset;
    m.initialize({ startOnLoad: false, theme: isDark() ? cfg.dark : cfg.light, look: cfg.look, securityLevel: cfg.security, fontFamily: 'inherit' });
    nodes.forEach((n) => { n.removeAttribute('data-processed'); n.textContent = n.dataset.src; });
    try { await m.run({ nodes }); } catch (e) { console.warn('mermaid:', e); }
    ScrollTrigger.refresh();
  };
  // main.js runs before the deferred mermaid script, so wait for its load event
  if (typeof window.mermaid?.initialize === 'function') draw();
  else mermaidTag.addEventListener('load', draw, { once: true });
  window.addEventListener('themechange', draw);
}

/* ---------- Giscus ---------- */
const mount = $('[data-giscus]');
if (mount) {
  const theme = () => (isDark() ? mount.dataset.themeDark : mount.dataset.themeLight);
  const load = () => {
    const s = document.createElement('script');
    s.src = 'https://giscus.app/client.js';
    s.async = true;
    s.crossOrigin = 'anonymous';
    const map = {
      repo: 'repo', repoId: 'repo-id', category: 'category', categoryId: 'category-id', mapping: 'mapping',
      strict: 'strict', reactionsEnabled: 'reactions-enabled', emitMetadata: 'emit-metadata',
      inputPosition: 'input-position', lang: 'lang',
    };
    for (const [k, attr] of Object.entries(map)) s.setAttribute('data-' + attr, mount.dataset[k]);
    s.setAttribute('data-theme', theme());
    s.setAttribute('data-loading', 'lazy');
    mount.append(s);
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '800px 0px' });
    io.observe(mount);
  } else load();
  window.addEventListener('themechange', () => {
    $('iframe.giscus-frame')?.contentWindow?.postMessage({ giscus: { setConfig: { theme: theme() } } }, 'https://giscus.app');
  });
}
