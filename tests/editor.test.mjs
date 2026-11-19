// The editor's bracket checker (what the status line warns about).
import assert from 'node:assert';
const { balance } = await import('../web/core/editor.js');
assert.equal(balance('tone(440, 1)\n', 'js'), null);
assert.deepEqual(balance('tone(440, 1\nprint(2)', 'js'), [1, 'this ( is never closed (a ) is missing)']);
assert.deepEqual(balance('for (let i = 0; i < 4; i++) {\n  x(i)\n]', 'js')[0], 3);
assert.equal(balance('print(")")', 'js'), null, 'brackets inside text are not counted');
assert.equal(balance('// (\nprint(1)', 'js'), null, 'brackets in comments are not counted');
assert.deepEqual(balance("print('hi)", 'js'), [1, "this ' isn't closed on its line"]);
assert.equal(balance('int main(void) { return 0; } /* ( */', 'c'), null);
assert.equal(balance('( a comment ) #18 DEO [ x ]', 'tal'), null);
assert.equal(balance(': sq ( n -- n ) dup * ;', 'forth'), null, 'forth is not checked');
assert.equal(balance('% (\n0 0 moveto (text) show', 'ps'), null);
assert.equal(balance('(%stdout) (w) file', 'ps'), null, 'a % inside a PostScript string is not a comment');
assert.equal(balance('(a (nested) string) show', 'ps'), null);
console.log('editor: all good');
