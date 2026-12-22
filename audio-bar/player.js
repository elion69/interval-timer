/* Reply audio bar. Reads the text in #ab-text aloud with the device's own voices. No data leaves the page. */
(function () {
  var src = document.getElementById('ab-text');
  if (!src || document.getElementById('ab-root')) return;
  var T = src.textContent.trim();
  var css = '.ab-pill{display:flex;align-items:center;gap:12px;max-width:560px;background:var(--bg-neutral,#8882);border-radius:32px;padding:6px 16px 6px 6px;box-sizing:border-box}' +
    '.ab-ctl{display:flex;align-items:center;background:var(--fill-secondary,#8883);border-radius:26px;height:44px;overflow:hidden}' +
    '.ab-ctl button{border:0;border-radius:0;background:transparent;height:44px;color:var(--text-primary,inherit);font-size:16px;cursor:pointer}' +
    '#ab-pl{width:48px;padding:0;font-size:20px;border-right:.5px solid var(--border-strong,#8886)}#ab-sp{min-width:62px;padding:0 10px}' +
    '.ab-wv{position:relative;flex:1;min-width:90px;height:40px;border-radius:8px}.ab-wv:focus-within{outline:2px solid var(--border-accent,#378add)}' +
    '#ab-bars{display:flex;align-items:center;justify-content:space-between;height:40px}#ab-bars i{width:2.5px;border-radius:2px;background:var(--border-stronger,#8888)}#ab-bars i.d{background:var(--text-primary,currentColor)}' +
    '#ab-ps{position:absolute;inset:0;width:100%;height:40px;margin:0;opacity:0;cursor:pointer}' +
    '#ab-tm{font-size:15px;color:var(--text-secondary,inherit);min-width:36px;text-align:right}' +
    '#ab-ex{border:0;background:transparent;padding:0;width:28px;height:36px;font-size:18px;color:var(--text-secondary,inherit);cursor:pointer}' +
    '#ab-mr{max-width:560px;margin-top:8px;font-size:13px}#ab-vo{width:80%}#ab-er{font-size:13px;color:var(--text-danger,#e24b4a)}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var root = document.createElement('div'); root.id = 'ab-root';
  root.innerHTML = '<div class="ab-pill"><div class="ab-ctl"><button id="ab-pl" aria-label="Play"><i class="ti ti-player-play" id="ab-ic" aria-hidden="true"></i></button><button id="ab-sp"></button></div>' +
    '<div class="ab-wv"><div id="ab-bars" aria-hidden="true"></div><input type="range" id="ab-ps" aria-label="Position in the reply" min="0" max="1000" step="1" value="0"></div>' +
    '<span id="ab-tm"></span><button id="ab-ex" aria-label="Voice menu" aria-expanded="false"><i class="ti ti-selector" aria-hidden="true"></i></button></div>' +
    '<div id="ab-mr" hidden><label for="ab-vo">Voice</label> <select id="ab-vo"></select></div><div id="ab-er" aria-live="polite"></div>';
  src.parentNode.insertBefore(root, src);

  var S = T.split(/\n+/).join(' \u2029').split(/(?<=[.!?])\s+|\u2029/).map(function (x) { return x.trim(); }).filter(Boolean), C = [], L = 0;
  if (!S.length) S = [' '];
  S.forEach(function (x) { C.push(L); L += x.length; });
  var $ = function (x) { return document.getElementById('ab-' + x); }, Y = window.speechSynthesis, R = [1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  var W = T.split(/\s+/).length, N = 48, i = 0, b = 0, on = false, k = 0, V = [], w, B = [];
  function get(n) { try { return localStorage.getItem(n); } catch (e) { return null; } }
  function put(n, v) { try { localStorage.setItem(n, v); } catch (e) {} }
  var r = parseFloat(get('ab_rate')) || 1.5, vn = get('ab_voice') || '';
  if (R.indexOf(r) < 0) r = 1.5;
  for (var q = 0; q < N; q++) {
    var bar = document.createElement('i'), c = (T.charCodeAt(Math.floor(q * T.length / N)) || 32) * (q + 7);
    bar.style.height = (6 + (c % 19) + (c % 7 === 0 ? 12 : 0)) + 'px'; $('bars').appendChild(bar); B.push(bar);
  }
  function paint(f) {
    f = f == null ? (C[i] + b) / L : f;
    B.forEach(function (x, n) { x.className = (f > 0 && n / N < f) ? 'd' : ''; });
    var s = Math.max(0, Math.round(W / (2.9 * r) * (1 - f)));
    $('tm').textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2);
    $('ps').value = Math.round(f * 1000); $('ps').setAttribute('aria-valuetext', Math.round(f * 100) + ' percent');
  }
  function draw() {
    paint(); $('sp').textContent = r + '\u00d7'; $('sp').setAttribute('aria-label', 'Speed ' + r + ' times, tap to change');
    $('ic').className = 'ti ' + (on ? 'ti-player-pause' : 'ti-player-play'); $('pl').setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
  function fail() { k++; clearTimeout(w); on = false; if (Y) Y.cancel(); draw(); $('er').textContent = 'No sound started. Try another voice from the arrow on the right.'; }
  function next() { b = 0; if (i < S.length - 1) { i++; say(); } else { on = false; i = 0; draw(); } }
  function say() {
    var t = ++k; clearTimeout(w);
    if (!Y) { fail(); return; }
    Y.cancel(); draw(); if (!on) return;
    var base = b, x = S[i].slice(base);
    if (!x.trim()) { next(); return; }
    var u = new SpeechSynthesisUtterance(x), v = V.find(function (z) { return z.name === vn; });
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = r;
    u.onstart = function () { if (t === k) { clearTimeout(w); $('er').textContent = ''; } };
    u.onboundary = function (e) { if (t === k) { b = base + e.charIndex; paint(); } };
    u.onend = function () { if (t === k) next(); };
    u.onerror = function (e) { if (t === k && e.error !== 'canceled' && e.error !== 'interrupted') fail(); };
    setTimeout(function () { if (t === k) { Y.speak(u); w = setTimeout(function () { if (t === k) fail(); }, 5000); } }, 60);
  }
  $('pl').onclick = function () { on = !on; say(); };
  $('sp').onclick = function () { r = R[(R.indexOf(r) + 1) % R.length]; put('ab_rate', r); if (on) say(); else draw(); };
  $('ps').oninput = function () { paint(this.value / 1000); };
  $('ps').onchange = function () {
    var p = Math.min(L - 1, this.value / 1000 * L); i = 0;
    while (i < S.length - 1 && C[i + 1] <= p) i++;
    b = S[i].lastIndexOf(' ', p - C[i]) + 1; say();
  };
  $('ex').onclick = function () { var h = $('mr').hidden; $('mr').hidden = !h; this.setAttribute('aria-expanded', h); };
  function load() {
    if (!Y) return;
    V = Y.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
    $('vo').textContent = '';
    var d = document.createElement('option'); d.value = ''; d.textContent = 'Default voice'; $('vo').appendChild(d);
    V.forEach(function (v) { var o = document.createElement('option'); o.value = v.name; o.textContent = v.name; o.selected = v.name === vn; $('vo').appendChild(o); });
  }
  load(); if (Y) Y.onvoiceschanged = load;
  $('vo').onchange = function () { vn = this.value; put('ab_voice', vn); if (on) say(); };
  window.addEventListener('pagehide', function () { if (Y) Y.cancel(); });
  draw();
})();
