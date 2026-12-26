// The second half of plug, without the page: a CLAP plug-in in C, compiled by the computer's clang together with a small
// test host (sim/host.h) that calls it as a DAW would. Node tests import this file.
import { fill } from '../../core/fill.js';
import { runLab, passed, clean } from '../iron/lab.js';

export const S = String.raw;
export { passed, clean };

const GONE = { ok: false, missing: ['clang'], stage: 'missing', output: 'This step uses clang, which isn\'t on this computer. Read it, and go on.' };
const NO_CLANG = /xcode-select|no developer tools|no C compiler|unsupported option .-fsanitize|'pthread\.h' file not found/i;

/** a test's body -> the hidden half of the program: the host, the test's own helpers, main() */
export const harness = (body, helpers = '') => `#include "host.h"\n${helpers}\nint main(void)\n{\n    ww_begin();\n${body}\n    ww_end();\n    return 0;\n}\n`;
/** the same for steps that need no host (and for the thread sanitizer, which gets one file and no include folder) */
export const plain = (body, helpers = '') => harness(body, helpers).replace('#include "host.h"\n', '');

/** run a step; where clang is missing the answer says so, and the app lets the learner go on */
export async function runDeep(ww, code, step = {}) {
  const near = { ...ww, api: (name, a) => ww.api(name, name === 'c.run' ? { ...a, includes: ['tracks/plug/sim'] } : a) };
  const r = await runLab(near, code, step);
  if (r.missing) return { ...r, ok: false, stage: 'missing', output: GONE.output };
  if (!r.samples && !(r.tests || []).length && NO_CLANG.test(`${r.error || ''}\n${r.errors || ''}\n${r.output || ''}`)) return { ...GONE };
  return r;
}

/** one editor step: src holds the answer and the start together (core/fill.js) */
export const step = ({ src, check = passed, ...rest }) => ({ ...rest, ...fill(src), check });
