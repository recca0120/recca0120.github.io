// Home: the drafting note types itself, one real takeaway at a time.
(() => {
  const el = document.querySelector('.note');
  if (!el) return;
  const out = el.querySelector('.note-text');
  const sr = el.querySelector('.sr-only');
  const notes = JSON.parse(el.dataset.notes);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // first note stays, static
  let i = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const run = async () => {
    await wait(3200);
    for (;;) {
      if (document.hidden) { await wait(800); continue; }
      const cur = notes[i];
      for (let n = cur.length; n >= 0; n--) { out.textContent = cur.slice(0, n); await wait(18); }
      i = (i + 1) % notes.length;
      const next = notes[i];
      sr.textContent = next;
      await wait(260);
      for (let n = 1; n <= next.length; n++) { out.textContent = next.slice(0, n); await wait(n % 7 === 0 ? 120 : 55); }
      await wait(3600);
    }
  };
  run();
})();
