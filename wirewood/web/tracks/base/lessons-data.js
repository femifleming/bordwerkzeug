// Chapter 1: asking a database questions, and what a big one adds.
import { S, code, quiz, lesson } from '../api/lib.js';

const STUDIO = S`import sqlite3
db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE places(id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE takes(id INTEGER PRIMARY KEY, place_id INTEGER,
                   title TEXT, seconds INTEGER, day TEXT);
INSERT INTO places VALUES (1,'harbour'),(2,'tunnel'),
  (3,'marsh'),(4,'rooftop');
INSERT INTO takes VALUES
  (1,1,'gulls',40,'2026-03-01'),(2,1,'chains',95,'2026-03-02'),
  (3,2,'drip',200,'2026-03-02'),(4,2,'train',35,'2026-03-05'),
  (5,3,'frogs',180,'2026-03-06'),(6,1,'foghorn',60,'2026-03-07'),
  (7,NULL,'hum',20,'2026-03-08');
""")
def run(sql):
    return db.execute(sql).fetchall()
`;
const studio = { files: { 'studio.py': STUDIO } };
const tables = { kind: 'table', title: 'takes (places are: 1 harbour, 2 tunnel, 3 marsh, 4 rooftop)', columns: ['id', 'place_id', 'title', 'seconds', 'day'], rows: [[1, 1, 'gulls', 40, '2026-03-01'], [2, 1, 'chains', 95, '2026-03-02'], [3, 2, 'drip', 200, '2026-03-02'], [4, 2, 'train', 35, '2026-03-05'], [5, 3, 'frogs', 180, '2026-03-06'], [6, 1, 'foghorn', 60, '2026-03-07'], [7, null, 'hum', 20, '2026-03-08']] };
const sql = (say, task, stub, good, want, hints, more = '') => code(say, task, S`from studio import run
import show

QUERY = """
` + '⟪' + good + '¦' + stub + '⟫' + S`
"""
show.table(run(QUERY))
`, [['run(QUERY)', want, more]], hints, studio, { fig: tables });

const sql1 = lesson('base-sql1', 'sql: choosing rows', 30, 'first questions, in the database that comes with python', [
  sql(`<p>A <b>database</b> keeps data in <b>tables</b>: rows of things, columns of facts about them. You ask with
    <b>SQL</b>, saying what you want and leaving the how to the database. Python ships with a small one, SQLite, in
    the module <code>sqlite3</code>.</p><p><code>SELECT columns FROM table WHERE condition</code></p>`,
    'Select the title and seconds of every take longer than 60 seconds.', 'SELECT * FROM takes', 'SELECT title, seconds FROM takes WHERE seconds > 60',
    [['chains', 95], ['drip', 200], ['frogs', 180]], ['Name the two columns after <code>SELECT</code>.', 'Put the condition after <code>WHERE</code>.']),
  sql('<p>Rows have no promised order. If you want one, say <code>ORDER BY</code>. <code>DESC</code> means largest first and <code>LIMIT</code> stops early.</p>',
    'The titles of the three longest takes, longest first.', 'SELECT title FROM takes LIMIT 3', 'SELECT title FROM takes ORDER BY seconds DESC LIMIT 3',
    [['drip'], ['frogs'], ['chains']], ['Sort by <code>seconds</code>.']),
  sql(`<p>A take stores only the number of its place, so each name is written once. A <b>join</b> puts the tables back
    together by matching: <code>FROM takes JOIN places ON places.id = takes.place_id</code>.</p>`,
    'Title and place name for takes at the harbour, in id order.', 'SELECT title, place_id FROM takes', "SELECT t.title, p.name FROM takes t\nJOIN places p ON p.id = t.place_id\nWHERE p.name = 'harbour' ORDER BY t.id",
    [['gulls', 'harbour'], ['chains', 'harbour'], ['foghorn', 'harbour']], ['<code>takes t</code> gives the table a short name.', 'Text goes in single quotes.']),
  quiz('<p><b>NULL</b> means “not known”. The take “hum” has a NULL place.</p>', 'How many rows does <code>WHERE place_id != 1</code> return, out of 7 takes of which 3 are at place 1?',
    ['4', '3', '7'], 1, 'NULL != 1 is neither true nor false but unknown, and WHERE keeps only true. Ask for it with <code>IS NULL</code>.',
    { 0: 'That counts the hum. Is an unknown place known to differ from 1?', 2: 'The three at place 1 are certainly out.' }),
  code(`<p>Never build SQL by gluing user text into it. A title with a quote breaks the query, and a crafted one rewrites
    it: <b>SQL injection</b>. Pass values separately with <code>?</code>.</p>`, 'This search can be tricked into returning everything. Fix it.',
    S`from studio import db

def find(title):
    ⟪sql = "SELECT id FROM takes WHERE title = ?"
    return db.execute(sql, (title,)).fetchall()¦sql = f"SELECT id FROM takes WHERE title = '{title}'"
    return db.execute(sql).fetchall()⟫

print(find("x' OR '1'='1"))
`, [['find("drip")', [[3]]], ['find("x\' OR \'1\'=\'1")', [], 'The crafted text was read as SQL.'], ['find("o\'clock")', []]],
    ['The second argument of <code>execute</code> is a tuple of values.'], studio),
], { chapter: 'asking the data', chapterNote: 'sql, and postgresql' });

