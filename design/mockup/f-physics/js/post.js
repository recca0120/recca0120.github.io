// Reading progress + TOC active marker (a red square for h2, a blue circle for h3, sliding along the rail).
const article = document.querySelector('.post');
const bar = document.querySelector('.progress-bar');
const heads = [...document.querySelectorAll('.prose h2[id], .prose h3[id]')];
const rail = document.querySelector('.toc-rail');
const mark = document.querySelector('.toc-mark');
const links = new Map([...document.querySelectorAll('.toc a[data-id]')].map((a) => [a, a.dataset.id]));

let ticking = false, current = null;
function update() {
  ticking = false;
  const top = article.offsetTop, h = article.offsetHeight - innerHeight + 120;
  const p = Math.min(1, Math.max(0, (scrollY - top + 120) / h));
  bar.style.transform = `scaleX(${p.toFixed(4)})`;

  let active = null;
  for (const el of heads) { if (el.getBoundingClientRect().top < 140) active = el; else break; }
  if (active === current) return;
  current = active;
  for (const [a, id] of links) a.classList.toggle('is-active', !!active && id === active.id);
  if (!rail || !mark) return;
  const a = active && rail.querySelector(`a[data-id="${CSS.escape(active.id)}"]`);
  mark.classList.toggle('is-on', !!a);
  if (a) {
    mark.classList.toggle('is-h3', active.tagName === 'H3');
    const size = active.tagName === 'H3' ? 10 : 12;
    mark.style.setProperty('--y', `${a.offsetTop + a.offsetHeight / 2 - size / 2}px`);
  }
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
addEventListener('resize', update);
update();
