// Article page: reading progress, TOC-as-test-run, lit headings, copy buttons.
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const prose = document.getElementById('prose');
const heads = $$('h2[id], h3[id]', prose);
const tocItems = $$('.toc li');
const tocMItems = $$('.toc-m li');
const bar = document.querySelector('.progress');
const readout = document.getElementById('readout-p');
const passEl = document.getElementById('toc-pass');
const pctEl = document.getElementById('toc-pct');
const h2Count = heads.filter((h) => h.tagName === 'H2').length;

let active = -1;
function update() {
  const top = prose.offsetTop;
  const total = prose.offsetHeight - innerHeight * 0.6;
  const p = Math.min(1, Math.max(0, (scrollY - top + innerHeight * 0.25) / total));
  bar.style.setProperty('--p', p.toFixed(4));
  const pct = Math.round(p * 100) + '%';
  if (readout) readout.textContent = pct;
  if (pctEl) pctEl.textContent = pct;

  const line = innerHeight * 0.32;
  let idx = -1;
  for (let i = 0; i < heads.length; i++) if (heads[i].getBoundingClientRect().top < line) idx = i;
  if (idx === active) return;
  active = idx;
  let passedH2 = 0;
  heads.forEach((h, i) => {
    const state = i < idx ? 'passed' : i === idx ? 'active' : '';
    if (h.tagName === 'H2' && (i < idx || (i === idx && p > 0.98))) passedH2++;
    for (const list of [tocItems, tocMItems]) {
      const li = list[i];
      if (!li) continue;
      li.classList.toggle('passed', state === 'passed');
      li.classList.toggle('active', state === 'active');
      const a = li.querySelector('a');
      if (state === 'active') a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    }
  });
  // light up the heading being read (and its parent H2 when inside an H3)
  heads.forEach((h) => h.classList.remove('is-active'));
  if (idx >= 0) {
    heads[idx].classList.add('is-active');
    if (heads[idx].tagName === 'H3') {
      for (let j = idx; j >= 0; j--) if (heads[j].tagName === 'H2') { heads[j].classList.add('is-active'); break; }
    }
  }
  if (passEl) passEl.textContent = `${passedH2}/${h2Count}`;
}
let ticking = false;
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } }, { passive: true });
addEventListener('resize', update);
update();

// keep the active TOC entry in view inside the sticky panel
const tocScroller = document.querySelector('.toc__in');
new MutationObserver(() => {
  const a = document.querySelector('.toc li.active');
  if (a && tocScroller && tocScroller.scrollHeight > tocScroller.clientHeight) a.scrollIntoView({ block: 'nearest' });
}).observe(document.querySelector('.toc ol'), { subtree: true, attributes: true, attributeFilter: ['class'] });

// collapse the mobile TOC after choosing a section
const tocM = document.querySelector('.toc-m');
tocM?.addEventListener('click', (e) => { if (e.target.closest('a')) tocM.open = false; });

// copy buttons
$$('.copy').forEach((btn) => btn.addEventListener('click', async () => {
  const code = btn.closest('.code-pane').querySelector('.lntd:last-child pre, pre');
  try {
    await navigator.clipboard.writeText(code.innerText.replace(/\n$/, ''));
    btn.textContent = '已複製'; btn.classList.add('done');
  } catch { btn.textContent = '複製失敗'; }
  setTimeout(() => { btn.textContent = '複製'; btn.classList.remove('done'); }, 1600);
}));
