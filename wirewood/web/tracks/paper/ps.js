// Helpers for running PostScript through Ghostscript and reading what comes back. No DOM: node tests use it.
//
// The bench wraps your program: a few lines before it make the page 400 x 400 points, drawn at twice
// the resolution so it's crisp (your coordinates don't change: 1 unit is still 1 point), and catch
// errors so whatever you drew before the error still shows. A line after it prints what's left on
// the operand stack, and turns the page out if you didn't say showpage.

export const K = 2;                    // pixels per point in the picture
export const PAGE = [400, 400];        // the bench's page, in points

export function prefix(k = K, [w, h] = PAGE) {
  return [
    `/ww-k ${k} def`,
    '/ww-spd /setpagedevice load def  /ww-sp /showpage load def  /ww-im /initmatrix load def  /ww-ig /initgraphics load def',
    '/ww-shown false def',
    '/setpagedevice { dup /PageSize known { dup /PageSize get aload pop ww-k mul exch ww-k mul exch 2 array astore 1 index exch /PageSize exch put } if ww-spd ww-k ww-k scale } bind def',
    '/showpage { /ww-shown true store ww-sp } bind def',
    '/initmatrix { ww-im ww-k ww-k scale } bind def  /initgraphics { ww-ig ww-k ww-k scale } bind def',
    '/ww-he errordict /handleerror get def',
    'errordict /handleerror { $error begin (\\n%%wwerror ) print errorname =only ( ) print /command load =only (\\n%%wwstack\\n) print ostack aload length { == } repeat end ww-shown not { ww-sp } if ww-he } put',
    `<< /PageSize [${w * k} ${h * k}] >> ww-spd ww-k ww-k scale`,
    '',
  ].join('\n');
}
export const SUFFIX = '\n(\\n%%wwstack\\n) print pstack ww-shown not { showpage } if\n';

const utf8len = s => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : Buffer.byteLength(s));

/** your code, wrapped for drawing; `skip` is how many bytes come before your first line */
export function wrapForPage(code) { const p = prefix(); return { text: p + code + SUFFIX, skip: utf8len(p) }; }

/** the line (1-based) a byte position in your code falls on */
export function lineAt(code, bytePos) {
  if (!(bytePos >= 0)) return undefined;
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(code) : Buffer.from(code);
  const upto = bytes.slice(0, Math.max(0, Math.min(bytes.length, bytePos - 1)));
  const text = typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(upto) : Buffer.from(upto).toString();
  return text.split('\n').length;
}

/** Ghostscript's error names, said kindly */
export function friendly(name, command) {
  const c = command ? `"${command}"` : 'a word';
  switch (name) {
    case 'undefined': return `PostScript doesn't know the word ${c}. Is it spelled right (capitals count)? If it's yours, was it defined with /name { ... } def before this line?`;
    case 'stackunderflow': return `${c} wanted more things on the stack than there were. Check what it takes, and the order.`;
    case 'typecheck': return `${c} got the wrong kind of thing: a number where it wanted a name or a string, or the other way round.`;
    case 'rangecheck': return `${c} got a number out of range (an array index past the end? a negative size?).`;
    case 'nocurrentpoint': return `${c} needs a current point: start the path with x y moveto first.`;
    case 'syntaxerror': return 'Something isn\'t closed: a { without its }, or a ( without its ).';
    case 'undefinedresult': return `${c} made a number with no answer (dividing by 0?).`;
    case 'limitcheck': return `${c} went past a limit (a path with too many points?).`;
    case 'invalidfont': return `${c}: that font name isn't one Ghostscript has. Try /Helvetica or /Times-Roman.`;
    default: return `${name}${command ? ' in ' + command : ''}`;
  }
}

