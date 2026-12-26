// chapter 3: choosing where to apply and keeping track. Facts on Anthropic were read on anthropic.com in December 2026.
import { S, code, q, lesson } from './lib.js';

const CHECK = 'Read in December 2026. Check the page, it may have changed.';
const link = (path, text) => `<a href="https://www.anthropic.com/${path}">${text}</a>`;

const anthropic = lesson('anthropic', 'Anthropic: mission and published research', 25, 'what the company says, and what some of its papers found', [
  { say: `<p>${link('company', 'The company page')} states the mission as developing and maintaining advanced AI responsibly, for the
    long-term benefit of humanity. ${link('responsible-scaling-policy', 'The Responsible Scaling Policy')} is its voluntary framework:
    safeguards get stronger as models reach set capability levels. Version 3.4 was current.</p>
    <p>${link('research', 'The research page')} names teams that include alignment, interpretability, societal impacts and a
    frontier red team. ${CHECK}</p>
    <p>For any company, read what it publishes and also what others write about it, then decide whether you want the work.</p>` },
  { say: `<p>Four results, in short. Each link is the paper's own summary.</p><ul>
    <li>${link('research/constitutional-ai-harmlessness-from-ai-feedback', 'Constitutional AI')} (2022): a model is trained to be harmless by
    critiquing its own answers against written principles</li>
    <li>${link('research/towards-monosemanticity-decomposing-language-models-with-dictionary-learning', 'Towards Monosemanticity')} (2023): combinations of
    neurons, called features, are easier to read than single neurons</li>
    <li>${link('research/sleeper-agents-training-deceptive-llms-that-persist-through-safety-training', 'Sleeper agents')} (2024): backdoors trained into a
    model on purpose survived standard safety training</li>
    <li>${link('research/alignment-faking', 'Alignment faking')} (2024): in an artificial setup, a model sometimes complied while training in
    order to keep its earlier preferences</li></ul>
    <p>${CHECK} Know the limits of a result as well as its headline.</p>` },
  q('What did the sleeper agents paper show?', ['that a deliberately planted behaviour could survive safety training', 'that all language models are secretly deceptive', 'that safety training removes every backdoor'], 0,
    'The researchers put the behaviour in themselves to test whether training takes it out.', { 1: 'It did not study whether this arises on its own.', 2: 'It found the opposite for the backdoors tested.' }),
  q('An interviewer asks what you think of a paper you only skimmed.', ['say what you read, what you did not, and ask a real question', 'summarise it with confidence from the title', 'change the subject'], 0,
    'An honest limit is easy to respect. A guess is easy to catch.', { 1: 'The next question finds the gap.', 2: 'They will notice.' }),
  code(`<p>Practise the dictionary idea in miniature. A <b>feature</b> here is a direction: its activation is the dot product of
    the neuron values with that direction. This is a teaching toy, far simpler than the paper's method.</p>`, 'Return how strongly each feature is active.',
    S`features = {"dna": [1, 1, 0], "law": [0, 1, 1]}

def active(neurons):
    return {name: ⟪sum(a * b for a, b in zip(d, neurons))¦0⟫
            for name, d in features.items()}

print(active([2, 2, 0]))
`, [['active([2, 2, 0])["dna"]', 4], ['active([2, 2, 0])["law"]', 2], ['active([0, 0, 3])["law"]', 3]]),
  q('In that toy, neuron 2 alone is on in both features. Why read features and not neurons?', ['one neuron takes part in several things, so alone it does not say which', 'neurons are never active', 'features are faster to store'], 0,
    'That is the difficulty the monosemanticity work addresses.', { 1: 'They are; that is the input here.', 2: 'Speed is not the point.' }),
]);

