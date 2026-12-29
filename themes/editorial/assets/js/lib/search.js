// Full-text search over /index.json (per language). No dependency: substring
// matching works better than fuzzy matching for CJK text, every term must match
// (AND), and title/tag hits rank above body hits.
import { lenis, $, $$ } from './motion.js';
import { track } from './track.js';

const palette = $('#search-palette');
const indexURL = palette?.dataset.index;
const t = (k) => palette?.dataset['t' + k[0].toUpperCase() + k.slice(1)] || '';

let docs = null;
let loading = null;
function loadIndex() {
  if (docs) return Promise.resolve(docs);
  if (!loading) {
    loading = fetch(indexURL, { credentials: 'same-origin' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((list) => (docs = list.map((d) => ({
        ...d,
        _t: d.t.toLowerCase(),
        _g: [...d.c, ...d.g].join(' ').toLowerCase(),
        _s: (d.s || '').toLowerCase(),
        _b: (d.b || '').toLowerCase(),
      }))))
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function count(hay, needle) {
  let n = 0, i = hay.indexOf(needle);
  while (i !== -1 && n < 8) { n++; i = hay.indexOf(needle, i + needle.length); }
  return n;
}

export function query(q, limit = 30) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length || !docs) return [];
  const out = [];
  for (const d of docs) {
    let score = 0, ok = true;
    for (const term of terms) {
      let s = 0;
      if (d._t.includes(term)) s += 12 + (d._t.startsWith(term) ? 4 : 0);
      if (d._g.includes(term)) s += 7;
      if (d._s.includes(term)) s += 3;
      const b = count(d._b, term);
      if (b) s += 1 + b * 0.25;
      if (!s) { ok = false; break; }
      score += s;
    }
    if (ok) out.push({ d, score });
  }
  out.sort((a, b) => b.score - a.score || (a.d.d < b.d.d ? 1 : -1));
  return out.slice(0, limit).map((r) => r.d);
}

function snippet(d, terms) {
  const src = d.b || d.s || '';
  const low = src.toLowerCase();
  let at = -1;
  for (const term of terms) { at = low.indexOf(term); if (at !== -1) break; }
  if (at === -1) return esc(d.s || src.slice(0, 120));
  const start = Math.max(0, at - 36);
  return highlight((start ? '…' : '') + src.slice(start, start + 120) + (start + 120 < src.length ? '…' : ''), terms);
}
function highlight(text, terms) {
  const re = new RegExp(terms.map(reEsc).sort((a, b) => b.length - a.length).join('|'), 'gi');
  let html = '', last = 0;
  text.replace(re, (m, i) => { html += esc(text.slice(last, i)) + '<mark>' + esc(m) + '</mark>'; last = i + m.length; return m; });
  return html + esc(text.slice(last));
}

function render(list, terms, idPrefix, combo) {
  const li = (i) => (combo ? `<li role="option" id="${idPrefix}-${i}" aria-selected="false">` : '<li>');
  return list.map((d, i) => `${li(i)}<a href="${esc(d.u)}"${combo ? ' tabindex="-1"' : ''}>
    <span class="r-meta"><time>${esc(d.d)}</time>${d.c[0] ? `<span>${esc(d.c[0])}</span>` : ''}</span>
    <span class="r-title">${highlight(d.t, terms)}</span>
    <span class="r-snip">${snippet(d, terms)}</span></a></li>`).join('');
}

/** Wire an input + results list + status line. */
function bind({ input, results, status, idPrefix, onQuery, source }) {
  let active = -1, timer = 0, seq = 0, idle = 0, lastQ = '', lastSent = '', lastCount = 0;
  // one `search` per query the reader stopped typing on, not per keystroke
  const sendSearch = () => {
    if (!lastQ || lastQ === lastSent) return;
    lastSent = lastQ;
    track('search', { search_term: lastQ, results: lastCount, source });
  };
  const combo = input.getAttribute('role') === 'combobox';
  const items = () => $$('li', results);
  const setActive = (i) => {
    if (!combo) return;
    const list = items();
    if (!list.length) { active = -1; input.removeAttribute('aria-activedescendant'); return; }
    active = (i + list.length) % list.length;
    list.forEach((li, k) => li.setAttribute('aria-selected', String(k === active)));
    input.setAttribute('aria-activedescendant', list[active].id);
    list[active].scrollIntoView({ block: 'nearest' });
  };
  const run = async () => {
    const q = input.value.trim();
    const my = ++seq;
    onQuery?.(q);
    if (!q) { results.innerHTML = ''; status.textContent = t('hint'); if (combo) input.setAttribute('aria-expanded', 'false'); active = -1; return; }
    if (!docs) status.textContent = t('loading');
    try { await loadIndex(); } catch (_) { status.textContent = t('error'); return; }
    if (my !== seq) return;
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = query(q);
    lastQ = q; lastCount = list.length;
    clearTimeout(idle); idle = setTimeout(sendSearch, 1500);
    results.innerHTML = render(list, terms, idPrefix, combo);
    status.textContent = list.length ? t('count').replace('{n}', list.length) : t('none');
    if (combo) input.setAttribute('aria-expanded', String(list.length > 0));
    active = -1;
    if (list.length) setActive(0);
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 90); });
  input.addEventListener('keydown', (e) => {
    if (!combo) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (e.key === 'Enter') {
      const li = items()[active < 0 ? 0 : active];
      if (li) { e.preventDefault(); picked($('a', li)); location.href = $('a', li).href; }
    }
  });
  const picked = (a) => {
    clearTimeout(idle); sendSearch();
    track('select_content', { content_type: 'search_result', item_id: new URL(a.href).pathname, search_term: lastQ, position: items().indexOf(a.closest('li')) + 1, source });
  };
  results.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) picked(a); });
  results.addEventListener('mousemove', (e) => {
    const li = combo && e.target.closest('li');
    if (li) { const i = items().indexOf(li); if (i !== active) setActive(i); }
  });
  return { run };
}

