/*
 * Theme boot (story 18): applies the stored theme and Chữ lớn to <html>
 * before first paint, from the paint hint that src/app/theme/paint-hint.ts
 * writes (key 'flutepractice.paint-hint', value {"theme":"system"|"light"|"dark","largeText":boolean}).
 * Keep the key and shape in step with paint-hint.ts. It is a classic, blocking
 * script in <head>, an external file because the CSP forbids inline script.
 * It also points every <meta name="theme-color"> at the resolved surface
 * (story 35; keep the colours in step with THEME_COLOR in src/app/theme/theme.ts).
 * Any missing, malformed or unreadable hint leaves the defaults (no error);
 * the app then applies the stored Settings once IndexedDB hydrates.
 */
/* eslint-disable @typescript-eslint/no-unused-vars -- ES5 has no optional catch binding */
(function () {
  var theme = 'system';
  var large = false;
  try {
    var raw = window.localStorage.getItem('flutepractice.paint-hint');
    var hint = raw === null ? null : JSON.parse(raw);
    if (hint && typeof hint === 'object' && (hint.theme === 'system' || hint.theme === 'light' || hint.theme === 'dark')) {
      theme = hint.theme;
      large = hint.largeText === true;
    }
  } catch (e) {
    // Blocked storage or a bad hint: defaults apply.
  }
  var dark = theme === 'dark';
  if (theme === 'system') {
    try {
      dark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (e) {
      // No matchMedia: light, as the app does.
    }
  }
  var root = document.documentElement;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', dark ? '#0E1014' : '#FFFFFF');
  if (large) root.setAttribute('data-text', 'large');
  else root.removeAttribute('data-text');
})();
