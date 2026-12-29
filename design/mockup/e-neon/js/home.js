/* Home: signs power on one by one (the Laravel sign buzzes on and keeps one
   loose tube), LED ticker typing, alley signs light up as they scroll in.
   Reduced motion: nothing here runs; every sign is simply lit. */
(function () {
  var rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;
  var signs = [].slice.call(document.querySelectorAll('.hero [data-sign]'));

  if (rm) { root.classList.remove('boot'); return; }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  // seq: alternating durations, starting with "on"
  function stutter(el, seq) {
    var p = Promise.resolve(), on = true;
    seq.forEach(function (ms) {
      var state = on;
      p = p.then(function () { el.classList.toggle('is-off', !state); return wait(ms); });
      on = !on;
    });
    return p.then(function () { el.classList.remove('is-off'); });
  }

  signs.forEach(function (s) { s.classList.add('is-off'); });
  root.classList.remove('boot');

  var main = signs[0], buzz = document.querySelector('.hero .is-buzz');
  var rest = signs.filter(function (s) { return s !== main && s !== buzz; });

  wait(250)
    .then(function () { return stutter(main, [60, 90, 40, 180, 70, 60]); })
    .then(function () { rest.forEach(function (s, i) { setTimeout(function () { stutter(s, [50, 70, 30]); }, i * 220); }); return wait(900); })
    .then(function () { return buzz && stutter(buzz, [40, 300, 30, 120, 25, 40, 30, 600, 50, 90, 400]); })
    .then(loose);

  // one tube on the buzzing sign never quite settles
  function loose() {
    if (!buzz) return;
    var chars = buzz.querySelectorAll('.sign-v > span');
    var c = chars[chars.length - 2] || chars[0];
    (function tick() {
      if (!document.hidden) stutter(c, [40, 60, 30, 110]).then(function () { c.classList.remove('is-off'); });
      setTimeout(tick, 2600 + Math.random() * 5200);
    })();
    // ambient blink on a random sign
    (function amb() {
      var s = signs[(Math.random() * signs.length) | 0];
      if (!document.hidden && s !== main) stutter(s, [30, 50, 20]);
      setTimeout(amb, 7000 + Math.random() * 9000);
    })();
  }

  // LED ticker
  var tk = document.querySelector('.ticker');
  if (tk) {
    var lines = JSON.parse(tk.dataset.lines), live = tk.querySelector('.ticker-live'), li = 0;
    live.textContent = '';
    tk.classList.add('is-typing');
    (function type() {
      var s = lines[li], i = 0;
      (function step() {
        if (document.hidden) return setTimeout(step, 400);
        live.textContent = s.slice(0, ++i);
        if (i < s.length) setTimeout(step, 60 + Math.random() * 50);
        else setTimeout(function () { live.classList.add('is-wipe'); setTimeout(function () { live.classList.remove('is-wipe'); live.textContent = ''; li = (li + 1) % lines.length; type(); }, 420); }, 2800);
      })();
    })();
  }

  // alley signs: power on when they scroll into view
  var alley = [].slice.call(document.querySelectorAll('.alley-sign'));
  alley.forEach(function (a) { a.classList.add('is-off'); });
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (x) {
      if (!x.isIntersecting) return;
      io.unobserve(x.target);
      var i = alley.indexOf(x.target);
      setTimeout(function () { stutter(x.target, [40, 70, 30]); }, (i % 12) * 90);
    });
  }, { threshold: 0.4 });
  alley.forEach(function (a) { io.observe(a); });
})();