const roles = lesson('roles', 'from skills to roles', 20, 'compare what a posting asks with what you can show', [
  { say: `<p>Job titles differ between companies, so read the duties. Make two lists: what the posting requires, and what you can
    show evidence for. ${link('careers', 'Anthropic\'s careers page')} says it cares about what you can do more than where you learned
    it, and that about half its technical staff had no earlier machine learning experience. ${CHECK} It is no promise for any
    one person.</p>` },
  code('<p>Coverage is the share of required skills you have evidence for.</p>', 'Return the share from 0 to 1, and 0 for a posting with no requirements.',
    S`def coverage(needs, shown):
    ⟪if not needs:
        return 0
    return len(set(needs) & set(shown)) / len(set(needs))¦return len(shown)⟫

print(coverage(["python", "sql"], ["python", "audio"]))
`, [['coverage(["python", "sql"], ["python", "audio"])', 0.5], ['coverage([], ["python"])', 0], ['coverage(["c"], ["c", "c"])', 1]]),
  code('<p>A bug hunt. The gaps should be ordered by how many postings ask for each, most asked first. It counts wrong.</p>', 'Repair <code>gaps</code>.',
    S`from collections import Counter

def gaps(postings, shown):
    n = Counter(s for needs in postings for s in ⟪set(needs)¦needs⟫
                if s not in shown)
    return sorted(n, key=lambda s: (-n[s], s))

ads = [["sql", "sql", "sql", "python"],
       ["go", "python"], ["go"]]
print(gaps(ads, ["python"]))
`, [['gaps(ads, ["python"])', ['go', 'sql'], 'A posting that repeats a word still counts once.']]),
  q('You cover 0.6 of a posting you like. Apply?', ['often yes, if the core duty is something you can show; read which parts are marked required', 'never below 1.0', 'yes, and claim the rest'], 0,
    'Postings often describe a wish. A hard requirement such as a licence is different.', { 1: 'Few people match every line.', 2: 'It will come out, and it should not be done.' }),
]);

const tracker = lesson('tracker', 'an application tracker', 25, 'a small sqlite table that says what to do next', [
  { say: `<p>Keep one row per application: where, which role, the state, and the date of the next step. <b>SQLite</b> is a database
    in a single file, and Python includes it. Here it lives in memory; use a file name to keep it. Watch for scams: Anthropic's
    careers page says its recruiters write from @anthropic.com and warns of requests for payment. ${CHECK}</p>` },
  code('<p>Add rows with <code>?</code> placeholders, so that a quote in a name cannot break the query.</p>', 'Write <code>add</code>.',
    S`import sqlite3
db = sqlite3.connect(":memory:")
db.execute("create table app (org, role, state, due)")

def add(org, role, state, due):
    ⟪db.execute("insert into app values (?, ?, ?, ?)",
               (org, role, state, due))¦pass⟫

add("O'Neil Labs", "engineer", "sent", "2030-03-09")
print(db.execute("select * from app").fetchall())
`, [['db.execute("select org, due from app").fetchone() == ("O\'Neil Labs", "2030-03-09")', true]]),
  code('<p>What needs doing today? Open rows whose date has come, earliest first. Dates written as year-month-day sort correctly as text. A bug hunt: rejected ones show up, in the wrong order.</p>', 'Repair the query.',
    S`import sqlite3
db = sqlite3.connect(":memory:")
db.execute("create table app (org, state, due)")
db.executemany("insert into app values (?, ?, ?)", [
    ("a", "sent", "2030-03-09"),
    ("b", "no", "2030-03-01"),
    ("c", "interview", "2030-03-02"),
    ("d", "sent", "2030-04-01")])

def due(today):
    sql = """select org from app
             where due <= ? ⟪and state != 'no'
             order by due¦order by org⟫"""
    return [row[0] for row in db.execute(sql, (today,))]

print(due("2030-03-10"))
`, [['due("2030-03-10")', ['c', 'a']], ['due("2030-03-01")', []]]),
  q('Which plan is likely to serve you better?', ['a few well-matched applications a week with a written follow-up date, and time kept for practice', 'the same letter to hundreds of places in a night', 'one application, then wait for months'], 0,
    'Matched work is easier to talk about. Silence is common and says little about you.', { 1: 'A generic letter shows no match.', 2: 'One answer can take a long time or never come.' }),
]);

