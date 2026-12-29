// physics: the home hero's block playground. Category blocks (real <a> links) are
// driven by Matter.js and rendered as DOM transforms, so they stay focusable,
// clickable and readable by screen readers. Without motion (or if Matter fails to
// load) the blocks stay in their static CSS layout and nothing here runs.
// Loaded only on the home page by layouts/_partials/design/scripts.html.

const STEP = 1000 / 60;
const FLOOR = 12;
const SLOT = 36; // plinth height once the tests are pulled out
const PHONE_MAX = 9; // body cap on narrow screens; the rest stay reachable via /categories/

const pg = document.getElementById('pg');
const self = document.currentScript;

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const emWidth = (s) => [...s].reduce((w, ch) => w + (/[\u3400-\u9fff]/.test(ch) ? 1 : 0.6), 0);

function loadMatter() {
  if (window.Matter) return Promise.resolve(window.Matter);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = self.dataset.matter;
    if (self.dataset.matterSri) { s.integrity = self.dataset.matterSri; s.crossOrigin = 'anonymous'; }
    s.onload = () => (window.Matter ? resolve(window.Matter) : reject(new Error('Matter missing')));
    s.onerror = reject;
    document.head.append(s);
  });
}

if (pg && !window.__reduced) {
  loadMatter().then((M) => init(M)).catch(() => pg.classList.add('is-fallback'));
}

