// every page: press each harmless control once and note what throws. Words that write to files, to Music or to a disc are left alone.
const NOT = /delete|remove|write|send|save|trash|eject|convert|burn|rename|move|choose|forget|download|import|export|install|update|clear|empty|listen to|look up|record|quit|reset|get |fetch|sync|folder|open/i;
const pages = Object.keys((await import('/js/pages.js')).SUBS), half = +'HALF' >= 0 ? +'HALF' : null;   // run.sh copies: HALF is replaced by 0 or 1, or stays and means all
out.n = {}; const t0 = Date.now();
for (const p of pages.filter((_, i) => half === null || i % 2 === half)) {
  if (Date.now() - t0 > 240000) { (out.left ??= []).push(p); continue; }
  await go(p); await w(500); const seen = new Set(); let n = 0; const before = errs.length;
  for (let k = 0; k < 45; k++) {
    if (S.page !== p) { await go(p); await w(150); }
    const e = $$(`#pg-${p} button, #pg-${p} .row, #pg-${p} .act, #pg-${p} [role=button]`).find((x) => { const t = x.innerText.trim().replace(/\d+/g, '#').slice(0, 40); return t && x.offsetParent && !x.classList.contains('song') && !NOT.test(t + ' ' + (x.title || '') + (x.getAttribute('aria-label') || '')) && !seen.has(t); });
    if (!e) break; const t = e.innerText.trim().replace(/\d+/g, '#').slice(0, 40); seen.add(t); const had = errs.length;
    try { e.click(); } catch (x) { errs.push(String(x)); } await w(60); n++;
    if (errs.length > had) (out.bad ??= []).push(p + ' > ' + t.replace(/\s+/g, ' ') + ': ' + String(errs.at(-1)).slice(0, 140));
    $('#menu.on') && document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  }
  out.n[p] = n + (errs.length > before ? ' !' + (errs.length - before) : '');
}
