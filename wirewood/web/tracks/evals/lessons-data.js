// Chapter 1: pipelines and data quality.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

const pipe = {
  id: 'pipe', title: 'pipelines you can run twice', minutes: 30, bench: 'python', lang: 'python',
  chapter: 'data', chapterNote: 'before you measure anything',
  blurb: 'extract, transform, load, and surviving a rerun',
  steps: [
    {
      fig: { kind: 'graph', directed: true, nodes: [{ id: 'extract', x: 0, y: 0 }, { id: 'transform', x: 1, y: 0 }, { id: 'load', x: 2, y: 0 }], edges: [['extract', 'transform'], ['transform', 'load']] },
      say: `<p>A recorder leaves a text log: one line for each take, with a date, a name and a length. You want a table you can ask
        questions of. Getting it there has three parts: <b>extract</b> the raw lines, <b>transform</b> them into clean records,
        <b>load</b> them into the place you query. Together that is a <b>pipeline</b>, often called ETL.</p>
        <p>Every score you compute later rests on a table like this one.</p>`,
      task: 'Write <code>transform(line)</code>: a dict with <code>date</code>, <code>name</code> (no spaces around it, lower case) and <code>seconds</code> from <code>m:ss</code>.',
      ...fill(S`
RAW = ["2026-03-01, Rain Roof ,1:02",
       "2026-03-01,tram,0:18"]

def transform(line):
    ⟪date, name, length = line.split(",")
    m, s = length.split(":")
    return {"date": date, "name": name.strip().lower(),
            "seconds": int(m) * 60 + int(s)}¦return line.split(",")⟫

for line in RAW:
    print(transform(line))
`),
      ...ask([['transform(RAW[0])', g => g && g.date === '2026-03-01' && g.name === 'rain roof' && g.seconds === 62 || 'I want date 2026-03-01, name “rain roof”, seconds 62.'], ['transform("2026-01-02,x,10:05")["seconds"]', 605]]),
      hints: ['split(",") gives three parts, and split(":") two.'],
    },
    {
      say: `<p>Pipelines fail halfway and get run again. If loading just appends, the second run doubles the rows. Give each record a
        <b>key</b>, something that says which real thing it is, and let loading replace what has that key. A step you can repeat with
        no further effect is <b>idempotent</b>.</p>`,
      task: 'Write <code>load(table, rows)</code>. The table is a dict; the key is date and name together.',
      ...fill(S`
def load(table, rows):
    ⟪for r in rows:
        table[(r["date"], r["name"])] = r¦for r in rows:
        table[len(table)] = r⟫
    return table

rows = [{"date": "d1", "name": "tram", "seconds": 18},
        {"date": "d2", "name": "tram", "seconds": 40}]
`),
      ...ask([['len(load(load({}, rows), rows))', 2, 'Loading twice must give the same table as loading once.'], ['len(load({}, rows))', 2, 'Two dates are two takes.'],
        ['[r["seconds"] for r in load(load({}, rows), [{"date": "d1", "name": "tram", "seconds": 19}]).values()]', g => g && [...g].sort().join() === '19,40' || 'A corrected row should replace the old one.']]),
      hints: ['table[(date, name)] = row'],
    },
    {
      say: `<p>Data arrives late, or your transform had a bug for a week. Running the pipeline again over past days is a <b>backfill</b>.
        It is easy when each day's input is kept unchanged and each day's output can be replaced whole.</p>`,
      task: 'Write <code>backfill(out, raw, days, transform)</code>: rebuild the output of each listed day from its raw lines. A day with no raw input is left alone and returned in a list of the missing ones.',
      ...fill(S`
def backfill(out, raw, days, transform):
    missing = []
    ⟪for d in days:
        if d not in raw:
            missing.append(d)
            continue
        out[d] = [transform(x) for x in raw[d]]¦for d in days:
        out.setdefault(d, []).extend(
            transform(x) for x in raw.get(d, []))⟫
    return missing

raw = {"mon": ["a", "b"], "tue": ["c"]}

def run(times):
    out = {"mon": ["old"], "sun": ["keep"]}
    for _ in range(times):
        miss = backfill(out, raw, ["mon", "tue", "sat"],
                        str.upper)
    return out, miss
`),
      ...ask([['run(1)[0]["mon"]', ['A', 'B'], 'The old output of that day should be replaced.'], ['run(3)[0]["mon"]', ['A', 'B'], 'Three runs must look like one.'], ['run(1)[0]["sun"]', ['keep']], ['run(1)[1]', ['sat']], ['"sat" in run(1)[0]', false]]),
      hints: ['Assign the whole list for a day. Don’t append to what is there.'],
    },
    {
      say: `<p>The order of work matters when something breaks.</p>`,
      quiz: {
        q: 'Your transform turns out to have dropped all takes over ten minutes, for a month. What saves you?',
        options: ['The loaded table', 'The untouched raw files, so you can fix the code and backfill', 'A faster computer', 'Editing the missing rows by hand'],
        answer: 1, why: 'Right. Keep raw data as it arrived and treat everything after it as something you can rebuild.',
        wrong: { 0: 'The rows never got there.', 2: 'Speed returns nothing that was thrown away.', 3: 'The next run would not know about your edits.' },
      },
    },
  ],
};

