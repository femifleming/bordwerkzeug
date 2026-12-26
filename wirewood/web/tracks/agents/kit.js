// What the agents lessons share: the pretend model, as a step file, and the message helpers.
import { S } from '../maths/lib.js';

export const PRETEND = S`
"""A PRETEND model. No network, no key, no intelligence: it says the lines of
a script you give it. Its requests and replies have the shape of the real
Messages API, and it refuses a badly built conversation, as the real one does."""
import copy, itertools, json

class APIError(Exception):
    def __init__(self, status, kind, message):
        super().__init__(f"{status} {kind}: {message}")
        self.status, self.kind = status, kind

_ids = itertools.count(1)

def text(t):
    return {"type": "text", "text": t}

def use(name, input, id=None):
    return {"type": "tool_use", "id": id
            or f"toolu_{next(_ids):02d}",
            "name": name, "input": input}

def reply(*blocks, stop=None):
    if stop is None:
        calls = any(b["type"] == "tool_use" for b in blocks)
        stop = "tool_use" if calls else "end_turn"
    return {"content": list(blocks), "stop_reason": stop}

def results(request):
    """the text of every tool_result in the last message"""
    last = request["messages"][-1]["content"]
    if isinstance(last, str):
        return []
    return [str(b.get("content", "")) for b in last
            if b.get("type") == "tool_result"]

def _bad(why):
    raise APIError(400, "invalid_request_error", why)

def _check(messages):
    if not messages or messages[0]["role"] != "user":
        _bad("the first message must come from the user")
    for i, m in enumerate(messages):
        if m["role"] != "assistant" or isinstance(
            m["content"], str):
            continue
        asked = {b["id"] for b in m["content"]
                 if b["type"] == "tool_use"}
        if not asked:
            continue
        after = messages[i + 1] if i + 1 < len(
            messages) else None
        got = set()
        if after and after["role"] == "user" and isinstance(
            after["content"], list):
            got = {b.get("tool_use_id")
                   for b in after["content"]
                   if b.get("type") == "tool_result"}
        if asked - got:
            _bad(
                "tool_use without a tool_result in the next user message: "
                 + ", ".join(sorted(asked - got)))

class Model:
    """script: one item for each call. An item is a reply(...), an APIError to
    raise, or a function that gets the request and returns one of those."""
    def __init__(self, *script):
        self.script, self.requests = list(script), []

    def create(self, **request):
        self.requests.append(copy.deepcopy(request))
        _check(request["messages"])
        if not self.script:
            raise RuntimeError(
                "the pretend model has no more lines: "
                               "was it called more often than needed?")
        item = self.script.pop(0)
        if callable(item) and not isinstance(item,
            Exception):
            item = item(request)
        if isinstance(item, Exception):
            raise item
        out = copy.deepcopy(item)
        rough = lambda x: len(json.dumps(x)) // 4   # not a real tokenizer
        return {"id": f"msg_{len(self.requests):02d}",
                "type": "message",
                "role": "assistant", "model": "pretend-model",
                "stop_sequence": None,
                "usage": {"input_tokens": rough(request),
                          "output_tokens": rough(
                              out["content"])},
                **out}
`;

/** py options for a step that talks to the pretend model */
export const files = (more = {}) => ({ files: { 'pretend.py': PRETEND, ...more } });
