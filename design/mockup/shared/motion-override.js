// 樣稿專用：網址加 ?motion=on 強制開啟動畫（忽略系統的「減少動態效果」），?motion=off 還原
(function () {
  var q = new URLSearchParams(location.search).get('motion');
  if (q === 'on') sessionStorage.setItem('motion', 'on');
  if (q === 'off') sessionStorage.removeItem('motion');
  if (sessionStorage.getItem('motion') !== 'on') return;
  document.documentElement.classList.add('force-motion');
  var RM = /prefers-reduced-motion:\s*reduce/;
  var orig = window.matchMedia.bind(window);
  window.matchMedia = function (query) {
    if (RM.test(query)) return { matches: false, media: query, onchange: null,
      addEventListener: function () {}, removeEventListener: function () {},
      addListener: function () {}, removeListener: function () {}, dispatchEvent: function () { return false; } };
    return orig(query);
  };
  function strip(sheet) {
    var rules; try { rules = sheet.cssRules; } catch (e) { return; }
    for (var i = rules.length - 1; i >= 0; i--) {
      var r = rules[i];
      if (r.media && RM.test(r.media.mediaText)) sheet.deleteRule(i);
      else if (r.cssRules) strip(r);
    }
  }
  function stripAll() { for (var s of document.styleSheets) strip(s); }
  document.addEventListener('DOMContentLoaded', stripAll);
  window.addEventListener('load', stripAll);
  new MutationObserver(stripAll).observe(document.documentElement, { childList: true, subtree: true });
})();
