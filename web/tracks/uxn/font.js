// A tiny 5x7 lowercase font as uxn sprites: eight bytes a letter, one byte a row, a 1 bit is ink.
// fontTal() writes it out as Uxntal, so a lesson's program can carry its own letters.
const G = {
  ' ': [],
  a: ['', '', ' ### ', '    #', ' ####', '#   #', ' ####'],
  b: ['#    ', '#    ', '#### ', '#   #', '#   #', '#   #', '#### '],
  c: ['', '', ' ### ', '#    ', '#    ', '#    ', ' ### '],
  d: ['    #', '    #', ' ####', '#   #', '#   #', '#   #', ' ####'],
  e: ['', '', ' ### ', '#   #', '#####', '#    ', ' ### '],
  f: ['  ## ', ' #   ', '#### ', ' #   ', ' #   ', ' #   ', ' #   '],
  g: ['', '', ' ####', '#   #', ' ####', '    #', ' ### '],
  h: ['#    ', '#    ', '#### ', '#   #', '#   #', '#   #', '#   #'],
  i: ['  #  ', '', ' ##  ', '  #  ', '  #  ', '  #  ', ' ### '],
  j: ['   # ', '', '  ## ', '   # ', '   # ', '#  # ', ' ##  '],
  k: ['#    ', '#    ', '#  # ', '# #  ', '##   ', '# #  ', '#  # '],
  l: [' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  m: ['', '', '## # ', '# # #', '# # #', '# # #', '# # #'],
  n: ['', '', '#### ', '#   #', '#   #', '#   #', '#   #'],
  o: ['', '', ' ### ', '#   #', '#   #', '#   #', ' ### '],
  p: ['', '', '#### ', '#   #', '#### ', '#    ', '#    '],
  q: ['', '', ' ####', '#   #', ' ####', '    #', '    #'],
  r: ['', '', '# ## ', '##  #', '#    ', '#    ', '#    '],
  s: ['', '', ' ####', '#    ', ' ### ', '    #', '#### '],
  t: [' #   ', ' #   ', '#### ', ' #   ', ' #   ', ' #  #', '  ## '],
  u: ['', '', '#   #', '#   #', '#   #', '#   #', ' ####'],
  v: ['', '', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  w: ['', '', '#   #', '# # #', '# # #', '# # #', ' # # '],
  x: ['', '', '#   #', ' # # ', '  #  ', ' # # ', '#   #'],
  y: ['', '', '#   #', '#   #', ' ####', '    #', ' ### '],
  z: ['', '', '#####', '   # ', '  #  ', ' #   ', '#####'],
};

/** the eight bytes of a letter */
export function glyph(ch) {
  const rows = G[ch] || [];
  const out = [];
  for (let r = 0; r < 8; r++) {
    const s = (rows[r] || '').padEnd(5);
    let b = 0;
    for (let c = 0; c < 5; c++) if (s[c] === '#') b |= 0x40 >> c;     // columns 1-5 of 8: a gap each side
    out.push(b);
  }
  return out;
}

const hx = b => b.toString(16).padStart(2, '0');
/** the font as Uxntal: blank, then a to z, two shorts and two shorts per letter */
export function fontTal(label = 'font') {
  const lines = [`@${label} ( a blank for space, then a to z: 8 bytes each )`];
  for (const ch of ' abcdefghijklmnopqrstuvwxyz') {
    const g = glyph(ch).map(hx);
    lines.push(`\t${g[0]}${g[1]} ${g[2]}${g[3]} ${g[4]}${g[5]} ${g[6]}${g[7]} ( ${ch === ' ' ? 'space' : ch} )`);
  }
  return lines.join('\n');
}
