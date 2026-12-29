// Rainy street, Canvas 2D (no library). Its own bundle, loaded on the home page
// and on posts (layouts/_partials/design/scripts.html).
//   hero  : rain lit by the nearest sign, puddle reflections of the real signs
//           (rendered from their DOM glyphs, rippled in slices), splashes, mist.
//   header: thin rain over out-of-focus sign bokeh behind the article header.
// devicePixelRatio capped (2, 1.5 on phones), particle count scales with area,
// the loop pauses when the canvas is off-screen or the tab is hidden.
// Motion off (window.__reduced): no loop at all, one still frame is drawn.
const reduced = !!window.__reduced;
const rand = (a, b) => a + Math.random() * (b - a);
const hexRgb = (h) => {
  h = h.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const isLight = () => document.documentElement.dataset.theme === 'light';

function blob(size, rgb) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2;
  const gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(0.45, `rgba(${rgb},.35)`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}

class Street {
  constructor(host) {
    this.host = host;
    this.mode = host.dataset.street;
    this.cv = host.querySelector('canvas.street');
    this.ctx = this.cv.getContext('2d');
    this.drops = []; this.splashes = []; this.mist = []; this.bokeh = []; this.signs = []; this.tint = [];
    this.visible = true; this.running = false; this.t = 0; this.last = 0;
    this.refl = document.createElement('canvas');
    this.rctx = this.refl.getContext('2d');
    this.mistSprite = blob(256, [210, 225, 240]);
    this.loop = (now) => this.frame(now);
    this.layout();
    let rt;
    new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => this.layout(), 120); }).observe(host);
    new IntersectionObserver((en) => { this.visible = en[0].isIntersecting; this.kick(); }, { rootMargin: '80px' }).observe(host);
    document.addEventListener('visibilitychange', () => this.kick());
    window.addEventListener('themechange', () => { if (reduced) this.draw(0, true); });
    document.fonts?.ready.then(() => this.layout());
  }

  layout() {
    const { host, cv } = this;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(w < 640 ? 1.5 : 2, window.devicePixelRatio || 1);
    this.dpr = dpr; this.w = w; this.h = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hr = host.getBoundingClientRect();
    const ground = host.querySelector('.hero-ground');
    this.horizon = ground ? ground.getBoundingClientRect().top - hr.top : h;
    if (this.mode === 'hero') this.buildSigns(hr); else this.buildBokeh();
    this.buildTint();
    this.seed();
    if (reduced) { this.t = 0; this.draw(0, true); } else this.kick();
  }

  /* signs -> flipped sprites for the reflections */
  buildSigns(hr) {
    const dpr = this.dpr;
    this.signs = [...this.host.querySelectorAll('[data-sign]')].map((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).display === 'none') return null;
      const col = el.dataset.color || '#ff3b5c', rgb = hexRgb(col), face = el.dataset.face;
      const sw = Math.ceil(r.width + 40), sh = Math.ceil(r.height + 40);
      const mk = () => {
        const c = document.createElement('canvas');
        c.width = sw * dpr; c.height = sh * dpr;
        const g = c.getContext('2d');
        g.scale(dpr, dpr); g.translate(0, sh); g.scale(1, -1);
        return [c, g];
      };
      const [frame, fg] = mk();
      fg.beginPath();
      if (fg.roundRect) fg.roundRect(20, 20, r.width, r.height, 6); else fg.rect(20, 20, r.width, r.height);
      if (face) { fg.fillStyle = face; fg.shadowColor = face; fg.shadowBlur = 24; fg.fill(); }
      else { fg.fillStyle = 'rgba(10,8,14,.6)'; fg.fill(); fg.strokeStyle = col; fg.lineWidth = 2.5; fg.shadowColor = col; fg.shadowBlur = 16; fg.stroke(); }
      // one sprite per glyph, so a single tube can flicker on its own
      const items = [...el.querySelectorAll('.sign-v > span, .sign-plate, .sign-sub')].map((s) => {
        const sr = s.getBoundingClientRect(), cs = getComputedStyle(s);
        const [c, g] = mk();
        g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = face ? cs.color : `rgb(${rgb.map((v) => Math.min(255, v + 120))})`;
        if (!face) { g.shadowColor = col; g.shadowBlur = 14; }
        g.fillText(s.textContent, sr.left - r.left + 20 + sr.width / 2, sr.top - r.top + 20 + sr.height / 2);
        return { el: s, cv: c };
      });
      return {
        el, rgb, frame, items, sw, sh,
        x: r.left - hr.left - 20, bottom: r.bottom - hr.top + 20,
        cx: r.left - hr.left + r.width / 2, w: r.width,
      };
    }).filter(Boolean);
    this.refl.width = Math.round(this.w * dpr);
    this.refl.height = Math.max(1, Math.round((this.h - this.horizon) * dpr));
  }

  buildBokeh() {
    const pal = [[255, 59, 92], [51, 221, 230], [255, 174, 52], [67, 227, 157], [255, 122, 168]];
    this.bokehSprites = pal.map((c) => blob(128, c));
    const n = Math.round(Math.min(26, Math.max(10, this.w / 70)));
    this.bokeh = [];
    for (let i = 0; i < n; i++) {
      this.bokeh.push({ x: rand(0, this.w), y: rand(0, this.h * 0.8), r: rand(30, 110), s: i % pal.length, a: rand(0.12, 0.32), ph: rand(0, 6.28), sp: rand(0.2, 0.6) });
    }
  }

  // rain colour per 8px column: drops passing in front of a sign pick up its light
  buildTint() {
    const cols = Math.ceil(this.w / 8) + 1, tint = new Array(cols);
    for (let i = 0; i < cols; i++) {
      const x = i * 8;
      let best = null, bs = 0;
      this.signs.forEach((s) => {
        const d = Math.abs(x - s.cx), reach = s.w / 2 + 70;
        if (d < reach) { const st = 1 - d / reach; if (st > bs) { bs = st; best = s.rgb; } }
      });
      tint[i] = best ? [best[0], best[1], best[2], bs] : null;
    }
    this.tint = tint;
  }

  seed() {
    const hero = this.mode === 'hero';
    let n = Math.round(Math.min(hero ? 420 : 160, Math.max(hero ? 90 : 40, (this.w * this.h) / (hero ? 3200 : 7000))));
    if (this.w < 640) n = Math.round(n * 0.6);
    this.drops = [];
    for (let i = 0; i < n; i++) this.drops.push(this.drop(true));
    this.splashes = [];
    this.mist = [];
    if (hero) for (let m = 0; m < 5; m++) this.mist.push({ x: rand(-0.2, 1) * this.w, y: rand(this.horizon - 220, this.horizon + 60), s: rand(380, 720), v: rand(4, 12) * (m % 2 ? 1 : -1), a: rand(0.04, 0.08) });
  }

  drop(anywhere) {
    const z = rand(0.35, 1);
    const floor = this.mode === 'hero' ? this.horizon + (this.h - this.horizon) * Math.pow(z, 1.4) * rand(0.6, 1) : this.h;
    return { x: rand(-40, this.w + 20), y: anywhere ? rand(-this.h, this.h) : rand(-120, -10), z, v: 560 + 640 * z, len: 9 + 16 * z, floor };
  }

  kick() {
    const go = !reduced && this.visible && !document.hidden;
    if (go && !this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.loop); }
    if (!go) this.running = false;
  }

  frame(now) {
    if (!this.running) return;
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
    this.last = now; this.t += dt;
    this.draw(dt, false);
    requestAnimationFrame(this.loop);
  }

  draw(dt, still) {
    const g = this.ctx, w = this.w, h = this.h, t = this.t;
    if (!w) return;
    const hero = this.mode === 'hero';
    // the hero is always night; the article header follows the page theme
    const light = !hero && isLight();
    g.clearRect(0, 0, w, h);
    if (hero) this.drawGround(g, t); else this.drawBokeh(g, t, light);

    g.globalCompositeOperation = 'screen';
    this.mist.forEach((m) => {
      if (!still) { m.x += m.v * dt; if (m.x > w + m.s / 2) m.x = -m.s / 2; if (m.x < -m.s / 2) m.x = w + m.s / 2; }
      g.globalAlpha = m.a;
      g.drawImage(this.mistSprite, m.x - m.s / 2, m.y - m.s * 0.18, m.s, m.s * 0.36);
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    // rain
    const wind = 0.1, tint = this.tint, alphaK = hero ? 1 : 0.55;
    g.lineCap = 'round';
    g.beginPath();
    g.strokeStyle = light ? 'rgba(60,80,100,.16)' : `rgba(190,210,230,${0.22 * alphaK})`;
    g.lineWidth = 1;
    const lit = [];
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (!still) { d.y += d.v * dt; d.x += d.v * wind * dt; }
      if (d.y > d.floor) {
        if (hero && !still && d.floor < h && this.splashes.length < 140) this.splashes.push({ x: d.x, y: d.floor, z: d.z, age: 0 });
        this.drops[i] = this.drop(false);
        continue;
      }
      const L = still ? d.len * 0.55 : d.len;
      const tc = tint[Math.max(0, Math.min(tint.length - 1, (d.x / 8) | 0))];
      if (tc && d.y < this.horizon + 40 && d.z > 0.5) { lit.push(d, tc, L); continue; }
      g.moveTo(d.x, d.y); g.lineTo(d.x - L * wind, d.y - L);
    }
    g.stroke();
    for (let k = 0; k < lit.length; k += 3) {
      const dd = lit[k], c = lit[k + 1], LL = lit[k + 2];
      g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.25 + 0.55 * c[3]) * dd.z * alphaK})`;
      g.lineWidth = 0.8 + dd.z * 0.9;
      g.beginPath(); g.moveTo(dd.x, dd.y); g.lineTo(dd.x - LL * wind, dd.y - LL); g.stroke();
    }

    // splashes
    if (hero) {
      g.lineWidth = 1;
      for (let s = this.splashes.length - 1; s >= 0; s--) {
        const p = this.splashes[s];
        p.age += dt;
        const life = Math.max(0, p.age / 0.38);
        if (life >= 1) { this.splashes.splice(s, 1); continue; }
        const tc2 = tint[Math.max(0, Math.min(tint.length - 1, (p.x / 8) | 0))];
        const rgb = tc2 ? `${tc2[0]},${tc2[1]},${tc2[2]}` : '200,215,235';
        g.strokeStyle = `rgba(${rgb},${0.45 * (1 - life) * p.z})`;
        const rx = 1 + 7 * life * p.z;
        g.beginPath(); g.ellipse(p.x, p.y, rx, rx * 0.28, 0, 0, Math.PI * 2); g.stroke();
      }
    }
  }

  drawGround(g, t) {
    const H = this.horizon, w = this.w, h = this.h, dpr = this.dpr;
    if (H >= h) return;
    // light pools on the wet asphalt
    g.globalCompositeOperation = 'screen';
    this.signs.forEach((s) => {
      const on = s.el.classList.contains('is-off') ? 0.25 : 1;
      const gr = g.createRadialGradient(s.cx, H + 8, 0, s.cx, H + 8, s.w * 1.6 + 60);
      gr.addColorStop(0, `rgba(${s.rgb},${0.22 * on})`);
      gr.addColorStop(1, `rgba(${s.rgb},0)`);
      g.fillStyle = gr;
      g.save(); g.translate(0, H); g.scale(1, 0.32); g.translate(0, -H);
      g.fillRect(s.cx - s.w * 2 - 80, H - 10, s.w * 4 + 160, (h - H) * 3.2);
      g.restore();
    });
    // reflections: flipped signs into a buffer, then copied back in rippling slices
    const r = this.rctx, rh = h - H, k = 0.92;
    r.setTransform(dpr, 0, 0, dpr, 0, 0);
    r.clearRect(0, 0, w, rh);
    r.globalCompositeOperation = 'lighter';
    this.signs.forEach((s) => {
      const off = s.el.classList.contains('is-off');
      const y = Math.max(0, (H - s.bottom) * 0.3);
      r.globalAlpha = off ? 0.15 : 0.8;
      r.drawImage(s.frame, s.x, y, s.sw, s.sh * k);
      s.items.forEach((it) => {
        r.globalAlpha = off || it.el.classList.contains('is-off') ? 0.08 : 0.95;
        r.drawImage(it.cv, s.x, y, s.sw, s.sh * k);
      });
    });
    r.globalAlpha = 1;
    r.globalCompositeOperation = 'destination-in';
    const fade = r.createLinearGradient(0, 0, 0, rh);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.5, 'rgba(0,0,0,.45)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    r.fillStyle = fade; r.fillRect(0, 0, w, rh);
    r.globalCompositeOperation = 'source-over';

    const slice = 3, cv = this.refl;
    for (let y = 0; y < rh; y += slice) {
      const amp = 0.6 + (y / rh) * 7;
      const dx = Math.sin(t * 2.1 + y * 0.11) * amp + Math.sin(t * 1.3 + y * 0.037) * amp * 0.6;
      // break-up bands: wet asphalt does not reflect evenly
      const band = 0.55 + 0.45 * Math.sin(y * 0.23 + t * 0.7) * Math.sin(y * 0.071);
      g.globalAlpha = Math.max(0.15, band);
      g.drawImage(cv, 0, y * dpr, cv.width, slice * dpr, dx, H + y, w, slice);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  drawBokeh(g, t, light) {
    g.globalCompositeOperation = light ? 'multiply' : 'screen';
    const k = light ? 0.55 : 1;
    this.bokeh.forEach((b) => {
      g.globalAlpha = b.a * k * (0.85 + 0.15 * Math.sin(t * b.sp + b.ph));
      g.drawImage(this.bokehSprites[b.s], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

function boot() {
  // the article header backdrop is decoration only: added here, not in the template
  const post = document.querySelector('body.is-post article.post');
  if (post && !post.querySelector('[data-street]')) {
    const st = document.createElement('div');
    st.className = 'post-street';
    st.dataset.street = 'header';
    st.setAttribute('aria-hidden', 'true');
    st.innerHTML = '<canvas class="street"></canvas>';
    post.prepend(st);
  }
  document.querySelectorAll('[data-street]').forEach((host) => {
    if (host.querySelector('canvas.street') && !host.__street) host.__street = new Street(host);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