const sql2 = lesson('base-sql2', 'sql: summing up', 40, 'grouping, outer joins, common table expressions and window functions', [
  sql('<p><code>GROUP BY</code> makes one row for each group, and functions such as <code>COUNT</code>, <code>SUM</code> and <code>MAX</code> summarise the group.</p>',
    'For each place_id that is known: the id, the number of takes and the total seconds, by id.', 'SELECT place_id, seconds FROM takes',
    'SELECT place_id, COUNT(*), SUM(seconds) FROM takes\nWHERE place_id IS NOT NULL\nGROUP BY place_id ORDER BY place_id',
    [[1, 3, 195], [2, 2, 235], [3, 1, 180]], ['<code>WHERE</code> comes before <code>GROUP BY</code>.']),
  sql('<p><code>WHERE</code> filters rows before grouping. <code>HAVING</code> filters the groups after.</p>',
    'Names of places with at least two takes, in name order.', 'SELECT name FROM places ORDER BY name',
    'SELECT p.name FROM places p JOIN takes t ON t.place_id = p.id\nGROUP BY p.id HAVING COUNT(*) >= 2 ORDER BY p.name',
    [['harbour'], ['tunnel']], ['Join, group by the place, then <code>HAVING COUNT(*) >= 2</code>.']),
  sql(`<p>A plain join drops places with no takes. A <b>LEFT JOIN</b> keeps every row on the left and fills the gaps with
    NULL. Then <code>COUNT(t.id)</code> counts matches, while <code>COUNT(*)</code> would count the empty row too.</p>`,
    'Every place name with its number of takes, including zero, by place id.',
    'SELECT p.name, COUNT(*) FROM places p\nJOIN takes t ON t.place_id = p.id GROUP BY p.id ORDER BY p.id',
    'SELECT p.name, COUNT(t.id) FROM places p\nLEFT JOIN takes t ON t.place_id = p.id GROUP BY p.id ORDER BY p.id',
    [['harbour', 3], ['tunnel', 2], ['marsh', 1], ['rooftop', 0]], ['Change the join, then look at what you count.']),
  sql(`<p>A <b>common table expression</b> names a result so the next part can use it:
    <code>WITH totals AS (SELECT ...) SELECT ... FROM totals</code>. It turns a nest into steps you can read.</p>`,
    'place_id and total for places whose total is above the average of the totals (known places only).', 'SELECT place_id, SUM(seconds) FROM takes GROUP BY place_id',
    'WITH totals AS (\n  SELECT place_id, SUM(seconds) AS s FROM takes\n  WHERE place_id IS NOT NULL GROUP BY place_id)\nSELECT place_id, s FROM totals\nWHERE s > (SELECT AVG(s) FROM totals)',
    [[2, 235]], ['First the totals, then compare each with <code>(SELECT AVG(s) FROM totals)</code>.']),
  sql(`<p>A <b>window function</b> computes over related rows and keeps every row. <code>RANK() OVER (PARTITION BY x
    ORDER BY y DESC)</code> numbers the rows within each x. <code>SUM(y) OVER (ORDER BY id)</code> is a running total.</p>`,
    'The longest take at each known place: place_id and title, by place_id.', 'SELECT place_id, title FROM takes ORDER BY place_id',
    'WITH r AS (\n  SELECT place_id, title, RANK() OVER (\n    PARTITION BY place_id ORDER BY seconds DESC) AS n\n  FROM takes WHERE place_id IS NOT NULL)\nSELECT place_id, title FROM r WHERE n = 1 ORDER BY place_id',
    [[1, 'chains'], [2, 'drip'], [3, 'frogs']], ['Rank inside a CTE, then keep rank 1 outside.']),
]);