const quality = {
  id: 'quality', title: 'data you can trust', minutes: 35, bench: 'python', lang: 'python',
  blurb: 'schemas, duplicates and drift',
  steps: [
    {
      say: `<p>Bad rows rarely crash anything. A length of -3, a date in the wrong order or an empty name flows on and bends your results.
        A <b>schema check</b> states what a good row looks like and sets the others aside with the reason, so you can count them.</p>`,
      task: 'Write <code>split_rows(rows)</code> returning <code>(good, bad)</code>, where bad holds <code>(row, field)</code>. A label is <code>"rain"</code> or <code>"traffic"</code>; seconds is a positive whole number.',
      ...fill(S`
def split_rows(rows):
    good, bad = [], []
    for r in rows:
        ⟪s = r.get("seconds")
        if r.get("label") not in ("rain", "traffic"):
            bad.append((r, "label"))
        elif type(s) is not int or s <= 0:
            bad.append((r, "seconds"))
        else:
            good.append(r)¦good.append(r)⟫
    return good, bad

rows = [{"label": "rain", "seconds": 5},
        {"label": "Rain?", "seconds": 5},
        {"label": "rain", "seconds": -3},
        {"label": "traffic", "seconds": "7"},
        {"label": "traffic"}]
`),
      ...ask([['len(split_rows(rows)[0])', 1], ['[f for _, f in split_rows(rows)[1]]', ['label', 'seconds', 'seconds', 'seconds']]]),
      hints: ['r.get("seconds") gives None when the field is absent.'],
    },
    {
      say: `<p>Duplicates weigh some examples twice. Worse, a copy that sits in both your training data and your test data lets a model
        score by memory. Exact copies are easy. <b>Near copies</b> differ by a comma or a capital. One cheap measure: cut each text
        into runs of three words, and compare the two sets by <b>Jaccard similarity</b>, shared over total.</p>`,
      task: 'Write <code>shingles(text)</code>, ignoring case and punctuation, and <code>jaccard(a, b)</code> on two texts.',
      ...fill(S`
import re

def shingles(text, n=3):
    ⟪w = re.findall(r"[a-z0-9]+", text.lower())
    return {tuple(w[i:i + n])
            for i in range(max(1, len(w) - n + 1))}¦return set(text.split())⟫

def jaccard(a, b):
    ⟪x, y = shingles(a), shingles(b)
    return len(x & y) / len(x | y)¦return float(a == b)⟫

a = "Heavy rain on the tin roof at night."
b = "heavy rain on the tin roof, at night"
c = "A tram bell rings twice at the corner."
`),
      ...ask([['jaccard(a, b)', 1], ['jaccard(a, c)', 0], ['len(shingles("one two three four"))', 2], ['jaccard(a, a.replace("night", "noon"))', 5 / 7]]),
      hints: ['re.findall(r"[a-z0-9]+", text.lower()) gives the words.', '& is shared, | is all.'],
    },
    {
      fig: { kind: 'plot', title: 'length of takes: last spring and this week (made-up data)', xlabel: 'bin', series: [{ name: 'spring', x: [1, 2, 3, 4], y: [0.4, 0.3, 0.2, 0.1] }, { name: 'this week', x: [1, 2, 3, 4], y: [0.1, 0.2, 0.3, 0.4] }] },
      say: `<p><b>Drift</b> is the data changing under you: a new microphone, a new season, other users. Compare the share in each bin
        with a reference period. One common number is the <b>population stability index</b>, the sum over bins of
        <code>(new - old) * ln(new
            / old)</code>. It is 0 when nothing moved. Where to raise an alarm is a choice you tune to your own
        data.</p>`,
      task: 'Write <code>psi(old, new)</code> from two lists of counts. Add a tiny number to each share so that an empty bin doesn’t break the logarithm.',
      ...fill(S`
import math

def psi(old, new, eps=1e-6):
    ⟪total = 0
    for a, b in zip(old, new):
        p = a / sum(old) + eps
        q = b / sum(new) + eps
        total += (q - p) * math.log(q / p)
    return total¦return sum(new) - sum(old)⟫

print(psi([40, 30, 20, 10], [10, 20, 30, 40]))
`),
      ...ask([['abs(psi([4, 3, 2], [40, 30, 20])) < 1e-9', true, 'The same shares, ten times the rows, is no drift. Compare shares.'], ['round(psi([40, 30, 20, 10], [10, 20, 30, 40]), 3)', 0.913], ['psi([5, 5], [10, 0]) > 1', true]]),
      hints: ['Turn counts into shares first.'],
    },
    {
      say: `<p>An alarm says that something changed. It doesn't say what to do.</p>`,
      quiz: {
        q: 'Drift on “length of take” jumps on one day. What first?',
        options: ['Retrain the model', 'Look at raw rows from that day and ask what changed upstream', 'Raise the alarm threshold', 'Delete the day'],
        answer: 1, why: 'Right. It may be a real change, a new device, or a bug that writes milliseconds. Each needs a different answer.',
        wrong: { 0: 'Training on a bug teaches the bug.', 2: 'That hides it without explaining it.', 3: 'You may be deleting the truth.' },
      },
    },
  ],
};

export default [pipe, quality];
