// The 'file' bench: the editor holds a Dockerfile, a manifest or a unit file; a main.py beside it
// reads that file, runs it in a simulation, and the check asks main.py what happened.
import { python, pythonBench } from '../../core/benches/python.js';
import { ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { YAML, DOCKER, KUBE, HCL } from './sims.js';

export const withFile = (s, code) => ({ ...s, py: { ...s.py, files: { ...s.py.files, [s.file]: code } } });
export function fileBench(base) {
  return (el, ww, ctx) => {
    const b = pythonBench(base)(el, ww, ctx);
    return { ...b, run: (code, s) => b.run(null, withFile(s, code)) };
  };
}
/** a step whose editor is a file: onFile(name, lang, runner, source, questions, more files) */
export const onFile = (file, lang, runner, src, list, files = {}) => ({
  bench: 'file', lang, file, ...fill(src), ...ask(list, { files: { ...files, 'main.py': runner } }),
});
export const YML = { 'miniyaml.py': YAML };
export const DK = { 'dockersim.py': DOCKER };
export const KB = { 'miniyaml.py': YAML, 'minikube.py': KUBE };
export const TF = { 'minihcl.py': HCL };
export { python };