/** splits Ghostscript's text output into what you printed, the stack left over, and any error */
export function parseOutput(stdout = '', code = '', skip = 0) {
  let printed = stdout, stack = [], error = null;
  const e = stdout.indexOf('\n%%wwerror ');
  const s = stdout.indexOf('%%wwstack\n');
  if (e >= 0) {
    printed = stdout.slice(0, e);
    const head = stdout.slice(e + 11).split('\n')[0];
    const [name, ...rest] = head.trim().split(' ');
    const command = rest.join(' ').replace(/^--|--$/g, '').replace(/^\//, '');
    const pos = +((stdout.match(/Current file position is (\d+)/) || [])[1]);
    const line = pos ? lineAt(code, pos - skip) : undefined;
    error = { name, command, line: line > 0 && line <= code.split('\n').length ? line : undefined, message: friendly(name, command) };
  } else if (s >= 0) printed = stdout.slice(0, s).replace(/\n$/, '');
  if (s >= 0) {
    const tail = stdout.slice(s + 10);
    const end = tail.search(/\nError: |^Error: /m);
    stack = (end >= 0 ? tail.slice(0, end) : tail).split('\n').map(x => x.trim()).filter(Boolean).reverse();   // bottom first
  }
  if (!error) {                                                   // an error our handler didn't catch
    const m = stdout.match(/Error: \/(\w+) in (\S+)/);
    if (m) { error = { name: m[1], command: m[2].replace(/^--|--$/g, '').replace(/^\//, ''), message: friendly(m[1], m[2].replace(/^--|--$/g, '').replace(/^\//, '')) }; printed = stdout.slice(0, stdout.indexOf('Error: ')); }
  }
  return { printed: printed.replace(/^\n+/, ''), stack, error };
}

/** for programs that print bytes (as: 'stdout'): did Ghostscript append an error to them? */
export function stdoutError(bytes, code = '') {
  const n = bytes.length, from = Math.max(0, n - 4000);
  let tail = '';
  for (let i = from; i < n; i++) tail += String.fromCharCode(bytes[i]);
  const k = tail.lastIndexOf('Error: /');
  if (k < 0) return null;
  const m = tail.slice(k).match(/Error: \/(\w+) in (\S+)/);
  const pos = +((tail.match(/Current file position is (\d+)/) || [])[1]);
  const name = m ? m[1] : 'error', command = m ? m[2].replace(/^--|--$/g, '').replace(/^\//, '') : '';
  return { name, command, line: pos ? lineAt(code, pos) : undefined, message: friendly(name, command), at: from + k };
}

/** the bytebeat from bytebeat.ps, in JavaScript: t * ((t >> 5) | (t >> 8)), low 8 bits */
export const bytebeat = t => (t * ((t >> 5) | (t >> 8))) & 255;

/**
 * Looks at a picture of the page in PostScript's own terms (points, origin bottom-left).
 * img: { width, height, data } with 4 bytes (RGBA) a pixel, like a canvas's ImageData.
 *   ink(x, y, w, h)  how much of that box isn't white paper, 0..1
 *   pixel(x, y)      [r, g, b] (0..255) at a point
 */
export function pageLooker(img, k = K) {
  const W = img.width / k, H = img.height / k, d = img.data;
  const at = (x, y) => {
    const px = Math.max(0, Math.min(img.width - 1, Math.round(x * k))), py = Math.max(0, Math.min(img.height - 1, Math.round((H - y) * k)));
    return (py * img.width + px) * 4;
  };
  return {
    W, H,
    pixel(x, y) { const i = at(x, y); return [d[i], d[i + 1], d[i + 2]]; },
    ink(x, y, w = 1, h = 1) {
      let n = 0, on = 0;
      const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
      for (let py = Math.floor((H - y1) * k); py < Math.ceil((H - y0) * k); py++)
        for (let px = Math.floor(x0 * k); px < Math.ceil(x1 * k); px++) {
          const i = (py * img.width + px) * 4; n++;
          if (d[i] + d[i + 1] + d[i + 2] < 735) on++;
        }
      return n ? on / n : 0;
    },
  };
}