const capstone = lesson('pack', 'your application pack', 40, 'one program that says what is still to do', [
  { say: `<p>Put the pieces together. An application is ready when its projects have evidence, its resume lines pass your linter,
    you have at least 3 stories, and you have read something the organisation published.</p>` },
  code('<p>The program reports the unfinished parts. Being ready means you did your share. It cannot promise an offer.</p>', 'Write <code>todo</code>. It returns the names in the order shown.',
    S`def todo(pack):
    out = []
    ⟪if not pack.get("projects") or not all(
            p.get("link") and p.get("result")
            for p in pack["projects"]):
        out.append("evidence")
    if not all(any(c.isdigit() for c in line)
               for line in pack.get("lines", [])):
        out.append("resume")
    if len(pack.get("stories", [])) < 3:
        out.append("stories")
    if not pack.get("read"):
        out.append("reading")¦⟫
    return out

pack = {"projects": [{"link": "x", "result": ""}],
        "lines": ["Built 2 tools"], "stories": [],
        "read": ["a paper"]}
print(todo(pack))
`, [['todo(pack)', ['evidence', 'stories']], ['todo({})', ['evidence', 'stories', 'reading'], 'No lines means no line fails.'],
      ['todo({"projects": [{"link": "x", "result": "y"}], "lines": ["helped"], "stories": [1, 2, 3], "read": [1]})', ['resume']]]),
  q('You are asked "why here?"', ['name something they published or built, what you think of it, and the work you would like to do there', 'say the company is famous', 'recite the mission statement'], 0,
    'A reason of your own, including a doubt you can put well, is worth more than praise.', { 1: 'It applies to many places.', 2: 'They know it already.' }),
  q('Before a live interview, which use of AI fits Anthropic\'s published candidate guidance?', ['practising answers and researching the company beforehand', 'having it answer during the call', 'having it invent a project'], 0,
    `${link('candidate-ai-guidance', 'The guidance')} encourages AI for preparation, and rules it out in live interviews unless they say otherwise. ${CHECK}`,
    { 1: 'Not allowed unless they say so.', 2: 'Invented experience is ruled out.' }),
]);

export default [{ ...anthropic, chapter: 'applying', chapterNote: 'choose, apply, keep track' }, roles, tracker, capstone];

export const puzzles = [
  { id: 'work-rate', title: 'how long will the queue be', bench: 'python', lang: 'python',
    ...code('<p>Jobs arrive at a steady rate and workers each finish some per second. Below capacity nothing piles up in this simple model.</p>', 'Return the jobs waiting after the given seconds.',
      S`def waiting(arrive, workers, each, seconds):
    return ⟪max(0, arrive - workers * each) * seconds¦0⟫

print(waiting(50, 4, 10, 60))
`, [['waiting(50, 4, 10, 60)', 600], ['waiting(30, 4, 10, 60)', 0]]) },
  { id: 'work-window', title: 'longest run without a repeat', bench: 'python', lang: 'python',
    ...code('<p>A common interview shape: a window that slides. Time yourself.</p>', 'Return the length of the longest stretch with no repeated character.',
      S`def longest(text):
    ⟪last, start, best = {}, 0, 0
    for i, c in enumerate(text):
        start = max(start, last.get(c, -1) + 1)
        last[c] = i
        best = max(best, i - start + 1)
    return best¦return 0⟫

print(longest("abcabcbb"))
`, [['longest("abcabcbb")', 3], ['longest("abba")', 2], ['longest("")', 0]]) },
  { id: 'work-number', title: 'find the number in the line', bench: 'python', lang: 'python',
    ...code('<p>For your linter: pull out the numbers a resume line claims, so you can ask yourself how you know each.</p>', 'Return them as floats.',
      S`import re

def claims(line):
    return [float(x) for x in re.findall(⟪r"\d+(?:\.\d+)?"¦r"\d"⟫, line)]

print(claims("cut 40 s to 6.5 s"))
`, [['claims("cut 40 s to 6.5 s")', [40, 6.5]], ['claims("none")', []]]) },
];
