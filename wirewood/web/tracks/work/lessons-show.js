// chapter 1: work that someone else can check.
import { S, code, q, lesson } from './lib.js';

const evidence = lesson('evidence', 'a portfolio that shows evidence', 20, 'what a stranger can check in two minutes', [
  { say: `<p>A reviewer may give your work a couple of minutes. A claim ("I am good at audio code") cannot be checked. Evidence can:
    a link that opens, a command that runs it, a test that passes, a measured number, and a sentence on which part you did.</p>
    <p>Three or four finished things with evidence say more than twenty folders. Anthropic's careers page asks for independent
    research, writing and open-source work to sit near the top of a resume. Check the page, it may have changed.</p>` },
  code(`<p>Make the list of what a project entry lacks into a function. A project is a dictionary. A field that is absent or empty
    counts as missing.</p>`,
    'Return the names of the missing fields, in the order of <code>NEEDED</code>.',
    S`NEEDED = ["link", "run", "tests", "result", "my_part"]

def missing(project):
    return ⟪[k for k in NEEDED if not project.get(k)]¦[]⟫

synth = {"link": "https://example.org/synth",
         "run": "make play", "tests": "",
         "my_part": "all of it"}
print(missing(synth))
`, [['missing(synth)', ['tests', 'result'], 'An empty string is missing too.'], ['missing({})', ['link', 'run', 'tests', 'result', 'my_part']]]),
  q('Which line about a project gives a reader the most to check?',
    ['cut the render time of a 3 minute file from 40 s to 6 s; benchmark in the repository', 'built a blazing fast renderer using modern techniques', 'worked with others on a renderer'], 0,
    'It names what changed, by how much, and where to see it measured.', { 1: 'Nothing here can be tested.', 2: 'Which part was yours, and what did it do?' }),
  code(`<p>A bug hunt. This ranking should put the project with the fewest missing fields first. It puts the weakest first, and it
    breaks ties badly: two equal projects should come in name order.</p>`, 'Repair the sort key.',
    S`NEEDED = ["link", "run", "tests", "result", "my_part"]

def missing(p):
    return [k for k in NEEDED if not p.get(k)]

def ranked(projects):
    return [p["name"] for p in sorted(projects,
        key=⟪lambda p: (len(missing(p)), p["name"])¦lambda p: -len(missing(p))⟫)]

full = {k: "yes" for k in NEEDED}
all_three = [{"name": "bare"},
             dict(full, name="synth"),
             dict(full, name="looper")]
print(ranked(all_three))
`, [['ranked(all_three)', ['looper', 'synth', 'bare'], 'A tuple key sorts by its first part, then its second.']]),
  q('Your best project was made with a team and uses code an AI helped write. What do you do?',
    ['say which parts were yours and how you checked the rest, and be ready to explain any line you show', 'leave it out', 'present it as only your own work'], 0,
    'Honesty is checkable here: an interviewer can ask about any line.', { 1: 'Shared work is normal work.', 2: 'One question about a part you did not write undoes it.' }),
]);

const resume = lesson('resume', 'a resume you can lint', 25, 'measurable lines, checked by a program you write', [
  { say: `<p>A resume line does best as <b>verb, thing, measure</b>: "Reduced start time of a command line tool from 2 s to 0.3 s".
    Not every honest line has a number. Never invent one: a count of users, files or weeks you can defend is enough.</p>
    <p>A <b>linter</b> is a program that reads text and points at likely faults. You will write a small one. It only guesses, so
    you keep the last word.</p>` },
  code('<p>First rule: a line should carry a number.</p>', 'Make <code>has_number</code> true when any character is a digit.',
    S`def has_number(line):
    return ⟪any(c.isdigit() for c in line)¦False⟫

print(has_number("Shipped 4 audio plug-ins"))
`, [['has_number("Shipped 4 audio plug-ins")', true], ['has_number("Worked on audio")', false]]),
  code(`<p>Second rule: start with what you did. "Responsible for" and "Helped with" say what was near you. This bug hunt misses
    them when the capital letter differs.</p>`, 'Repair <code>weak_start</code>.',
    S`WEAK = ("responsible for", "helped", "worked on",
        "involved in")

def weak_start(line):
    return ⟪line.strip().lower().startswith(WEAK)¦line.startswith(WEAK)⟫

print(weak_start("Responsible for the build"))
`, [['weak_start("Responsible for the build")', true], ['weak_start("  Helped with tests")', true], ['weak_start("Wrote the build")', false]]),
  code(`<p>Put the rules together. Return a list of complaints: <code>"weak start"</code>, <code>"no number"</code>, and
    <code>"too long"</code> past 25 words. Then replace the two lines in <code>mine</code> with yours and run it. The program runs
    on this computer and sends nothing.</p>`, 'Write <code>lint</code>.',
    S`WEAK = ("responsible for", "helped", "worked on")

def lint(line):
    out = []
    ⟪if line.strip().lower().startswith(WEAK):
        out.append("weak start")
    if not any(c.isdigit() for c in line):
        out.append("no number")
    if len(line.split()) > 25:
        out.append("too long")¦⟫
    return out

mine = ["Helped with the website",
        "Taught 12 weekly classes of 15 people"]
for line in mine:
    print(lint(line), line)
`, [['lint("Helped with the website")', ['weak start', 'no number']], ['lint("Taught 12 classes")', []], ['lint("Ran 3 " + "very " * 30)', ['too long']]]),
  q('The linter passes a line. What does that tell you?', ['only that it avoids three mechanical faults', 'the line is good', 'the claim is true'], 0,
    'Truth and relevance are yours to judge. Anthropic\'s candidate guidance says to write your own first draft, then you may use AI to refine it, and never to invent experience. Check the page, it may have changed.',
    { 1: '"Ate 3 sandwiches" passes too.', 2: 'It never checks facts.' }),
]);

export default [{ ...evidence, chapter: 'showing the work', chapterNote: 'evidence a stranger can check' }, resume];
