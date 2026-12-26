// Chapter 1: what an agent is, tools, and the loop written from nothing.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { files } from './kit.js';

const line = (nodes, edges) => ({ kind: 'graph', directed: true, nodes, edges });
const flow = line([{ id: 'email', x: 0, y: 0 }, { id: 'model: read', x: 1, y: 0 }, { id: 'code: check', x: 2, y: 0 }, { id: 'model: draft', x: 3, y: 0 }],
  [['email', 'model: read'], ['model: read', 'code: check'], ['code: check', 'model: draft']]);
const loop = line([{ id: 'goal', x: 0, y: 0 }, { id: 'model', x: 1, y: 0 }, { id: 'your code', x: 2, y: 0 }, { id: 'answer', x: 1, y: 1 }],
  [['goal', 'model'], ['model', 'your code', 'do this'], ['your code', 'model', 'here is what happened'], ['model', 'answer']]);

const what = {
  id: 'what', title: 'what an agent is', minutes: 18, bench: 'python', lang: 'python',
  chapter: 'the loop', chapterNote: 'a model, some tools and a while',
  blurb: 'a fixed line of steps, or a model that picks the next one',
  steps: [
    {
      fig: flow,
      say: `<p>A venue writes: can you play on 14 May? You want a reply drafted. A program could do it in three fixed moves:
        a language model reads the mail and picks out the date, ordinary code looks in your calendar, the model writes the reply.</p>
        <p>This is a <b>workflow</b>: you decided the steps and their order when you wrote it. The model fills in the parts that need
        language.</p>
        <p>There is no real model in these lessons. Here a plain function stands in for it, so you can see the shape.</p>`,
      task: 'Finish <code>handle</code>: find the date, check the calendar, draft the reply, in that order.',
      ...fill(S`
CALENDAR = {"14 May": "free", "2 June": "booked"}

def pretend_read(mail):          # stands in for a model call
    for date in CALENDAR:
        if date in mail:
            return date

def pretend_draft(date, state):  # and so does this
    if state == "free":
        return f"Yes, {date} works."
    return f"Sorry, I can't do {date}."

def handle(mail):
    ⟪date = pretend_read(mail)
    state = CALENDAR[date]
    return pretend_draft(date, state)¦return ""⟫

print(handle("Can you play on 14 May?"))
`),
      ...ask([['handle("Can you play on 14 May?")', 'Yes, 14 May works.'], ['handle("Are you around 2 June?")', "Sorry, I can't do 2 June."]]),
      hints: ['Three lines: each uses what the one before it returned.'],
    },
    {
      fig: loop,
      say: `<p>Now the venue writes: we lost our sound tech, could you bring a second desk, or else move to the week after?
        You can't know in advance which steps that needs.</p>
        <p>An <b>agent</b> hands the choice of the next step to the model. It gets a goal and a list of things it may do. Each turn it
        asks for one, your code does it and tells the model what happened, and that repeats until the model says it is finished.
        The model never runs anything itself. It only asks.</p>`,
      task: 'The pretend model below answers with an action or with <code>done</code>. Finish the loop that obeys it.',
      ...fill(S`
FREE = {"14 May": False, "21 May": True}

def pretend_model(history):      # picks the next step from what it has seen
    if not history:
        return ("check", "14 May")
    day, free = history[-1]
    if free:
        return ("done", f"We can do {day}.")
    return ("check", "21 May")

def run():
    history = []
    while True:
        action, value = pretend_model(history)
        ⟪if action == "done":
            return value, history
        history.append((value, FREE[value]))¦return "", history⟫

print(run())
`),
      ...ask([['run()[0]', 'We can do 21 May.'], ['len(run()[1])', 2, 'The history should hold one pair for each check.']]),
      hints: ['If the action is done, return. Otherwise append the pair (day, FREE[day]).'],
    },
    {
      say: `<p>The difference is who chooses the path. A workflow is cheaper, faster and easy to test, because it does the same moves
        every time. An agent copes with jobs you couldn't write out in advance, and pays for it with more model calls, more waiting
        and more ways to go wrong.</p>`,
      quiz: {
        q: 'Every night a folder of field recordings must be renamed by date, converted to FLAC and listed in a spreadsheet. A model writes a one-line description of each from your notes. What do you build?',
        options: ['An agent with a shell, told to sort the folder', 'A workflow: code for the fixed steps, one model call a file', 'Several agents that discuss each file', 'An agent, since a model is involved'],
        answer: 1, why: 'Right. The steps are known and never change. Code does them exactly, and the model does the one part that needs language.',
        wrong: { 0: 'It would probably work, then one night do something slightly different. Nothing here needs choosing.', 2: 'That multiplies the cost and adds no information.', 3: 'Using a model doesn’t make something an agent. Letting it choose the steps does.' },
      },
    },
    {
      say: `<p>Before you give a model that choice, ask four things. Is the path really hard to write down in advance? Is the result worth
        several model calls? Can the model do each step well enough? And if it goes wrong, will you notice and can you undo it?
        One clear no, and you stay with the simpler thing.</p>`,
      task: 'Write <code>choose</code>. It returns <code>"single call"</code> for a one-step job, <code>"agent"</code> only when the steps can’t be known in advance and mistakes can be caught, and <code>"workflow"</code> otherwise.',
      ...fill(S`
def choose(one_step, path_known, mistakes_caught):
    ⟪if one_step:
        return "single call"
    if not path_known and mistakes_caught:
        return "agent"
    return "workflow"¦return "agent"⟫
`),
      ...ask([['choose(True, True, True)', 'single call'], ['choose(False, True, True)', 'workflow'], ['choose(False, False, True)', 'agent'], ['choose(False, False, False)', 'workflow', 'With mistakes that slip through, keep the path in your own hands.']]),
      hints: ['Test the one-step case first.'],
    },
  ],
};

