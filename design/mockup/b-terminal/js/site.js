// Shared behaviour: command palette, reveal-on-scroll, typed prompts,
// topbar state, view-transition name hand-off. Home-only: hero typing + 3D.
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches && !root.classList.contains('force-motion');
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];

/* ---------- topbar ---------- */
const bar = $('.topbar');
const onScroll = () => bar && bar.classList.toggle('is-stuck', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- typed prompt helper ---------- */
function typeInto(el, text, speed = 28) {
  return new Promise((done) => {
    if (reduced) { el.textContent = text; return done(); }
    let i = 0;
    const chars = [...text];
    const tick = () => {
      el.textContent = chars.slice(0, ++i).join('');
      if (i < chars.length) setTimeout(tick, speed + Math.random() * speed * 0.8);
      else done();
    };
    tick();
  });
}

/* ---------- reveal ---------- */
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target;
    el.classList.add('in');
    const typed = el.matches('[data-type]') ? el : null;
    if (typed && !typed.dataset.done) {
      typed.dataset.done = 1;
      const out = $('.typed', typed);
      typeInto(out, typed.dataset.type, 22);
    }
    io.unobserve(el);
  }
}, { rootMargin: '0px 0px -12% 0px' });
$$('.rv, .runner, .repos, [data-type]').forEach((el) => io.observe(el));

/* ---------- command palette ---------- */
const pal = $('#palette');
if (pal) {
  const data = JSON.parse($('#palette-data').textContent);
  const input = $('#pal-q', pal);
  const list = $('#pal-list', pal);
  let items = [], sel = 0;

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hl = (text, q) => {
    if (!q) return esc(text);
    const i = text.toLowerCase().indexOf(q);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  };
  function render() {
    const q = input.value.trim().toLowerCase();
    const jumps = data.jumps.filter((j) => !q || j.t.toLowerCase().includes(q));
    const posts = data.posts.filter((p) => !q || (p.t + ' ' + p.k).toLowerCase().includes(q)).slice(0, 30);
    items = [...jumps, ...posts];
    sel = Math.min(sel, Math.max(0, items.length - 1));
    let html = '';
    let n = 0;
    if (jumps.length) {
      html += '<li class="palette__group" role="presentation">跳到</li>';
      for (const j of jumps) html += `<li class="palette__item" role="option" id="pi-${n}" aria-selected="${n === sel}"><a href="${j.u}"><span class="t">${hl(j.t, q)}</span><span class="m">${j.m}</span></a></li>`, n++;
    }
    if (posts.length) {
      html += `<li class="palette__group" role="presentation">文章（${posts.length}）</li>`;
      for (const p of posts) html += `<li class="palette__item" role="option" id="pi-${n}" aria-selected="${n === sel}" data-slug="${p.s}"><a href="post.html"><span class="t">${hl(p.t, q)}</span><span class="m">${p.d}</span></a></li>`, n++;
    }
    if (!items.length) html = `<li class="palette__empty">grep: 找不到「${esc(input.value)}」，換個關鍵字試試。</li>`;
    list.innerHTML = html;
    input.setAttribute('aria-activedescendant', items.length ? `pi-${sel}` : '');
  }
  function move(d) {
    if (!items.length) return;
    sel = (sel + d + items.length) % items.length;
    $$('.palette__item', list).forEach((li, i) => li.setAttribute('aria-selected', i === sel));
    $(`#pi-${sel}`, list)?.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', `pi-${sel}`);
  }
  const open = () => { if (pal.open) return; sel = 0; input.value = ''; render(); pal.showModal(); input.focus(); };
  const close = () => pal.close();
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); $(`#pi-${sel} a`, list)?.click(); }
  });
  list.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.getAttribute('href').startsWith('#')) close(); });
  pal.addEventListener('click', (e) => { if (e.target === pal) close(); });
  $$('[data-open-palette]').forEach((b) => b.addEventListener('click', open));
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.open ? close() : open(); }
    else if (e.key === '/' && !pal.open && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); open(); }
  });
}

/* ---------- view-transition hand-off ----------
   Only the ai-refactor card owns the cover/title names. Clicking any
   other card strips them so it gets the scanline wipe, not a wrong morph. */
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href="post.html"]');
  if (!a) return;
  const slug = a.closest('[data-slug]')?.dataset.slug || '';
  sessionStorage.setItem('vt-slug', slug);
  if (slug !== 'ai-refactor-table-per-type') {
    $$('[data-vt]').forEach((el) => (el.style.viewTransitionName = 'none'));
  }
});

/* ---------- home: hero ---------- */
const hero = $('.hero');
if (hero) {
  // typed intro in the hero terminal
  const lines = $$('[data-line]', hero);
  (async () => {
    for (const el of lines) {
      await new Promise((r) => setTimeout(r, reduced ? 0 : 380));
      await typeInto(el, el.dataset.line, el.dataset.speed ? +el.dataset.speed : 34);
    }
  })();

  const countEl = $('#t-pass');
  const canvas = $('#matrix');
  const hasGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  if (!reduced && hasGL && canvas) {
    const start = () => import('./hero3d.js').then(({ initMatrix }) => {
      initMatrix(canvas, {
        onCount: (n) => { countEl.textContent = n; },
        onLive: () => hero.classList.add('is-live'),
      });
    }).catch((err) => { console.warn('matrix disabled:', err); countEl.textContent = '303'; });
    ('requestIdleCallback' in window) ? requestIdleCallback(start, { timeout: 600 }) : setTimeout(start, 200);
  } else {
    countEl.textContent = '303';
  }
}
