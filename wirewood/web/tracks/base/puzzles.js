import { S, code } from '../api/lib.js';

const p = (id, title, say, task, src, probes, hints) => ({ id, title, bench: 'python', lang: 'python', ...code(say, task, src, probes, hints) });

export default [
  p('base-x-ring', 'a hash ring', '<p><b>Consistent hashing</b> spreads keys over servers so that adding one moves few keys. Servers and keys get places on a circle; a key belongs to the next server clockwise.</p>',
    'Write <code>owner</code>. <code>ring</code> is a sorted list of (place, server).',
    S`from bisect import bisect_left

def owner(ring, place):
    ⟪i = bisect_left(ring, (place,))
    return ring[i % len(ring)][1]¦return ring[0][1]⟫
`, [['[owner([(10,"a"),(50,"b")], x) for x in (5, 10, 11, 60)]', ['a', 'a', 'b', 'a']]], ['Past the last server, wrap to the first.']),
  p('base-x-gaps', 'gaps and islands', '<p>Recording days are a list of day numbers. Find the longest run of days in a row.</p>',
    'Return its length.',
    S`def streak(days):
    ⟪have, best = set(days), 0
    for d in have:
        if d - 1 not in have:
            n = 1
            while d + n in have:
                n += 1
            best = max(best, n)
    return best¦return len(days)⟫
`, [['[streak([3,4,5,9,10]), streak([]), streak([2,2,3]), streak([7,1,6,5])]', [3, 0, 2, 3]]], ['Start counting only where the day before is missing.']),
  p('base-x-merge', 'last write wins', '<p>Two copies of a settings store were changed apart. Each value carries a time. Merge them: the later time wins, and on a tie the larger value, so both sides agree.</p>',
    'Write <code>merge</code>. Each store maps key to (time, value).',
    S`def merge(a, b):
    ⟪return {k: max(x[k] for x in (a, b) if k in x)
            for k in a.keys() | b.keys()}¦return {**a, **b}⟫
`, [['merge({"x": (2, "a"), "y": (1, "p")}, {"x": (1, "b"), "y": (1, "q"), "z": (0, "r")})', v => JSON.stringify([v.x, v.y, v.z]) === '[[2,"a"],[1,"q"],[0,"r"]]' || 'Got ' + JSON.stringify(v)], ['merge({"x": (1, "b")}, {"x": (1, "a")}) == merge({"x": (1, "a")}, {"x": (1, "b")})', true]], ['Tuples compare time first, then value.']),
];
