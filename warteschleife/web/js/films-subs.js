// Text subtitles: srt, vtt, MicroDVD sub, and ass/ssa flattened to plain lines (styled ass is drawn by JASSUB).
const sec = (s) => s.trim().replace(',', '.').split(':').reduce((n, x) => n * 60 + parseFloat(x), 0);
/** [{a, b, t}] in seconds; t may hold <i> <b> <u> and line breaks */
export function parse(text, fps = 25) {
  const out = [], s = text.replace(/\r/g, '');
  if (/^\[Events\]/im.test(s)) {
    let cols = [];
    for (const l of s.split('\n')) {
      if (/^Format:/i.test(l)) cols = l.slice(7).split(',').map((x) => x.trim().toLowerCase());
      if (!/^Dialogue:/i.test(l) || !cols.length) continue;
      const f = l.slice(9).split(','), at = (n) => f[cols.indexOf(n)]?.trim() || '';
      const t = f.slice(cols.indexOf('text')).join(',');
      if (/\\p[1-9]/.test(t)) continue;   // a drawing, not words
      out.push({ a: sec(at('start')), b: sec(at('end')), t: t.replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ').trim() });
    }
  } else if (/^\s*\{\d+\}\{\d*\}/.test(s)) {
    for (const l of s.split('\n')) {
      const m = l.match(/^\{(\d+)\}\{(\d*)\}(.*)/); if (!m) continue;
      if (m[1] === '1' && m[2] === '1' && +m[3]) { fps = +m[3]; continue; }
      out.push({ a: m[1] / fps, b: (m[2] || +m[1] + fps * 3) / fps, t: m[3].replace(/\{[^}]*\}/g, '').replace(/\|/g, '\n') });
    }
  } else {
    for (const block of s.split(/\n\s*\n/)) {
      const l = block.split('\n'), i = l.findIndex((x) => x.includes('-->')); if (i < 0) continue;
      const [a, b] = l[i].split('-->');
      out.push({ a: sec(a), b: sec(b.trim().split(/\s+/)[0]), t: l.slice(i + 1).join('\n').replace(/<(?!\/?[ibu]>)[^>]*>|\{\\[^}]*\}/g, '').trim() });
    }
  }
  return out.filter((c) => c.t && c.b > c.a).sort((x, y) => x.a - y.a);
}
/** the lines that are up at time t */
export const at = (cues, t) => cues.filter((c) => c.a <= t && t < c.b);
/** <i>, <b>, <u> become elements; everything else stays text, so a file cannot put markup on the page */
export function words(node, t) {
  let into = node;
  for (const p of t.split(/(<\/?[ibu]>|\n)/)) {
    if (p === '\n') into.append(document.createElement('br'));
    else if (/^<[ibu]>$/.test(p)) { const e = document.createElement(p[1]); into.append(e); into = e; }
    else if (/^<\/[ibu]>$/.test(p)) { if (into !== node) into = into.parentNode; }
    else if (p) into.append(p);
  }
}
/** bytes of a dropped file, whatever wrote it */
export const decode = (b) => { try { return new TextDecoder(b[0] === 0xff ? 'utf-16le' : b[0] === 0xfe ? 'utf-16be' : 'utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } };
