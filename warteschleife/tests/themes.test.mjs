import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES } from '../web/js/themes.js';

// WCAG contrast of two #rrggbb colours
const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('the faint ink of every own theme is readable on its field', () => {
  for (const [name, t] of Object.entries(THEMES)) if (Array.isArray(t)) t.forEach((s, i) => {
    assert.ok(ratio(s[4], s[0]) >= 4.5, `${name} ${i ? 'light' : 'dark'}: ${s[4]} on ${s[0]} is ${ratio(s[4], s[0]).toFixed(2)}`);
  });
});