const tools = {
  id: 'tools', title: 'tools', minutes: 30, bench: 'python', lang: 'python',
  blurb: 'describing a function to a model, checking what it sends, and saying what went wrong',
  steps: [
    {
      say: `<p>A <b>tool</b> is a function of yours that the model may ask for. The model can't see your code, so you describe it: a name,
        a sentence on what it does and when to use it, and the shape of its arguments written as <b>JSON Schema</b> (a way of saying
        “an object with these fields of these types” in JSON). The Claude API calls that last part <code>input_schema</code>.</p>
        <pre>{"name": "tune_to",
 "description": "Frequency of a note above A 440.",
 "input_schema": {
   "type": "object",
   "properties": {"semitones": {"type": "integer"}},
   "required": ["semitones"]}}</pre>
        <p>The description is the only manual the model gets. Write it for someone who has never seen your program.</p>`,
      task: 'Describe <code>set_tempo</code>: an integer <code>bpm</code> (required) and a text <code>deck</code> (optional).',
      ...fill(S`
def set_tempo(bpm, deck="A"):
    return f"deck {deck} at {bpm} bpm"

SET_TEMPO = {
    "name": "set_tempo",
    "description": ⟪"Set the tempo of one deck, in beats per minute."¦""⟫,
    "input_schema": {
        "type": "object",
        "properties": {⟪
            "bpm": {"type": "integer"},
            "deck": {"type": "string"},
        ¦⟫},
        "required": ⟪["bpm"]¦[]⟫,
    },
}
`),
      ...ask([['len(SET_TEMPO["description"]) > 20', true, 'Say what the tool does, in a whole sentence.'], ['{k: v.get("type") for k, v in SET_TEMPO["input_schema"]["properties"].items()}', g => JSON.stringify(g) === '{"bpm":"integer","deck":"string"}' || g && g.bpm === 'integer' && g.deck === 'string' && Object.keys(g).length === 2 || 'Two properties are wanted: bpm of type integer, deck of type string.'], ['SET_TEMPO["input_schema"]["required"]', ['bpm']]]),
      hints: ['Each property is a small object: {"type": "integer"} or {"type": "string"}.'],
    },
    {
      say: `<p>A schema is a request, and the model can still send something else: <code>"120"</code> in quotes, a missing field, a field you
        never named. (
            The real API can enforce schemas with <code>strict: true</code>; check anyway, because a schema can't know that
        0 bpm is nonsense.) So your code looks before it acts, and says precisely what is wrong.</p>`,
      task: 'Write <code>check(schema, args)</code>: return a list of complaints, empty when all is well. Name the field in each one.',
      ...fill(S`
TYPES = {"integer": int, "string": str,
         "number": (int, float),
         "boolean": bool}
SCHEMA = {"type": "object",
          "properties": {"bpm": {"type": "integer"},
                         "deck": {"type": "string"}},
          "required": ["bpm"]}

def check(schema, args):
    wrong = []
    ⟪for name in schema["required"]:
        if name not in args:
            wrong.append(f"missing: {name}")
    for name, value in args.items():
        spec = schema["properties"].get(name)
        if spec is None:
            wrong.append(f"unknown field: {name}")
            continue
        kind = spec["type"]
        fits = isinstance(value, TYPES[kind])
        if isinstance(value, bool) and kind != "boolean":
            fits = False
        if not fits:
            wrong.append(f"{name} must be of type {kind}")¦⟫
    return wrong
`),
      ...ask([['check(SCHEMA, {"bpm": 120})', []], ['"bpm" in " ".join(check(SCHEMA, {}))', true, 'A missing required field needs a complaint that names it.'],
        ['"bpm" in " ".join(check(SCHEMA, {"bpm": "120"}))', true, 'Text is not an integer, even when it looks like one.'], ['"speed" in " ".join(check(SCHEMA, {"bpm": 1, "speed": 2}))', true, 'A field the schema never named is a mistake too.'],
        ['len(check(SCHEMA, {"bpm": True}))', 1, 'In Python True counts as an int. Here it shouldn’t.']]),
      hints: ['Two loops: one over schema["required"], one over args.items().', 'isinstance(True, int) is True, so test for bool separately.'],
    },
    {
      say: `<p>When the model wants a tool, its reply contains a block like this. The <code>id</code> is the ticket: your answer has to quote it.</p>
        <pre>{"type": "tool_use", "id": "toolu_01",
 "name": "set_tempo", "input": {"bpm": 124}}</pre>
        <p>You answer with a <code>tool_result</code>. If anything failed, set <code>is_error</code> and describe the failure in
        words the model can act on. A crash helps nobody: the model is the one who can try again.</p>
        <pre>{"type": "tool_result",
              "tool_use_id": "toolu_01",
 "content": "bpm must be of type integer",
 "is_error": True}</pre>
        <p>Choosing the function from the name is called <b>dispatch</b>.</p>`,
      task: 'Write <code>run_tool(block)</code>. Unknown name, bad arguments and an exception inside the tool must each come back as an error result.',
      ...fill(S`
def set_tempo(bpm, deck="A"):
    if not 20 <= bpm <= 300:
        raise ValueError(
            f"bpm must be 20 to 300, got {bpm}")
    return f"deck {deck} at {bpm} bpm"

TOOLS = {"set_tempo": (set_tempo, {"bpm": int, "deck": str},
                       ["bpm"])}

def result(id, content, error=False):
    return {"type": "tool_result", "tool_use_id": id,
            "content": content, "is_error": error}

def run_tool(block):
    id, name, args = block["id"], block["name"], block[
        "input"]
    ⟪if name not in TOOLS:
        return result(id, f"no tool called {name}", True)
    fn, types, required = TOOLS[name]
    for k in required:
        if k not in args:
            return result(id, f"missing argument: {k}",
                          True)
    for k, v in args.items():
        if k not in types or type(v) is not types[k]:
            return result(id, f"bad argument: {k}", True)
    try:
        return result(id, fn(**args))
    except Exception as e:
        return result(id, str(e), True)¦fn = TOOLS[name][0]
    return result(id, fn(**args))⟫
`, ),
      ...ask([['run_tool({"id": "a", "name": "set_tempo", "input": {"bpm": 124}})', g => g && g.content === 'deck A at 124 bpm' && !g.is_error && g.tool_use_id === 'a' || 'A good call should come back with the tool’s own text and no error.'],
        ...[['{"id": "b", "name": "fly", "input": {}}', 'fly'], ['{"id": "c", "name": "set_tempo", "input": {}}', 'bpm'], ['{"id": "d", "name": "set_tempo", "input": {"bpm": "fast"}}', 'bpm'], ['{"id": "e", "name": "set_tempo", "input": {"bpm": 9000}}', '300']]
          .map(([b, word]) => [`run_tool(${b})`, g => g && g.is_error === true && String(g.content).includes(word) || `Here I want an error result whose text mentions “${word}”.`])]),
      hints: ['Check the name, then the arguments, then call inside try.'],
    },
    {
      say: `<p>Which error message gets a model unstuck? Remember that it only sees the words you send back.</p>`,
      quiz: {
        q: 'The model asked for a file that isn’t there. What should the tool result say?',
        options: ['error', 'The full Python traceback, 60 lines', 'no file "mix2.wav". Files here: mix_2.wav, rain.wav', 'Nothing: leave that call unanswered'],
        answer: 2, why: 'Right: what failed and what would work instead. The next call is very likely to be correct.',
        wrong: { 0: 'The model can only guess, and may try the same name again.', 1: 'The useful line is buried, and every line is paid for on each later turn.', 3: 'The API rejects a conversation where a tool_use has no tool_result.' },
      },
    },
  ],
};

