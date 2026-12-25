// Runs before the page. It gives the page the bridge it knows from the Mac (window.webkit.messageHandlers.flug), and
// makes ctrl do what cmd does there. The words between __ are filled in by the shell.
(() => {
  if (location.host !== 'localhost' && location.host !== 'flug.localhost') return;
  const token = '__TOKEN__', platform = '__PLATFORM__', keys = __KEYS__;
  const mark = () => { if (document.documentElement) document.documentElement.dataset.platform = platform; };
  mark(); document.addEventListener('DOMContentLoaded', mark);

  // a test may run behind other windows, where no frame is drawn: a timer then takes its place
  if (__TEST__) {
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), late = new Map();
    window.requestAnimationFrame = (f) => {
      const n = raf((t) => { clearTimeout(late.get(n)); late.delete(n); f(t); });
      late.set(n, setTimeout(() => { caf(n); late.delete(n); f(performance.now()); }, 50));
      return n;
    };
    window.cancelAnimationFrame = (n) => { caf(n); clearTimeout(late.get(n)); late.delete(n); };
  }

  // ---- the bridge ----
  const post = (cmd, body, wait) => fetch('/__api', { method: 'POST', headers: { 'X-Token': token, 'X-Cmd': cmd, 'X-Wait': wait || '' }, body });
  const ask = async (cmd, json) => {
    let r = await post(cmd, json);
    // 202 = still at it (a dialog, a long reading): ask again for the same answer
    while (r.status === 202) r = await post(cmd, '', await r.text());
    const t = await r.text();
    if (!r.ok) throw new Error(t || 'no answer');
    return t;
  };
  // what is written down goes one after the other, so an older text can never overtake a newer one
  let line = Promise.resolve();
  const flug = { postMessage({ cmd, json }) {
    if (!cmd.startsWith('store.')) return ask(cmd, json);
    const p = line.then(() => ask(cmd, json));
    line = p.catch(() => {});
    return p;
  } };
  // WebKit has a window.webkit of its own that cannot be replaced, only added to; WebView2 has none
  const own = window.webkit || {}, before = own.messageHandlers;
  const handlers = { flug, get ipc() { return before && before.ipc; } };
  Object.defineProperty(own, 'messageHandlers', { configurable: true, value: handlers });
  if (!window.webkit) Object.defineProperty(window, 'webkit', { value: own });
  // what goes wrong in the page is said where the shell was started
  const tell = (m) => ask('sys.log', JSON.stringify({ msg: String(m) })).catch(() => {});
  window.addEventListener('error', (e) => tell(`${e.message || 'cannot load ' + (e.target && (e.target.src || e.target.href))} ${e.filename || ''}:${e.lineno || ''}`), true);
  window.addEventListener('unhandledrejection', (e) => tell(e.reason && e.reason.stack || e.reason));

  // ---- commands ----
  // a shortcut may arrive twice, from the menu and from the page: once is enough
  let last = { name: '', from: '', at: 0 };
  window.__flug = (name, from) => {
    void own;     // held here, or WebKit may make a new one without the bridge
    const now = performance.now();
    if (last.name === name && last.from !== from && now - last.at < 250) { last.name = ''; return; }
    last = { name, from, at: now };
    if (window.fsCommand) window.fsCommand(name);
  };
  // the items of the Edit menu; the clipboard itself is the shell's
  window.__flugEdit = async (what) => {
    const f = document.activeElement, field = f && /^(TEXTAREA|INPUT)$/.test(f.tagName) ? f : null;
    if (what === 'selectAll') { if (field) field.select(); else document.execCommand('selectAll'); return; }
    if (what === 'paste') { const t = JSON.parse(await ask('sys.clipboard', '{}')); if (t) document.execCommand('insertText', false, t); return; }
    const t = field ? field.value.slice(field.selectionStart, field.selectionEnd) : String(getSelection());
    if (!t) return;
    await ask('sys.copy', JSON.stringify({ text: t }));
    if (what === 'cut' && field) document.execCommand('delete');
  };

  // ---- ctrl is cmd ----
  // only for what a person really presses: events made by the page keep what they were given
  const ctrl = {};
  for (const P of [KeyboardEvent.prototype, MouseEvent.prototype]) {
    const c = Object.getOwnPropertyDescriptor(P, 'ctrlKey').get, m = Object.getOwnPropertyDescriptor(P, 'metaKey').get;
    // AltGr says ctrl and alt on Windows, but it writes letters
    const cmd = (e) => e.isTrusted && c.call(e) && !(e.getModifierState && e.getModifierState('AltGraph'));
    if (P === KeyboardEvent.prototype) ctrl.of = cmd;
    Object.defineProperty(P, 'metaKey', { configurable: true, get() { return cmd(this) || m.call(this); } });
    Object.defineProperty(P, 'ctrlKey', { configurable: true, get() { return cmd(this) ? false : c.call(this); } });
  }
  const code = { ',': 'Comma', '.': 'Period', ';': 'Semicolon', '\\': 'Backslash', '-': 'Minus', '+': 'Equal', up: 'ArrowUp', down: 'ArrowDown' };
  const same = (k, e) => {
    if (k === '+') return e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
    if (k.length > 1) return e.key === code[k];
    if (e.key.toLowerCase() === k) return true;
    // other letters, and digits that need shift: by the place of the key
    return !/^[a-z]$/i.test(e.key) && e.code === (code[k] || (/[0-9]/.test(k) ? 'Digit' : 'Key') + k.toUpperCase());
  };
  window.addEventListener('keydown', (e) => {
    if (!ctrl.of(e)) { if (e.key === 'F5' || e.key === 'F3' || e.key === 'F7' || (e.altKey && /^Arrow(Left|Right)$/.test(e.key) && e.target === document.body)) e.preventDefault(); return; }
    if (e.defaultPrevented) return;
    const hit = keys.find((s) => s.shift === (s.key === '+' ? false : e.shiftKey) && s.alt === e.altKey && same(s.key, e));
    if (hit) { e.preventDefault(); if (hit.cmd === 'app:quit') ask('app.quit', '{}').catch(() => {}); else window.__flug(hit.cmd, 'page'); return; }
    // nothing of the browser underneath: reload, print, find, open, save, its own zoom
    if (/^[rpfgjuosdhtnw0+=-]$/i.test(e.key)) e.preventDefault();
  });
  window.addEventListener('wheel', (e) => { if (e.isTrusted && e.metaKey) e.preventDefault(); }, { passive: false });
  window.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, [contenteditable]') && !String(getSelection())) e.preventDefault(); });
  // a file dropped on the window must not take the place of the page
  for (const t of ['dragover', 'drop']) window.addEventListener(t, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
})();
