// node kit/themes/sync.mjs          svg/*.svg into the tables of themes.js and Themes.h, then into the apps' copies
// node kit/themes/sync.mjs --check  only says whether all of them are in step (exit 1 if not)
// An app takes part once it holds a copy: put the file there by hand the first time.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import './themes.js';
const here = new URL('./', import.meta.url), at = p => new URL(p, here), T = globalThis.BordThemes, check = process.argv.includes('--check');
const COPIES = {
  'themes.js': ['tongval/web/themes.js', 'wirewood/web/core/themes.js', 'flugschreiber/web/js/themes.js', 'putz/Resources/themes.js', 'warteschleife/web/js/bord-themes.js'],
  'Themes.h': ['umleitung/Source/ui/Themes.h', 'putz/cross/Source/Themes.h'],
};
const names = readdirSync(at('svg/')).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
const rows = names.map(n => { const s = T.parse(readFileSync(at(`svg/${n}.svg`), 'utf8')); if (!s) throw new Error(n + ' is not a theme'); return [n, T.SLOTS.map(k => s[k].slice(1)).join(' ')]; });
const tables = {
  'themes.js': rows.map(([n, c]) => `    '${n}': '${c}',`).join('\n'),
  'Themes.h': rows.map(([n, c]) => `    { "${n}", "${c}" },`).join('\n'),
};
let off = 0;
const put = (url, text) => { if (readFileSync(url, 'utf8') === text) return; off++; console.log((check ? 'out of step: ' : 'wrote ') + url.pathname); if (!check) writeFileSync(url, text); };
for (const [file, table] of Object.entries(tables)) {
  const text = readFileSync(at(file), 'utf8').replace(/(\/\/ <bundled>\n)[^]*?( *\/\/ <\/bundled>)/, (_, a, b) => a + table + '\n' + b);
  put(at(file), text);
  for (const c of COPIES[file]) if (existsSync(at('../../' + c))) put(at('../../' + c), text);
}
console.log(`${names.length} themes, ${off ? off + ' file(s) ' + (check ? 'out of step' : 'written') : 'all in step'}`);
if (check && off) process.exit(1);
