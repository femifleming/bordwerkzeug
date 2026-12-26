// base: the ground services stand on. From SQL to many machines.
import { pythonBench } from '../../core/benches/python.js';
import data from './lessons-data.js';
import keep from './lessons-keep.js';
import many from './lessons-many.js';
import far from './lessons-far.js';
import puzzles from './puzzles.js';

export default {
  id: 'base', name: 'data and systems', tagline: 'where the data lives, and what happens when there is more than one of you', glyph: '▤', color: '#a9c99a', ink: '#141c10', order: 37, hp: 10,
  lang: 'python',
  benches: { python: pythonBench({ seconds: 15 }) },
  lessons: [...data, ...keep, ...many, ...far],
  puzzles,
  about: '<p>It starts with your first SQL query and ends with a job service of your own. PostgreSQL and Raft are shown as labelled simulations.</p>',
  playground: { bench: 'python', lang: 'python', file: 'main.py', about: 'A database in memory. Make tables, ask questions, look at the plan.', starter: `import sqlite3
import show

db = sqlite3.connect(":memory:")
db.execute("CREATE TABLE takes(id INTEGER PRIMARY KEY, title TEXT, seconds INT)")
db.executemany("INSERT INTO takes(title, seconds) VALUES (?, ?)",
               [("gulls", 40), ("drip", 200), ("frogs", 180)])
q = "SELECT title, seconds FROM takes ORDER BY seconds"
show.table(db.execute(q).fetchall(), columns=["title", "seconds"])
print(db.execute("EXPLAIN QUERY PLAN " + q).fetchall())
` },
  links: [
    ['Python: sqlite3', 'https://docs.python.org/3/library/sqlite3.html'],
    ['SQLite: query planning', 'https://sqlite.org/queryplanner.html'],
    ['PostgreSQL: using EXPLAIN', 'https://www.postgresql.org/docs/current/using-explain.html'],
    ['PostgreSQL: transaction isolation', 'https://www.postgresql.org/docs/current/transaction-iso.html'],
    ['Python: asyncio', 'https://docs.python.org/3/library/asyncio.html'],
    ['the Raft site and paper', 'https://raft.github.io/'],
    ['OpenTelemetry concepts', 'https://opentelemetry.io/docs/concepts/'],
    ['Google SRE book', 'https://sre.google/sre-book/table-of-contents/'],
  ],
  tests: [{ name: 'every lesson has a task with a check', run: async () => [...data, ...keep, ...many, ...far].every(l => l.steps.some(s => s.check)) || 'a lesson has nothing to do' }],
};
