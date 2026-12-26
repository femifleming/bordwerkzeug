// Puzzles and playground.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
import { files } from './kit.js';

const p = (id, title, say, task, src, checks, py) => ({ id, title, bench: 'python', lang: 'python', say: `<p>${say}</p>`, task, ...fill(src), ...ask(checks, py) });

export const puzzles = [
  p('orphan', 'the orphaned result', 'A trimming function keeps the last n messages, and now the API answers 400: a result has lost its call, or the list starts with the assistant.', 'Fix <code>trim</code>: keep the first message and as many whole turns as fit in the last <code>n</code>.', S`
def trim(messages, n):
    ⟪tail = messages[1:]
    keep = min(n // 2 * 2, len(tail))
    return messages[:1] + tail[len(tail) - keep:]¦return messages[-n:]⟫

chat = ["goal", "call1", "result1", "call2", "result2",
        "call3", "result3"]
`, [['trim(chat, 2)', ['goal', 'call3', 'result3']], ['trim(chat, 3)', ['goal', 'call3', 'result3']], ['trim(chat, 4)', ['goal', 'call2', 'result2', 'call3', 'result3']], ['trim(chat, 99) == chat', true]]),
  p('stuck', 'going in circles', 'An agent sometimes asks for the same thing again and again until the budget is gone.', 'Write <code>stuck(calls, limit)</code>: true when the last <code>limit</code> calls have the same name and the same input. Calls are pairs.', S`
def stuck(calls, limit=3):
    ⟪last = calls[-limit:]
    return len(last) == limit and all(c == last[0] for c in last)¦return False⟫

a, b = ("read", {"path": "x"}), ("read", {"path": "y"})
`, [['stuck([b, a, a, a])', true], ['stuck([a, a])', false], ['stuck([a, a, b, a])', false], ['stuck([a, b, a, b, a, b])', false, 'Only an identical run counts here.']]),
  p('parallel', 'all at once', 'One reply asked for three slow tools. Running them one after another takes the sum of their times.', 'Write <code>run_all(calls)</code>: run them on threads and return their outputs in the order asked.', S`
import time
from concurrent.futures import ThreadPoolExecutor

def run_all(calls):
    ⟪with ThreadPoolExecutor() as pool:
        return list(pool.map(lambda c: c(), calls))¦return [c() for c in calls]⟫

def slow(x):
    def f():
        time.sleep(0.3)
        return x
    return f

def timed():
    t = time.time()
    out = run_all([slow(1), slow(2), slow(3)])
    return [out, time.time() - t < 0.7]
`, [['timed()', [[1, 2, 3], true], 'The answers must be in order and the whole thing should take about as long as one.']]),
  p('secret', 'the chatty log', 'Your log prints every tool input. One of them was a login.', 'Write <code>redact(args)</code>: a copy in which the value of any key containing <code>key</code>, <code>token</code> or <code>password</code> is <code>"***"</code>, nested dictionaries included.', S`
def redact(args):
    ⟪out = {}
    for k, v in args.items():
        if any(w in k.lower()
               for w in ("key", "token", "password")):
            out[k] = "***"
        else:
            out[k] = redact(v) if isinstance(v, dict) else v
    return out¦return args⟫
`, [['redact({"user": "a", "password": "mango"}) == {"user": "a", "password": "***"}', true, 'The password should read *** and the user should stay.'], ['redact({"auth": {"API_KEY": "1"}, "n": 2}) == {"auth": {"API_KEY": "***"}, "n": 2}', true, 'Look inside nested dictionaries, and ignore case.']]),
];

export const playground = {
  bench: 'python', lang: 'python', file: 'mine.py',
  about: '<p>The pretend model is here as <code>pretend.py</code>. Write its script and your own loop.</p>',
  starter: S`from pretend import Model, reply, text, use

model = Model(reply(use("clock", {})),
              reply(text("It is late.")))
messages = [{"role": "user", "content": "What time is it?"}]
while True:
    r = model.create(model="pretend-model", max_tokens=500,
                     messages=messages)
    messages.append(
        {"role": "assistant", "content": r["content"]})
    print(r["stop_reason"], r["content"])
    if r["stop_reason"] != "tool_use":
        break
    messages.append({"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": b["id"],
         "content": "23:40"}
        for b in r["content"] if b["type"] == "tool_use"]})
`,
};
