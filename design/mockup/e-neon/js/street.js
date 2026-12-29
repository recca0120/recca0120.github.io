/* Rainy street, Canvas 2D.
   hero  : rain lit by the nearest sign, puddle reflections of the real signs
           (rendered from their DOM glyphs, rippled in slices), splashes, mist.
   header: thin rain over out-of-focus sign bokeh (article page backdrop).
   DPR capped at 2, particle count scales with area, loop pauses when the host
   is off-screen or the tab is hidden. Reduced motion: one static frame. */
(function () {
  var RM = matchMedia('(prefers-reduced-motion: reduce)');

  function hexRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rand(a, b) { return a + Math.random() * (b - a); }

  function Street(host) {
    this.host = host;
    this.mode = host.dataset.street;
    this.cv = host.querySelector('canvas.street');
    this.ctx = this.cv.getContext('2d');
    this.drops = []; this.splashes = []; this.mist = []; this.bokeh = [];
    this.signs = []; this.tint = [];
    this.visible = true; this.running = false; this.t = 0; this.last = 0;
    this.refl = document.createElement('canvas');
    this.rctx = this.refl.getContext('2d');
    this.mistSprite = this.blob(256, [210, 225, 240]);
    var self = this;
    this.loop = function (now) { self.frame(now); };
    this.layout();
    var ro = new ResizeObserver(function () { clearTimeout(self._rt); self._rt = setTimeout(function () { self.layout(); }, 120); });
    ro.observe(host);
    new IntersectionObserver(function (en) { self.visible = en[0].isIntersecting; self.kick(); }, { rootMargin: '80px' }).observe(host);
    document.addEventListener('visibilitychange', function () { self.kick(); });
    if (RM.addEventListener) RM.addEventListener('change', function () { self.layout(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { self.layout(); });
  }

  Street.prototype.blob = function (size, rgb) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d'), r = size / 2;
    var gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',1)');
    gr.addColorStop(0.45, 'rgba(' + rgb + ',.35)');
    gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return c;
  };

  Street.prototype.layout = function () {
    var host = this.host, cv = this.cv;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr; this.w = w; this.h = h;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var hr = host.getBoundingClientRect();
    var ground = host.querySelector('.hero-ground');
    this.horizon = ground ? ground.getBoundingClientRect().top - hr.top : h;
    if (this.mode === 'hero') this.buildSigns(hr);
    else this.buildBokeh();
    this.buildTint();
    this.seed();
    this.reduced = RM.matches;
    if (this.reduced) { this.t = 0; this.draw(0, true); }
    else this.kick();
  };

  /* ---- signs -> flipped sprites for reflections ---- */
  Street.prototype.buildSigns = function (hr) {
    var self = this, dpr = this.dpr;
    this.signs = [].map.call(this.host.querySelectorAll('[data-sign]'), function (el) {
      var r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).display === 'none') return null;
      var col = el.dataset.color || '#ff3b5c', rgb = hexRgb(col);
      var face = el.dataset.face;
      var sw = Math.ceil(r.width + 40), sh = Math.ceil(r.height + 40);
      var mk = function () { var c = document.createElement('canvas'); c.width = sw * dpr; c.height = sh * dpr; var g = c.getContext('2d'); g.scale(dpr, dpr); g.translate(0, sh); g.scale(1, -1); return [c, g]; };
      // frame sprite
      var fr = mk(), fg = fr[1];
      var x0 = 20, y0 = 20, rw = r.width, rh = r.height, rad = 6;
      fg.beginPath();
      if (fg.roundRect) fg.roundRect(x0, y0, rw, rh, rad); else fg.rect(x0, y0, rw, rh);
      if (face) { fg.fillStyle = face; fg.shadowColor = face; fg.shadowBlur = 24; fg.fill(); }
      else { fg.fillStyle = 'rgba(10,8,14,.6)'; fg.fill(); fg.strokeStyle = col; fg.lineWidth = 2.5; fg.shadowColor = col; fg.shadowBlur = 16; fg.stroke(); }
      // glyph sprites (each char can flicker on its own)
      var items = [].map.call(el.querySelectorAll('.sign-v > span, .sign-plate, .sign-sub'), function (s) {
        var sr = s.getBoundingClientRect(), cs = getComputedStyle(s);
        var c = mk(), g = c[1];
        g.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = face ? cs.color : 'rgb(' + rgb.map(function (v) { return Math.min(255, v + 120); }) + ')';
        if (!face) { g.shadowColor = col; g.shadowBlur = 14; }
        g.fillText(s.textContent, sr.left - r.left + 20 + sr.width / 2, sr.top - r.top + 20 + sr.height / 2);
        return { el: s, cv: c[0] };
      });
      return {
        el: el, rgb: rgb, frame: fr[0], items: items, sw: sw, sh: sh,
        x: r.left - hr.left - 20, top: r.top - hr.top - 20, bottom: r.bottom - hr.top + 20,
        cx: r.left - hr.left + r.width / 2, w: r.width
      };
    }).filter(Boolean);
    this.refl.width = Math.round(this.w * dpr);
    this.refl.height = Math.max(1, Math.round((this.h - this.horizon) * dpr));
  };

  Street.prototype.buildBokeh = function () {
    var pal = [[255, 59, 92], [51, 221, 230], [255, 174, 52], [67, 227, 157], [255, 122, 168]];
    this.bokehSprites = pal.map(function (c) { return this.blob(128, c); }, this);
    var n = Math.round(Math.min(26, Math.max(10, this.w / 70)));
    this.bokeh = [];
    for (var i = 0; i < n; i++) {
      this.bokeh.push({ x: rand(0, this.w), y: rand(0, this.h * 0.8), r: rand(30, 110), s: i % pal.length, a: rand(0.12, 0.32), ph: rand(0, 6.28), sp: rand(0.2, 0.6) });
    }
  };

  // colour of the rain per 8px column: drops passing in front of a sign pick up its light
  Street.prototype.buildTint = function () {
    var cols = Math.ceil(this.w / 8) + 1, tint = new Array(cols);
    for (var i = 0; i < cols; i++) {
      var x = i * 8, best = null, bs = 0;
      this.signs.forEach(function (s) {
        var d = Math.abs(x - s.cx), reach = s.w / 2 + 70;
        if (d < reach) { var st = 1 - d / reach; if (st > bs) { bs = st; best = s.rgb; } }
      });
      tint[i] = best ? [best[0], best[1], best[2], bs] : null;
    }
    this.tint = tint;
  };

  Street.prototype.seed = function () {
    var area = this.w * this.h;
    var hero = this.mode === 'hero';
    var n = Math.round(Math.min(hero ? 420 : 160, Math.max(hero ? 90 : 40, area / (hero ? 3200 : 7000))));
    if (this.w < 640) n = Math.round(n * 0.7);
    this.drops = [];
    for (var i = 0; i < n; i++) this.drops.push(this.drop(true));
    this.splashes = [];
    this.mist = [];
    if (hero) for (var m = 0; m < 5; m++) this.mist.push({ x: rand(-0.2, 1) * this.w, y: rand(this.horizon - 220, this.horizon + 60), s: rand(380, 720), v: rand(4, 12) * (m % 2 ? 1 : -1), a: rand(0.04, 0.08) });
  };

  Street.prototype.drop = function (anywhere) {
    var z = rand(0.35, 1);
    var floor = this.mode === 'hero' ? this.horizon + (this.h - this.horizon) * Math.pow(z, 1.4) * rand(0.6, 1) : this.h;
    return { x: rand(-40, this.w + 20), y: anywhere ? rand(-this.h, this.h) : rand(-120, -10), z: z, v: (560 + 640 * z), len: 9 + 16 * z, floor: floor };
  };

  Street.prototype.kick = function () {
    var go = !this.reduced && this.visible && !document.hidden;
    if (go && !this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.loop); }
    if (!go) this.running = false;
  };

  Street.prototype.frame = function (now) {
    if (!this.running) return;
    var dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000)); this.last = now; this.t += dt;
    this.draw(dt, false);
    requestAnimationFrame(this.loop);
  };

  Street.prototype.draw = function (dt, still) {
    var g = this.ctx, w = this.w, h = this.h, t = this.t;
    g.clearRect(0, 0, w, h);
    if (this.mode === 'hero') this.drawGround(g, t, still);
    else this.drawBokeh(g, t);

    // mist
    g.globalCompositeOperation = 'screen';
    this.mist.forEach(function (m) {
      if (!still) { m.x += m.v * dt; if (m.x > w + m.s / 2) m.x = -m.s / 2; if (m.x < -m.s / 2) m.x = w + m.s / 2; }
      g.globalAlpha = m.a; g.drawImage(this.mistSprite, m.x - m.s / 2, m.y - m.s * 0.18, m.s, m.s * 0.36);
    }, this);
    g.globalAlpha = 1;

    // rain
    var wind = 0.1, hero = this.mode === 'hero', tint = this.tint, alphaK = hero ? 1 : 0.55;
    g.lineCap = 'round';
    g.beginPath();
    g.strokeStyle = 'rgba(190,210,230,' + (0.22 * alphaK) + ')'; g.lineWidth = 1;
    var lit = [];
    for (var i = 0; i < this.drops.length; i++) {
      var d = this.drops[i];
      if (!still) { d.y += d.v * dt; d.x += d.v * wind * dt; }
      if (d.y > d.floor) {
        if (hero && !still && d.floor < h && this.splashes.length < 140) this.splashes.push({ x: d.x, y: d.floor, z: d.z, age: 0 });
        this.drops[i] = this.drop(false); continue;
      }
      var L = still ? d.len * 0.55 : d.len;
      var tc = tint[Math.max(0, Math.min(tint.length - 1, (d.x / 8) | 0))];
      if (tc && d.y < this.horizon + 40 && d.z > 0.5) { lit.push(d, tc, L); continue; }
      g.moveTo(d.x, d.y); g.lineTo(d.x - L * wind, d.y - L);
    }
    g.stroke();
    for (var k = 0; k < lit.length; k += 3) {
      var dd = lit[k], c = lit[k + 1], LL = lit[k + 2];
      g.strokeStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + (0.25 + 0.55 * c[3]) * dd.z * alphaK + ')';
      g.lineWidth = 0.8 + dd.z * 0.9;
      g.beginPath(); g.moveTo(dd.x, dd.y); g.lineTo(dd.x - LL * wind, dd.y - LL); g.stroke();
    }

    // splashes
    if (hero) {
      g.lineWidth = 1;
      for (var s = this.splashes.length - 1; s >= 0; s--) {
        var p = this.splashes[s]; p.age += dt;
        var life = Math.max(0, p.age / 0.38);
        if (life >= 1) { this.splashes.splice(s, 1); continue; }
        var tc2 = tint[Math.max(0, Math.min(tint.length - 1, (p.x / 8) | 0))];
        var rgb = tc2 ? tc2[0] + ',' + tc2[1] + ',' + tc2[2] : '200,215,235';
        g.strokeStyle = 'rgba(' + rgb + ',' + (0.45 * (1 - life) * p.z) + ')';
        g.beginPath(); g.ellipse(p.x, p.y, 1 + 7 * life * p.z, (1 + 7 * life * p.z) * 0.28, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  };

  Street.prototype.drawGround = function (g, t, still) {
    var H = this.horizon, w = this.w, h = this.h, dpr = this.dpr;
    if (H >= h) return;
    // light pools on the wet asphalt
    g.globalCompositeOperation = 'screen';
    this.signs.forEach(function (s) {
      var on = s.el.classList.contains('is-off') ? 0.25 : 1;
      var gr = g.createRadialGradient(s.cx, H + 8, 0, s.cx, H + 8, s.w * 1.6 + 60);
      gr.addColorStop(0, 'rgba(' + s.rgb + ',' + 0.22 * on + ')');
      gr.addColorStop(1, 'rgba(' + s.rgb + ',0)');
      g.fillStyle = gr;
      g.save(); g.translate(0, H); g.scale(1, 0.32); g.translate(0, -H);
      g.fillRect(s.cx - s.w * 2 - 80, H - 10, s.w * 4 + 160, (h - H) * 3.2);
      g.restore();
    });
    // reflections: draw flipped signs into a buffer, then copy it in rippling slices
    var r = this.rctx, rh = h - H, k = 0.92;
    r.setTransform(dpr, 0, 0, dpr, 0, 0);
    r.clearRect(0, 0, w, rh);
    r.globalCompositeOperation = 'lighter';
    this.signs.forEach(function (s) {
      var off = s.el.classList.contains('is-off');
      var y = Math.max(0, (H - s.bottom) * 0.3);
      r.globalAlpha = off ? 0.15 : 0.8;
      r.drawImage(s.frame, s.x, y, s.sw, s.sh * k);
      s.items.forEach(function (it) {
        r.globalAlpha = (off || it.el.classList.contains('is-off')) ? 0.08 : 0.95;
        r.drawImage(it.cv, s.x, y, s.sw, s.sh * k);
      });
    });
    r.globalAlpha = 1;
    r.globalCompositeOperation = 'destination-in';
    var fade = r.createLinearGradient(0, 0, 0, rh);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.5, 'rgba(0,0,0,.45)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    r.fillStyle = fade; r.fillRect(0, 0, w, rh);
    r.globalCompositeOperation = 'source-over';

    var slice = 3, cv = this.refl;
    for (var y = 0; y < rh; y += slice) {
      var depth = y / rh;
      var amp = 0.6 + depth * 7;
      var dx = Math.sin(t * 2.1 + y * 0.11) * amp + Math.sin(t * 1.3 + y * 0.037) * amp * 0.6;
      // break-up bands: wet asphalt does not reflect evenly
      var band = 0.55 + 0.45 * Math.sin(y * 0.23 + t * 0.7) * Math.sin(y * 0.071);
      g.globalAlpha = Math.max(0.15, band);
      g.drawImage(cv, 0, y * dpr, cv.width, slice * dpr, dx, H + y, w, slice);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  Street.prototype.drawBokeh = function (g, t) {
    g.globalCompositeOperation = 'screen';
    this.bokeh.forEach(function (b) {
      var pulse = 0.85 + 0.15 * Math.sin(t * b.sp + b.ph);
      g.globalAlpha = b.a * pulse;
      g.drawImage(this.bokehSprites[b.s], b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }, this);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  };

  function boot() {
    document.querySelectorAll('[data-street]').forEach(function (host) {
      if (host.querySelector('canvas.street')) host.__street = new Street(host);
    });
  }
  window.__redrawStreet = function () {
    document.querySelectorAll('[data-street]').forEach(function (h) { if (h.__street && h.__street.reduced) h.__street.draw(0, true); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
