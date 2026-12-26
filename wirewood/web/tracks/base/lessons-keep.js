// Chapter 2: fast, well shaped and correct when things go wrong.
import { S, code, quiz, lesson } from '../api/lib.js';

const BIG = S`import sqlite3
db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE takes(id INTEGER PRIMARY KEY,"
           " place INTEGER, day TEXT, title TEXT)")
db.executemany("INSERT INTO takes VALUES (?,?,?,?)",
    [(i, i % 500, f"2026-{i % 12 + 1:02}-{i % 28 + 1:02}",
      f"take {i}") for i in range(20000)])
def plan(sql):
    rows = db.execute("EXPLAIN QUERY PLAN " + sql)
    return " / ".join(r[3] for r in rows)
`;
const big = { files: { 'big.py': BIG } };
const usesIndex = why => got => /USING (COVERING )?INDEX/.test(got) || why + ' The plan says: ' + got;

const indexes = lesson('base-indexes', 'indexes', 35, 'how a database finds rows without reading them all', [
  code(`<p>Without help, finding rows means reading every one: a <b>scan</b>. An <b>index</b> is a sorted copy of a column
    with pointers back, usually a <b>B-tree</b>, so the database can jump. <code>EXPLAIN QUERY PLAN</code> shows which it
    will do.</p>`, 'Create an index so that the query for one place no longer scans.',
    S`from big import db, plan

Q = "SELECT title FROM takes WHERE place = 7"
print("before:", plan(Q))
⟪db.execute("CREATE INDEX by_place ON takes(place)")¦# create your index here⟫
print("after: ", plan(Q))
`, [['plan(Q)', usesIndex('Still a scan.')]], ['<code>CREATE INDEX name ON table(column)</code>'], big),
  code(`<p>An index on <code>(place, day)</code> is sorted by place, then by day within a place. Like a phone book sorted by
    surname then first name, it helps when you know the first column, and is little use with only the second.</p>`,
    'Make one index that serves both queries.',
    S`from big import db, plan

A = "SELECT title FROM takes WHERE place = 7"
B = ("SELECT title FROM takes WHERE place = 7 "
     "AND day > '2026-06-01'")
db.execute("CREATE INDEX one ON takes(⟪place, day¦day, place⟫)")
print(plan(A)); print(plan(B))
`, [['plan(A)', usesIndex('Query A scans.')], ['plan(B)', g => /place=\? AND day>\?/.test(g) || 'B should use both columns. The plan says: ' + g], ['len(db.execute("SELECT * FROM sqlite_master WHERE type=\'index\'").fetchall())', 1]],
    ['Which column do both queries fix exactly?'], big),
  code(`<p>An index stores the column’s values. Wrap the column in a function and the database can no longer look them up.
    Ask about the column itself instead, here as a range.</p>`, 'Rewrite the query so the index on <code>day</code> is used, with the same result.',
    S`from big import db, plan

db.execute("CREATE INDEX by_day ON takes(day)")
Q = ⟪("SELECT COUNT(*) FROM takes "
     "WHERE day >= '2026-03' AND day < '2026-04'")¦("SELECT COUNT(*) FROM takes "
     "WHERE substr(day, 1, 7) = '2026-03'")⟫
print(plan(Q), db.execute(Q).fetchone())
`, [['plan(Q)', g => /SEARCH/.test(g) || 'It still walks everything: ' + g], ['db.execute(Q).fetchone()[0]', 1667]],
    ['Every March day sorts between <code>2026-03</code> and <code>2026-04</code>.'], big),
  quiz('<p>Someone adds an index to every column of a busy logging table.</p>', 'What is the cost?',
    ['None, more indexes are always faster', 'Every insert must update every index, and they take space', 'Queries become wrong'], 1,
    'An index trades write speed and disk for read speed. Index the columns your queries search by, then check the plan. On a tiny table, or a column with two values, a scan is often as good.',
    { 0: 'Reads may gain; writes pay.', 2: 'Results stay the same.' }),
], { chapter: 'keeping it right', chapterNote: 'indexes, design, transactions, orms' });

