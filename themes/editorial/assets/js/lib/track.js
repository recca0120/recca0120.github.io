// GA4 events. gtag exists only in production builds (head/analytics.html), so in
// `hugo server` every call is a no-op. Set localStorage 'ga-debug' to '1' to log
// the events in the console instead.
let debug = false;
try { debug = localStorage.getItem('ga-debug') === '1'; } catch (_) {}

export function track(name, params = {}) {
  if (debug) console.info('[ga]', name, params);
  if (typeof window.gtag === 'function') window.gtag('event', name, params);
}

/** Fires `name` once per distinct key in this page view. */
const seen = new Set();
export function trackOnce(key, name, params) {
  if (seen.has(key)) return;
  seen.add(key);
  track(name, params);
}
