// er301, the deep chapter: what its lesson files share. object() writes the parts of an ER-301 object that are always
// the same (ports, constructor, the class around process()), so a lesson only holds what it's about; and the checks' ears.
import { measure } from '../iron/clang.js';
import { bandPower } from './deep.js';

const member = n => 'm' + n.replace(/\W/g, '');
const local = n => { const s = n.replace(/\W/g, ''); return s === 'VOct' ? 'voct' : s[0].toLowerCase() + s.slice(1); };

/** the source of one od::Object. ins, outs: port names; params: { Name: '1.0f' }; the rest is text put in its place. */
export function object(name, note, { ins = ['In'], outs = ['Out'], params = {}, inc = '', above = '', make = '', gone = '', pub = '', keep = '' }, body) {
  const add = (what, list) => list.map(n => `    add${what}(${member(n)});\n`).join('');
  return `#include <od/objects/Object.h>
#include <od/config.h>
${inc}
${above ? above + '\n' : ''}// ${note}
class ${name} : public od::Object
{
public:
  ${name}()
  {
${add('Input', ins)}${add('Output', outs)}${add('Parameter', Object.keys(params))}${make}  }
  virtual ~${name}() {${gone ? '\n' + gone + '  ' : ''}}
${pub ? '\n' + pub : ''}
#ifndef SWIGLUA
  virtual void process()
  {
${[...ins, ...outs].map(n => `    float *${local(n)} = ${member(n)}.buffer();\n`).join('')}${body}  }

${ins.map(n => `  od::Inlet ${member(n)}{"${n}"};\n`).join('')}${outs.map(n => `  od::Outlet ${member(n)}{"${n}"};\n`).join('')}${Object.entries(params).map(([n, v]) => `  od::Parameter ${member(n)}{"${n}", ${v}};\n`).join('')}#endif

private:
${keep.replace(/^(?=[^⟫\n])/gm, '  ')}};
`;
}

export const heard = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.error ? r.error : r.samples ? null : 'No sound came back.');
export const lintErr = r => { const e = (r.lint || []).find(l => l[2] === 'error'); return e ? `line ${e[0]}: ${e[1]}` : null; };
export const seg = (r, a, b) => measure(r.samples, r.sr, a * r.sr, b * r.sr);
/** how loud the rig's noise is between two frequencies, in dB: 0 is as loud as it went in */
export const bandDb = (r, lo, hi, from = 0.1) => 10 * Math.log10(bandPower(r.samples, r.sr, lo, hi, from * r.sr) / (hi - lo) * 24000 * 12 + 1e-12);
/** where the clicks are: the sample numbers where the sound rises above 0 */
export const edges = r => { const out = []; for (let i = 0; i < r.samples.length; i++) if (r.samples[i] > 0.01 && !(r.samples[i - 1] > 0.01)) out.push(i); return out; };