const schema = lesson('base-design', 'designing tables', 35, 'one fact in one place, and rules the database enforces for you', [
  quiz(`<p>Suppose every take row also holds the place’s name and address. The harbour is renamed.</p>`, 'What is the trouble?',
    ['None', 'Many rows must change, and missing one leaves two truths', 'Text cannot be updated'], 1,
    'Keep each fact once and point to it by id. This is <b>normalisation</b>. Copy data on purpose only when you have measured a need and know how the copies stay in step.',
    { 0: 'Count how many rows say “harbour”.', 2: 'It can, row by row.' }),
  code(`<p>Rules in the database hold for every program that writes to it. <code>NOT NULL</code>, <code>UNIQUE</code>,
    <code>CHECK</code> and <code>REFERENCES</code> (a <b>foreign key</b>: this id must exist over there). SQLite enforces
    the last only after <code>PRAGMA foreign_keys = ON</code>.</p>`, 'Add the rules: place names unique and required, seconds above 0, place_id required and real.',
    S`import sqlite3

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript("""
CREATE TABLE places(
  id INTEGER PRIMARY KEY,
  name TEXT ⟪NOT NULL UNIQUE¦⟫);
CREATE TABLE takes(
  id INTEGER PRIMARY KEY,
  place_id INTEGER ⟪NOT NULL REFERENCES places(id)¦⟫,
  seconds INTEGER ⟪NOT NULL CHECK (seconds > 0)¦⟫);
INSERT INTO places VALUES (1, 'marsh');
""")
`, [['[bad(x) for x in ["INSERT INTO places VALUES (2, \'marsh\')", "INSERT INTO places VALUES (3, NULL)", "INSERT INTO takes VALUES (1, 9, 5)", "INSERT INTO takes VALUES (2, 1, 0)", "INSERT INTO takes VALUES (3, NULL, 5)"]]', [true, true, true, true, true], 'True means refused. In order: duplicate name, no name, missing place, zero seconds, no place.'], ['bad("INSERT INTO takes VALUES (4, 1, 30)")', false, 'A good row was refused.']],
    ['Write the rules after the column type.'], { setup: 'def bad(s):\n    try:\n        db.execute(s)\n    except sqlite3.IntegrityError:\n        return True\n    return False' }),
  code(`<p>A take has many tags and a tag belongs to many takes: <b>many to many</b>. It needs a third table with one row
    per pair. A list in a text column cannot be indexed or checked.</p>`, 'Return the titles of takes having <b>both</b> tags, in title order.',
    S`import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE takes(id INTEGER PRIMARY KEY, title TEXT);
CREATE TABLE tagged(take_id INTEGER, tag TEXT,
                    PRIMARY KEY (take_id, tag));
INSERT INTO takes VALUES (1,'gulls'),(2,'surf'),(3,'bus');
INSERT INTO tagged VALUES (1,'sea'),(1,'birds'),
  (2,'sea'),(3,'city'),(3,'birds');
""")

def both(a, b):
    sql = """SELECT t.title FROM takes t
      JOIN tagged g ON g.take_id = t.id
      WHERE g.tag IN (?, ?)
      ⟪GROUP BY t.id HAVING COUNT(*) = 2¦GROUP BY t.id⟫
      ORDER BY t.title"""
    return [r[0] for r in db.execute(sql, (a, b))]

print(both("sea", "birds"))
`, [['both("sea", "birds")', ['gulls']], ['both("city", "birds")', ['bus']], ['both("sea", "city")', []]],
    ['A take with both tags matches two rows.'], {}),
  quiz('<p>A live table with millions of rows needs a new required column, while two versions of the program run.</p>', 'What is the safe order?',
    ['Add it as required in one step', 'Add it as optional, make new code write it, fill old rows in small batches, then require it', 'Drop the table and recreate it'], 1,
    'Each step works with both the old and new program, and no step holds a long lock. This is called expand and contract.',
    { 0: 'Old code inserting without it starts failing at once.', 2: 'The data is gone.' }),
]);

const BANK = S`import sqlite3

def bank(path=":memory:"):
    db = sqlite3.connect(path, isolation_level=None, timeout=0)
    db.executescript("""
    DROP TABLE IF EXISTS acct;
    CREATE TABLE acct(name TEXT PRIMARY KEY,
      cents INTEGER CHECK (cents >= 0), version INTEGER);
    INSERT INTO acct VALUES ('ana', 100, 0), ('bo', 100, 0);
    """)
    return db

def money(db):
    return dict(db.execute("SELECT name, cents FROM acct"))
`;
const bankf = { files: { 'bank.py': BANK } };