function init(M) {
  const { Engine, Bodies, Body, Composite, Constraint, Sleeping } = M;
  const narrowStart = pg.clientWidth < 560;
  let els = [...pg.querySelectorAll('.blk')];
  if (narrowStart && els.length > PHONE_MAX) {
    els.slice(PHONE_MAX).forEach((el) => el.closest('li').classList.add('is-off'));
    els = els.slice(0, PHONE_MAX);
  }
  const plinthBtn = pg.querySelector('.plinth');
  const act = plinthBtn.querySelector('.plinth-act');
  const status = document.getElementById('pg-status');
  const items = els.map((el) => ({ el, n: +el.dataset.n, shape: el.dataset.shape, aspect: +el.dataset.aspect || 1, name: el.querySelector('.blk-name').textContent }));

  let engine, W = 0, H = 0, plinth = null, removed = false;
  let raf = 0, last = 0, acc = 0, visible = false, started = false, spawnTimer = 0, quietFrames = 0;
  let drag = null, suppressClick = false;

  pg.classList.add('is-live');
  document.documentElement.classList.add('has-pg');
  plinthBtn.disabled = false;

  function measure() { W = pg.clientWidth; H = pg.clientHeight; }

  function geometry() {
    const narrow = W < 560;
    const total = items.reduce((s, i) => s + i.n, 0);
    const unit = (W * (H - FLOOR) * (narrow ? 0.34 : 0.31)) / total;
    const minSide = narrow ? 46 : 58;
    for (const it of items) {
      const area = it.n * unit;
      if (it.shape === 'circle') {
        const d = Math.max(minSide, 2 * Math.sqrt(area / Math.PI));
        it.w = it.h = d; it.ox = it.oy = d / 2; it.textW = d * 0.72;
      } else if (it.shape === 'tri') {
        const b = Math.max(minSide * 1.3, Math.sqrt(area * 2 / 0.9)); const h = b * 0.9;
        it.w = b; it.h = h; it.ox = b / 2; it.oy = h * 2 / 3; it.textW = b * 0.5;
      } else {
        const a = it.shape === 'square' ? 1 : it.aspect;
        let w = Math.sqrt(area * a), h = Math.sqrt(area / a);
        const k = Math.max(1, minSide / Math.min(w, h)); w *= k; h *= k;
        it.w = w; it.h = h; it.ox = w / 2; it.oy = h / 2; it.textW = w * 0.84;
      }
      const fs = Math.max(10, Math.min(narrow ? 15 : 19, Math.min(it.w, it.h) * 0.16, it.textW / emWidth(it.name)));
      it.el.style.width = it.w + 'px'; it.el.style.height = it.h + 'px';
      it.el.style.transformOrigin = `${it.ox}px ${it.oy}px`;
      it.el.style.setProperty('--fs', fs.toFixed(1) + 'px');
    }
    return { pw: Math.round(W * (narrow ? 0.66 : 0.58)), ph: Math.round((H - FLOOR) * 0.22) };
  }

  function makeBody(it, x, y) {
    const opts = { restitution: 0.12, friction: 0.7, frictionStatic: 0.9, frictionAir: 0.014, density: 0.0018, sleepThreshold: 40 };
    let b;
    if (it.shape === 'circle') b = Bodies.circle(x, y, it.w / 2, opts);
    else if (it.shape === 'tri') { b = Bodies.fromVertices(x, y, [[{ x: 0, y: -it.h * 2 / 3 }, { x: it.w / 2, y: it.h / 3 }, { x: -it.w / 2, y: it.h / 3 }]], opts); Body.setPosition(b, { x, y }); }
    else b = Bodies.rectangle(x, y, it.w, it.h, { ...opts, chamfer: { radius: 2 } });
    it.inertia0 = b.inertia;
    it.body = b;
    return b;
  }

  const plinthBody = (pw, ph) => Bodies.rectangle(W / 2, H - FLOOR - ph / 2, pw, ph, { isStatic: true, friction: 0.9 });

  // spawn plan: big blocks first, near the middle so they land on the plinth
  function plan(pw) {
    const r = rng(126);
    const order = [...items].sort((a, b) => b.w * b.h - a.w * a.h);
    return order.map((it, i) => {
      const spread = i < 7 ? pw * 0.55 : pw * 0.9;
      const x = Math.min(W - it.w / 2 - 4, Math.max(it.w / 2 + 4, W / 2 + (r() - 0.5) * spread));
      return { it, x, angle: (r() - 0.5) * 0.3 };
    });
  }

  function spawn(s) {
    const b = makeBody(s.it, s.x, -s.it.h);
    Body.setAngle(b, s.angle);
    Body.setVelocity(b, { x: 0, y: 4 });
    Body.setInertia(b, s.it.inertia0 * 8); // heavy spin damping on the first drop: fewer upside-down labels
    Composite.add(engine.world, b);
  }

  function build({ animate }) {
    clearTimeout(spawnTimer); spawnTimer = 0;
    measure();
    const { pw, ph } = geometry();
    plinthBtn.style.setProperty('--pw', pw + 'px');
    plinthBtn.style.setProperty('--ph', (removed ? SLOT : ph) + 'px');
    if (engine) { Composite.clear(engine.world, false); Engine.clear(engine); }
    engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 });
    const T = 400;
    Composite.add(engine.world, [
      Bodies.rectangle(W / 2, H - FLOOR + T / 2, W + T * 2, T, { isStatic: true, friction: 0.9 }),
      Bodies.rectangle(-T / 2, H / 2 - H, T, H * 4, { isStatic: true }),
      Bodies.rectangle(W + T / 2, H / 2 - H, T, H * 4, { isStatic: true }),
      Bodies.rectangle(W / 2, -H * 2 - T / 2, W + T * 2, T, { isStatic: true }),
    ]);
    plinth = plinthBody(pw, removed ? SLOT : ph);
    Composite.add(engine.world, plinth);
    const steps = plan(pw);
    if (!animate) {
      // replay the same drop synchronously, so the settled composition matches the animated one
      steps.forEach((s, i) => { spawn(s); for (let k = 0; k < (i < 5 ? 16 : 9); k++) Engine.update(engine, STEP); });
      for (let i = 0; i < 900; i++) Engine.update(engine, STEP);
      render(true);
      return;
    }
    items.forEach((it) => { it.body = null; it.el.style.transform = 'translate(-999px,-999px)'; });
    let i = 0;
    const drop = () => {
      const s = steps[i++]; if (!s) { spawnTimer = 0; return; }
      spawn(s);
      wake();
      spawnTimer = setTimeout(drop, i < 5 ? 260 : 150);
    };
    drop();
  }

  function render(force) {
    let moving = false;
    for (const it of items) {
      const b = it.body; if (!b) continue;
      if (!force && b.isSleeping) continue;
      moving = true;
      // rescue anything that tunnelled out of the box
      if (b.position.y > H + 200 || b.position.x < -150 || b.position.x > W + 150) {
        Body.setPosition(b, { x: W / 2, y: -it.h }); Body.setVelocity(b, { x: 0, y: 0 });
      }
      it.el.style.transform = `translate(${(b.position.x - it.ox).toFixed(2)}px, ${(b.position.y - it.oy).toFixed(2)}px) rotate(${b.angle.toFixed(4)}rad)`;
    }
    return moving;
  }

  function frame(t) {
    raf = 0;
    if (!visible || document.hidden) { last = 0; return; } // off-screen or hidden tab: stop until wake()
    const dt = last ? Math.min(t - last, 48) : STEP; last = t; acc += dt;
    while (acc >= STEP) { Engine.update(engine, STEP); acc -= STEP; }
    const moving = render(false);
    quietFrames = moving || drag || spawnTimer ? 0 : quietFrames + 1;
    if (quietFrames > 30) { last = 0; return; } // everything asleep: idle until something wakes it
    raf = requestAnimationFrame(frame);
  }
  function wake() { quietFrames = 0; if (!raf && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }

  // ---------------------------------------------------------------- pointer dragging (blocks only)
  const pt = (ev) => { const r = pg.getBoundingClientRect(); return { x: ev.clientX - r.left - pg.clientLeft, y: ev.clientY - r.top - pg.clientTop }; };
  for (const it of items) {
    it.el.addEventListener('dragstart', (e) => e.preventDefault());
    it.el.addEventListener('pointerdown', (ev) => {
      if (!it.body || ev.button > 0) return;
      ev.preventDefault();
      it.el.setPointerCapture(ev.pointerId);
      const p = pt(ev), b = it.body;
      Sleeping.set(b, false);
      Body.setInertia(b, it.inertia0);
      const c = Constraint.create({ pointA: p, bodyB: b, pointB: { x: p.x - b.position.x, y: p.y - b.position.y }, stiffness: 0.2, damping: 0.08, length: 0 });
      Composite.add(engine.world, c);
      drag = { it, c, id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, moved: false };
      it.el.classList.add('is-grab');
      wake();
    });
    it.el.addEventListener('pointermove', (ev) => {
      if (!drag || drag.id !== ev.pointerId) return;
      drag.c.pointA = pt(ev);
      if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) > 6) drag.moved = true;
      Sleeping.set(drag.it.body, false);
    });
    const end = (ev) => {
      if (!drag || drag.id !== ev.pointerId) return;
      Composite.remove(engine.world, drag.c);
      const b = drag.it.body, v = b.velocity, max = 28;
      Body.setVelocity(b, { x: Math.max(-max, Math.min(max, v.x)), y: Math.max(-max, Math.min(max, v.y)) });
      drag.it.el.classList.remove('is-grab');
      suppressClick = drag.moved;
      if (!drag.moved) { Body.setVelocity(b, { x: 0, y: -7 }); Body.setAngularVelocity(b, 0.05); }
      drag = null;
      wake();
    };
    it.el.addEventListener('pointerup', end);
    it.el.addEventListener('pointercancel', end);
  }
  // a drag must not also count as a click on the link
  pg.addEventListener('click', (e) => { if (suppressClick && e.target.closest('.blk')) { e.preventDefault(); e.stopImmediatePropagation(); } suppressClick = false; }, true);

  // ---------------------------------------------------------------- the tests holding everything up
  const setState = (s) => { status.dataset.state = s; };
  plinthBtn.addEventListener('click', () => {
    if (!removed) {
      removed = true;
      plinthBtn.setAttribute('aria-pressed', 'true');
      act.textContent = plinthBtn.dataset.put;
      Composite.remove(engine.world, plinth);
      const { pw } = geometry();
      plinthBtn.style.setProperty('--ph', SLOT + 'px');
      plinth = plinthBody(pw, SLOT);
      Composite.add(engine.world, plinth);
      // the stack loses its footing: everything slides outward from the middle and tips
      const r = rng(303);
      for (const it of items) {
        const b = it.body; if (!b) continue;
        Body.setInertia(b, it.inertia0); Sleeping.set(b, false);
        const side = (b.position.x - W / 2) / (W / 2);
        Body.setVelocity(b, { x: side * 5 + (r() - 0.5) * 3, y: -1.5 - r() * 2 });
        Body.setAngularVelocity(b, (side >= 0 ? 1 : -1) * (0.04 + r() * 0.08));
      }
      setState('fail');
      wake();
    } else {
      removed = false;
      plinthBtn.setAttribute('aria-pressed', 'false');
      act.textContent = plinthBtn.dataset.pull;
      setState('run');
      build({ animate: true });
      setTimeout(() => { if (!removed) setState('ok'); }, items.length * 170 + 900);
    }
  });

  // ---------------------------------------------------------------- lifecycle: visibility, resize
  build({ animate: false });
  items.forEach((it) => { it.el.style.transform = 'translate(-999px,-999px)'; });
  new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    if (visible && !started) { started = true; build({ animate: true }); }
    if (visible) wake();
  }, { threshold: 0.15 }).observe(pg);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  let rT = 0;
  new ResizeObserver(() => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      if (Math.abs(pg.clientWidth - W) < 24 && Math.abs(pg.clientHeight - H) < 24) return;
      build({ animate: false }); // keep the composition, no re-drop on resize
      started = true;
    }, 160);
  }).observe(pg);
}