const theloop = {
  id: 'loop', title: 'the loop', minutes: 35, bench: 'python', lang: 'python',
  blurb: 'messages, stop reasons, budgets and retries, written from nothing',
  steps: [
    {
      say: `<p>A conversation with the API is a list of messages, taking turns between <code>"user"</code> and <code>"assistant"</code>.
        The API remembers nothing: each call sends the whole list. A reply's <code>content</code> is a list of blocks, and
        <code>stop_reason</code> says why the model stopped.</p>
        <p><code>pretend.py</code> (
            the tab above) is a <b>pretend</b> model: it reads its lines from a script, in the real reply shape.
        Real replies can also hold other blocks, such as <code>thinking</code>, so pick blocks by their type and send the whole content
        back unchanged.</p>`,
      task: 'Write <code>words(response)</code>: the text of all its text blocks, joined with spaces.',
      ...fill(S`
from pretend import Model, reply, text, use

model = Model(
    reply(text("Looking."), use("list_files", {})))
response = model.create(
    model="pretend-model", max_tokens=1000,
    messages=[
        {"role": "user", "content": "What's on the card?"}])
print(response["stop_reason"])
for block in response["content"]:
    print(block)

def words(response):
    ⟪return " ".join(b["text"] for b in response["content"]
                    if b["type"] == "text")¦return response["content"][0]["text"]⟫
`),
      ...ask([['words(response)', 'Looking.'], ['words({"content": [{"type": "tool_use"}, {"type": "text", "text": "a"}, {"type": "text", "text": "b"}]})', 'a b', 'The first block need not be text.']], files()),
      hints: ['Keep only the blocks whose type is "text".'],
    },
    {
      say: `<p>Here is the whole engine. Call the model. Append its reply, exactly as it came, as an <code>assistant</code> message. If the
        stop reason is <code>tool_use</code>, run <b>every</b> call, put all the results in <b>one</b> <code>user</code> message, and go
        round again. Otherwise you're done.</p>`,
      task: 'Finish <code>agent</code>. It returns the final text.',
      ...fill(S`
from pretend import Model, reply, text, use

CARD = {"rain.wav": 62, "tram.wav": 18}
TOOLS = [{"name": "list_files",
          "description": "Names on the card.",
          "input_schema": {"type": "object",
                           "properties": {}}},
         {"name": "length",
          "description": "Seconds in one file.",
          "input_schema": {"type": "object",
                           "properties": {
                               "name": {"type": "string"}},
                           "required": ["name"]}}]

def run_tool(block):
    if block["name"] == "list_files":
        out = ", ".join(CARD)
    else:
        out = str(CARD[block["input"]["name"]])
    return {"type": "tool_result",
            "tool_use_id": block["id"],
            "content": out}

def agent(model, goal):
    messages = [{"role": "user", "content": goal}]
    while True:
        response = model.create(model="pretend-model",
            max_tokens=1000,
                                tools=TOOLS, messages=messages)
        ⟪messages.append({"role": "assistant",
                         "content": response["content"]})
        if response["stop_reason"] != "tool_use":
            return " ".join(b["text"]
                            for b in response["content"]
                            if b["type"] == "text")
        done = [run_tool(b) for b in response["content"]
                if b["type"] == "tool_use"]
        messages.append({"role": "user", "content": done})¦return ""⟫

def script():
    return Model(
        reply(use("list_files", {})),
        reply(text("Timing both."),
              use("length", {"name": "rain.wav"}),
              use("length", {"name": "tram.wav"})),
        reply(text("80 seconds in all.")))

print(agent(script(), "How much audio is on the card?"))
`),
      ...ask([['agent(script(), "x")', '80 seconds in all.'],
        ['(lambda m: (agent(m, "x"), len(m.requests[-1]["messages"])))(script())[1]', 5, 'The last request should hold: goal, reply, results, reply, results.'],
        ['(lambda m: (agent(m, "x"), len(m.requests[-1]["messages"][-1]["content"])))(script())[1]', 2, 'Both results of one reply belong in one message.']], files()),
      hints: ['Append the reply before anything else.', 'Collect run_tool(b) for every tool_use block into one list.'],
    },
    {
      say: `<p>A loop that only the model can end is a loop that can run all night. Give it a <b>budget</b>: a highest number of turns,
        and a highest number of tokens added up from <code>usage</code>. And look at the other stop reasons:
        <code>max_tokens</code> means the reply was cut off (a half-written tool call must not be run), <code>refusal</code> means the
        model declined, and there are others. Treat anything you don't expect as a reason to stop and say so.</p>`,
      task: 'Return a pair <code>(status, turns)</code>. Status is <code>"done"</code> on <code>end_turn</code>, the stop reason for any other stop, <code>"turns"</code> or <code>"tokens"</code> when a budget runs out. Run tools only on <code>tool_use</code>.',
      ...fill(S`
from pretend import Model, reply, text, use

ran = []
def run_tool(block):
    ran.append(block["name"])
    return {"type": "tool_result",
            "tool_use_id": block["id"],
            "content": "ok"}

def agent(model, goal, max_turns=5,
          max_tokens_total=10_000):
    messages = [{"role": "user", "content": goal}]
    spent, turns = 0, 0
    while True:
        ⟪if turns == max_turns:
            return "turns", turns
        if spent >= max_tokens_total:
            return "tokens", turns¦⟫
        r = model.create(model="pretend-model",
                         max_tokens=1000,
                         messages=messages)
        turns += 1
        ⟪spent += r["usage"]["input_tokens"] + r["usage"][
            "output_tokens"]
        if r["stop_reason"] == "end_turn":
            return "done", turns
        if r["stop_reason"] != "tool_use":
            return r["stop_reason"], turns¦if r["stop_reason"] == "end_turn":
            return "done", turns⟫
        messages.append(
            {"role": "assistant", "content": r["content"]})
        messages.append({"role": "user", "content": [
            run_tool(b) for b in r["content"] if b[
                "type"] == "tool_use"]})

again = lambda request: reply(use("look", {}))
`),
      ...ask([['agent(Model(reply(text("hi"))), "x")', ['done', 1]], ['agent(Model(*[again] * 20), "x")', ['turns', 5], 'A model that never stops must hit the turn budget after five calls.'],
        ['agent(Model(*[again] * 20), "x", max_turns=50, max_tokens_total=100)[0]', 'tokens', 'Add up usage and check it before the next call.'],
        ['(ran.clear(), agent(Model(reply(use("wipe", {}), stop="max_tokens")), "x"), list(ran))[1:]', [['max_tokens', 1], []], 'A cut-off reply stops the loop, and nothing in it is run.']], files()),
      hints: ['Both budget tests go at the top of the loop, before the call.'],
    },
    {
      say: `<p>Networks and busy servers fail. <code>429</code> (too many requests), <code>500</code> and <code>529</code> (overloaded) are
        worth another try after a pause that doubles each time, called <b>exponential backoff</b>. A <code>400</code> means your request
        is wrong: sending it again changes nothing.</p>
        <p>The official SDKs already retry these a couple of times on their own. You still need the idea for your tools.</p>`,
      task: 'Write <code>with_retries(fn, tries, sleep)</code>. Wait 1, then 2, then 4 seconds by calling <code>sleep</code>. Raise at once for other statuses, and raise the last error when the tries are used up.',
      ...fill(S`
from pretend import APIError

def with_retries(fn, tries=4, sleep=print):
    ⟪for n in range(tries):
        try:
            return fn()
        except APIError as e:
            if e.status not in (429, 500,
                529) or n == tries - 1:
                raise
            sleep(2 ** n)¦return fn()⟫

def flaky(*statuses):
    left = list(statuses)
    def fn():
        if left:
            raise APIError(left.pop(0), "error", "pretend")
        return "ok"
    return fn

def trace(*statuses):
    waits = []
    try:
        out = with_retries(flaky(*statuses), 4,
                           waits.append)
    except APIError as e:
        out = e.status
    return [out, waits]
`),
      ...ask([['trace(529, 429)', ['ok', [1, 2]]], ['trace(400)', [400, []], 'A 400 is your own mistake: raise it straight away.'], ['trace(529, 529, 529, 529, 529)', [529, [1, 2, 4]], 'Four tries means three waits, then the error.']], files()),
      hints: ['for n in range(tries), try, except. The wait is 2 ** n.'],
    },
    {
      say: `<p>One thing retries can't fix by themselves: doing something twice.</p>`,
      quiz: {
        q: 'A tool sends an invoice. The network times out, so you don’t know whether it went. What is safe?',
        options: ['Retry until it says ok', 'Give each invoice an id, and have the sender skip ids it has already sent', 'Retry once only', 'Tell the model it failed'],
        answer: 1, why: 'Right. An action that can be repeated without a second effect is called idempotent, and only those are safe to retry blindly.',
        wrong: { 0: 'The venue may get five invoices.', 2: 'One retry can still make two invoices.', 3: 'That may be untrue, and the model will likely send it again.' },
      },
    },
  ],
};

export default [what, tools, theloop];