const tx = lesson('base-transactions', 'transactions and isolation', 45, 'all or nothing, and what two users can do to each other', [
  code(`<p>A <b>transaction</b> groups statements so that all happen or none do. <code>BEGIN</code>, then
    <code>COMMIT</code> to keep or <code>ROLLBACK</code> to undo. It is <b>atomic</b>.</p>`,
    'A transfer that fails halfway must leave both balances as they were. Wrap it.',
    S`import sqlite3
from bank import bank, money

def transfer(db, a, b, n):
    ⟪db.execute("BEGIN")
    try:
        db.execute("UPDATE acct SET cents = cents + ? "
                   "WHERE name = ?", (n, b))
        db.execute("UPDATE acct SET cents = cents - ? "
                   "WHERE name = ?", (n, a))
        db.execute("COMMIT")
    except sqlite3.Error:
        db.execute("ROLLBACK")
        raise¦db.execute("UPDATE acct SET cents = cents + ? "
               "WHERE name = ?", (n, b))
    db.execute("UPDATE acct SET cents = cents - ? "
               "WHERE name = ?", (n, a))⟫
`, [['tried(30)', v => JSON.stringify(v) === '[70,130]' || 'After moving 30 the balances are ' + JSON.stringify(v)], ['tried(500)', v => JSON.stringify(v) === '[100,100]' || 'A refused transfer left the balances at ' + JSON.stringify(v) + '. Money appeared from nowhere.']],
    ['<code>BEGIN</code> before, <code>COMMIT</code> after, <code>ROLLBACK</code> in the <code>except</code>.'],
    { ...bankf, setup: 'def tried(n):\n    db = bank()\n    try:\n        transfer(db, "ana", "bo", n)\n    except sqlite3.IntegrityError:\n        pass\n    m = money(db)\n    return [m["ana"], m["bo"]]' }),
  code(`<p>Two requests each read a balance, add to it in Python and write it back. The second write erases the first: a
    <b>lost update</b>. Let the database do the arithmetic in one statement, which cannot be split.</p>`,
    'Here the two reads are forced to happen before either write. Fix the program.',
    S`from bank import bank, money

def read(db):
    return db.execute(
        "SELECT cents FROM acct WHERE name='ana'").fetchone()[0]

def deposit(db, seen, n):
    ⟪db.execute("UPDATE acct SET cents = cents + ? "
               "WHERE name='ana'", (n,))¦db.execute("UPDATE acct SET cents = ? "
               "WHERE name='ana'", (seen + n,))⟫

db = bank()
x, y = read(db), read(db)
deposit(db, x, 10)
deposit(db, y, 20)
print(money(db))
`, [['money(db)["ana"]', 130, 'Two deposits of 10 and 20 onto 100.']], ['<code>SET cents = cents + ?</code>'], bankf),
  code(`<p>Sometimes the new value needs real logic in Python. <b>Optimistic locking</b>: keep a version number, and update
    only if it is still the one you read. If no row changed, someone got there first: read again.</p>`,
    'Return True if the write happened.',
    S`from bank import bank

def save(db, name, cents, version):
    cur = db.execute(
        "UPDATE acct SET cents = ?, version = version + 1 "
        "WHERE name = ?⟪ AND version = ?¦⟫",
        (cents, name⟪, version¦⟫))
    return ⟪cur.rowcount == 1¦True⟫
`, [['(lambda d: [save(d, "ana", 110, 0), save(d, "ana", 120, 0), save(d, "ana", 130, 1)])(bank())', [true, false, true]]],
    ['Add the version to <code>WHERE</code>, then look at <code>rowcount</code>.'], bankf),
  quiz(`<p><b>Isolation</b> is how much transactions see of each other. PostgreSQL’s default, Read Committed, shows each
    statement whatever had committed when it began. Repeatable Read keeps one snapshot. Serializable behaves as if
    transactions ran one at a time, and may abort one that you must then retry.</p>`,
    'Two doctors are on call. Each checks “is someone else on?”, sees yes, and removes themself. Both commit. Which level stops this?',
    ['Read Committed', 'Repeatable Read', 'Serializable'], 2,
    'This is <b>write skew</b>: they wrote different rows, so snapshots do not notice. Serializable does, or lock the rows you based the decision on with <code>SELECT ... FOR UPDATE</code>.',
    { 0: 'Both read before either commit.', 1: 'Each has a stable snapshot, and they change different rows.' }),
]);

