import assert from 'node:assert';
import { fill } from '../web/core/fill.js';
assert.deepEqual(fill('\na\n⟪b\nc¦pass⟫\n⟪d¦⟫'), { solution: 'a\nb\nc\nd', code: 'a\npass\n' });
assert.throws(() => fill('⟪a'));
console.log('fill: all good');