/* ---------- ⌘K palette ---------- */
if (palette && indexURL && typeof palette.showModal === 'function') {
  const input = $('#palette-input', palette);
  const ctl = bind({ input, results: $('#palette-results', palette), status: $('#palette-status', palette), idPrefix: 'pr', source: 'palette' });
  const open = () => {
    if (palette.open) return;
    palette.showModal();
    track('search_open', { source: 'palette' });
    lenis?.stop();
    document.documentElement.classList.add('palette-open');
    input.select();
    loadIndex().catch(() => {});
  };
  const close = () => palette.open && palette.close();
  palette.addEventListener('close', () => { lenis?.start(); document.documentElement.classList.remove('palette-open'); });
  palette.addEventListener('click', (e) => { if (e.target === palette || e.target.closest('[data-search-close]')) close(); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-search-open]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open();
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette.open ? close() : open(); }
    else if (e.key === '/' && !typing && !palette.open) { e.preventDefault(); open(); }
  });
  void ctl;
}

/* ---------- /search/ page ---------- */
const form = $('[data-search-page]');
if (form && indexURL) {
  const input = $('input', form);
  let urlTimer = 0;
  const ctl = bind({
    input, results: $('#search-page-results'), status: $('#search-page-status'), idPrefix: 'sr', source: 'page',
    // the address follows the query once typing pauses: GA can count a history change as a page view
    onQuery: (q) => { clearTimeout(urlTimer); urlTimer = setTimeout(() => { const u = new URL(location.href); q ? u.searchParams.set('q', q) : u.searchParams.delete('q'); history.replaceState(null, '', u); }, 1000); },
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); ctl.run(); });
  const q = new URLSearchParams(location.search).get('q');
  if (q) { input.value = q; ctl.run(); }
  input.focus({ preventScroll: true });
}