const plan = `<pre>Seq Scan on takes  (cost=0.00..1887.00 rows=3 width=40)
                   (actual time=0.02..9.80 rows=3 loops=1)
  Filter: (place_id = 7)
  Rows Removed by Filter: 99997</pre>`;
const postgres = lesson('base-postgres', 'what postgresql adds', 40, 'what changes when many programs share one server', [
  quiz(`<p>SQLite is a library writing one file. <b>PostgreSQL</b> is a server that many programs talk to, and it is much
    stricter about types: <code>numeric</code> for exact decimals, <code>timestamptz</code> for a moment in time,
    <code>jsonb</code> for JSON you can index, <code>uuid</code>.</p><p>This lesson does not run PostgreSQL: the
    examples are read only and the mechanisms are small simulations.</p>`,
    'What does a <code>timestamptz</code> column keep?', ['The moment, converted to UTC, and not the zone it came in', 'The text exactly as typed', 'The local time and the zone name'], 0,
    'It is converted on the way in and shown in the session’s zone on the way out. If you need the zone of a recording, store it in its own column.',
    { 1: 'It is parsed into a moment.', 2: 'The zone is used for conversion and then gone.' }),
  code(`<p>PostgreSQL lets readers carry on while writers write by keeping several <b>versions</b> of a row. This is
    <b>MVCC</b>. Each version records the transaction that made it (<code>xmin</code>) and the one that replaced or
    deleted it (<code>xmax</code>).</p><p>A simplified rule: you see a version if its maker had committed when you looked,
    and its replacer had not.</p>`, 'Write <code>visible</code> (a simulation).',
    S`def visible(version, committed):
    """committed: the set of transaction ids you can see"""
    ⟪return (version["xmin"] in committed
            and version["xmax"] not in committed)¦return True⟫

row = [{"v": "old", "xmin": 1, "xmax": 5},
       {"v": "new", "xmin": 5, "xmax": None}]
for snap in ({1}, {1, 5}):
    print([r["v"] for r in row if visible(r, snap)])
`, [['[r["v"] for r in row if visible(r, {1})]', ['old']], ['[r["v"] for r in row if visible(r, {1, 5})]', ['new']], ['[r["v"] for r in row if visible(r, set())]', []]],
    ['Two conditions joined by <code>and</code>.'], {}),
  quiz('<p>Old versions stay on disk until a cleaner, <b>VACUUM</b> (usually automatic), removes those nobody can see.</p>', 'What stops it from cleaning?',
    ['A transaction left open for hours', 'Too many indexes', 'Using SELECT'], 0, 'An old transaction might still need the old versions, so they pile up and tables bloat. Watch for sessions that sit “idle in transaction”.',
    { 1: 'Indexes add work but do not block cleaning.', 2: 'A short read finishes and gets out of the way.' }),
  quiz('<p><code>EXPLAIN ANALYZE</code> runs a query and shows how. Here is an illustrative plan in PostgreSQL’s format:</p>' + plan,
    'What is the first thing to try?', ['An index on takes(place_id)', 'More memory', 'Rewriting the query with a subquery'], 0,
    'It read 100,000 rows to keep 3 (a “Seq Scan” reads the whole table). An index on the filtered column lets it go straight to them. Note that <code>ANALYZE</code> really runs the statement, including an UPDATE.',
    { 1: 'The work is the problem, not where it is done.', 2: 'The same filter would still read everything.' }),
  code(`<p>Writers take <b>locks</b> on rows. If A holds what B wants and B holds what A wants, neither can go on: a
    <b>deadlock</b>. PostgreSQL detects the circle and aborts one transaction.</p>`,
    'Write the detector: <code>waits</code> says whom each transaction waits for. Return True if there is a circle.',
    S`def deadlocked(waits):
    for start in waits:
        seen, t = set(), start
        ⟪while t in waits:
            if t in seen:
                return True
            seen.add(t)
            t = waits[t]¦if waits.get(waits[start]) == start:
            return True⟫
    return False

print(deadlocked({"A": "B", "B": "C", "C": "A"}))
`, [['[deadlocked({"A": "B", "B": "A"}), deadlocked({"A": "B", "B": "C", "C": "A"}), deadlocked({"A": "B", "B": "C"}), deadlocked({"D": "A", "A": "B", "B": "A"})]', [true, true, false, true]]],
    ['Follow the chain from each start and remember where you have been.'], {}, { fig: { kind: 'graph', title: 'who waits for whom', nodes: ['A', 'B', 'C'], edges: [['A', 'B'], ['B', 'C'], ['C', 'A']], directed: true } }),
]);

export default [sql1, sql2, postgres];