const ORM = S`import sqlite3
db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE places(id INTEGER PRIMARY KEY, name TEXT);
CREATE TABLE takes(id INTEGER PRIMARY KEY,
                   place_id INTEGER, title TEXT);
""")
for i in range(1, 21):
    db.execute("INSERT INTO places VALUES (?,?)", (i, f"p{i}"))
    db.execute("INSERT INTO takes VALUES (?,?,?)",
               (i, i, f"t{i}"))
queries = []
db.set_trace_callback(queries.append)
`;
const ormf = { files: { 'orm_db.py': ORM } };

const orm = lesson('base-orm', 'a tiny orm', 40, 'objects over tables, and the hidden cost of convenience', [
  code(`<p>An <b>ORM</b> (object relational mapper) turns rows into objects so you write less SQL. You will write a very
    small one. A <code>dataclass</code> knows its field names, and those are the column names.</p>`,
    'Write <code>all_of</code>: every row of a table as objects.',
    S`from dataclasses import dataclass, fields
from orm_db import db

@dataclass
class Place:
    id: int
    name: str

def all_of(cls, table):
    cols = ", ".join(f.name for f in fields(cls))
    ⟪rows = db.execute(f"SELECT {cols} FROM {table}")
    return [cls(*r) for r in rows]¦return []⟫

print(all_of(Place, "places")[:2])
`, [['len(all_of(Place, "places"))', 20], ['all_of(Place, "places")[2].name', 'p3']], ['<code>cls(*row)</code> builds one object from one row.'], ormf),
  code(`<p>Now saving. Column and table names come from your own class, so they can go in the text. <b>Values</b> always go
    through <code>?</code>.</p>`, 'Write <code>insert(table, obj)</code>.',
    S`from dataclasses import dataclass, astuple, fields
from orm_db import db

@dataclass
class Place:
    id: int
    name: str

def insert(table, obj):
    cols = [f.name for f in fields(obj)]
    ⟪marks = ",".join("?" * len(cols))
    db.execute(f"INSERT INTO {table}({','.join(cols)}) "
               f"VALUES ({marks})", astuple(obj))¦pass⟫

insert("places", Place(99, "o'brien quay"))
`, [['db.execute("SELECT name FROM places WHERE id = 99").fetchall()', [["o'brien quay"]]]], ['Make one <code>?</code> for each column.'], ormf),
  quiz('<p>An ORM makes <code>take.place</code> fetch the place the first time you touch it. You list 20 takes and print each place name.</p>', 'How many queries run?',
    ['1', '2', '21'], 2, 'One for the takes, then one for each take. This is the <b>N+1 problem</b>. It is invisible in the code and obvious in the query log.',
    { 0: 'The places are not fetched with the takes.', 1: 'That is what you want, and it takes asking.' }),
  code(`<p>The cure is to gather the ids and fetch them in one go with <code>IN (...)</code>, or to join. Real ORMs call this
    eager loading. Watch the query log to be sure.</p>`, 'Return <code>(title, place name)</code> for all takes in at most 2 queries.',
    S`from orm_db import db, queries

def listing():
    takes = db.execute(
        "SELECT title, place_id FROM takes ORDER BY id").fetchall()
    ⟪ids = sorted({p for _, p in takes})
    marks = ",".join("?" * len(ids))
    names = dict(db.execute(
        f"SELECT id, name FROM places WHERE id IN ({marks})",
        ids))
    return [(t, names[p]) for t, p in takes]¦return [(t, db.execute(
        "SELECT name FROM places WHERE id = ?",
        (p,)).fetchone()[0]) for t, p in takes]⟫

queries.clear()
print(listing()[:3], len(queries), "queries")
`, [['len(listing())', 20], ['listing()[4]', ['t5', 'p5']], ['(queries.clear(), listing(), len(queries))[2]', n => n <= 2 || 'That took ' + n + ' queries.']],
    ['Collect the place ids first, then build a dictionary from id to name.'], ormf),
]);

export default [indexes, schema, tx, orm];
