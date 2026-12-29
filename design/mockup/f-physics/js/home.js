import { initPlayground } from './physics.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- typing line
const out = document.querySelector('.typing-out');
if (out && !reduced) {
  const lines = JSON.parse(out.dataset.lines);
  let li = 0, ci = lines[0].length, del = true;
  out.classList.add('is-typing');
  const tick = () => {
    const line = [...lines[li]];
    if (del) {
      ci--; out.textContent = line.slice(0, Math.max(ci, 0)).join('');
      if (ci <= 0) { del = false; li = (li + 1) % lines.length; ci = 0; return setTimeout(tick, 380); }
      return setTimeout(tick, 22);
    }
    ci++; out.textContent = [...lines[li]].slice(0, ci).join('');
    if (ci >= [...lines[li]].length) { del = true; return setTimeout(tick, 3400); }
    setTimeout(tick, 70 + Math.random() * 60);
  };
  setTimeout(tick, 3600);
}

// ---------------------------------------------------------------- category filter
const grid = document.getElementById('pc-grid');
const bar = document.getElementById('filter');
const empty = document.getElementById('filter-empty');
const moreBtn = document.getElementById('more-btn');
const names = {};
document.querySelectorAll('.blk').forEach((b) => { names[b.dataset.cat] = b.querySelector('.blk-name').textContent; });

function applyFilter(cat) {
  let shown = 0;
  grid.querySelectorAll('.pc').forEach((li) => {
    const hit = !cat || li.dataset.cats.split(' ').includes(cat);
    li.hidden = !hit; if (hit) shown++;
  });
  grid.classList.toggle('is-filtered', !!cat);
  bar.hidden = !cat;
  moreBtn.hidden = !!cat || grid.classList.contains('show-all');
  empty.hidden = !cat || shown > 0;
  if (cat) {
    document.getElementById('filter-name').textContent = names[cat] || cat;
    document.getElementById('filter-archive').href = `https://recca0120.github.io/categories/${cat}/`;
  }
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-cat]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const cat = a.dataset.cat;
  applyFilter(cat);
  history.replaceState(null, '', `?cat=${cat}#latest`);
  const go = () => document.getElementById('latest').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  // let the block hop first so the click visibly lands, then travel
  if (a.classList.contains('blk') && !reduced) setTimeout(go, 260); else go();
  document.getElementById('latest-title').setAttribute('tabindex', '-1');
  setTimeout(() => document.getElementById('latest-title').focus({ preventScroll: true }), reduced ? 0 : 700);
});
document.getElementById('filter-clear').addEventListener('click', () => {
  applyFilter(null);
  history.replaceState(null, '', location.pathname + '#latest');
});
moreBtn.addEventListener('click', () => {
  grid.classList.add('show-all');
  moreBtn.setAttribute('aria-expanded', 'true');
  moreBtn.hidden = true;
  grid.querySelector('.pc--more .card-link')?.focus();
});
const initial = new URLSearchParams(location.search).get('cat');
if (initial) applyFilter(initial);

// ---------------------------------------------------------------- playground
const pg = document.getElementById('pg');
if (pg) initPlayground(pg, { reduced });
