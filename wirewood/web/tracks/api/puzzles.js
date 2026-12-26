import { S, code } from './lib.js';

const p = (id, title, say, task, src, probes, hints) => ({ id, title, bench: 'python', lang: 'python', ...code(say, task, src, probes, hints) });

export default [
  p('api-x-query', 'query strings', '<p>The part of a URL after <code>?</code> is <code>key=value</code> pairs joined by <code>&amp;</code>. <code>%20</code> and <code>+</code> stand for a space. A key may repeat.</p>',
    'Write <code>query(path)</code> returning a dictionary of lists. <code>urllib.parse</code> is allowed.',
    S`⟪from urllib.parse import urlsplit, parse_qs

def query(path):
    return parse_qs(urlsplit(path).query)¦def query(path):
    return {}⟫
`, [['query("/s?q=sea+wall&tag=a&tag=b%20c")', v => JSON.stringify(v.q) === '["sea wall"]' && JSON.stringify(v.tag) === '["a","b c"]' || 'Got ' + JSON.stringify(v)]], ['<code>urlsplit(path).query</code>, then <code>parse_qs</code>.']),
  p('api-x-varint', 'read a varint', '<p>The reverse of the encoder: seven bits a byte, lowest first, top bit means more.</p>',
    'Return <code>(number, bytes used)</code> from the start of <code>b</code>.',
    S`def read(b):
    ⟪n = 0
    for i, x in enumerate(b):
        n |= (x & 0x7f) << (7 * i)
        if x < 128:
            return n, i + 1
    raise ValueError("cut off")¦return b[0], 1⟫
`, [['read(bytes([0x96, 0x01, 0x55]))', [150, 2]], ['read(bytes([5]))', [5, 1]], ['read(bytes([0x80, 0x80, 0x01]))', [16384, 3]]], ['Shift each group left by 7 times its position.']),
  p('api-x-gcra', 'one number per caller', '<p>A limiter can keep one number for each caller: the time at which their bucket would be full again. Each request costs <code>1 / rate</code> seconds. Allow it if the new value is at most <code>size / rate</code> ahead of now.</p>',
    'Return <code>(allowed, new_full_time)</code>. A refused request costs nothing.',
    S`def check(full, now, rate, size):
    ⟪new = max(full, now) + 1 / rate
    if new - now > size / rate:
        return False, full
    return True, new¦return True, full⟫
`, [['(lambda f, out: [(lambda r: (out.append(r[0]), r[1]))(check(0, 0, 1, 2))[1]] and None)(0, []) or [check(0, 0, 1, 2), check(1, 0, 1, 2), check(2, 0, 1, 2), check(2, 1, 1, 2)]', [[true, 1], [true, 2], [false, 2], [true, 3]]]], ['Start from the later of <code>full</code> and <code>now</code>.']),
];
