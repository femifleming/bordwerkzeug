// What the llm lessons share: a tiny text written for this module, a tiny GPT in PyTorch, and step makers.
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';

export const TEXT = `the recorder is on the table. the mic is in the rain.
rain taps the tin roof. wind moves the tall grass. a gate creaks in the wind.
the fridge hums all night. the old amp hums too. a moth taps the warm lamp.
we set the mic by the river. the river is loud. the stones are quiet.
a train passes the field. the dog barks at the train. then the field is quiet.
the singer tunes the low string. the drummer taps the rim. the hall is warm.
a bell rings once. the bell rings twice. the room holds the sound.
the tape runs slow and the voice drops low. the tape runs fast and the voice climbs high.
rain fills the barrel. the barrel drips all night. we record the drips.
the last train hums on the rails. the night is long and the tape is short.
we pack the mic and walk home. the gate creaks. the dog is asleep.
`;

export const TINY = S`import math, torch
import torch.nn as nn
import torch.nn.functional as F
torch.set_num_threads(1)
text = open("tiny.txt").read().replace("\n", " ")
chars = sorted(set(text + "?:q"))
V = len(chars)
stoi = {c: i for i, c in enumerate(chars)}
def encode(s): return [stoi[c] for c in s]
def decode(ids): return "".join(chars[i] for i in ids)

class Attention(nn.Module):
    def __init__(self, d, heads):
        super().__init__()
        self.h = heads
        self.qkv = nn.Linear(d, 3 * d)
        self.out = nn.Linear(d, d)
    def forward(self, x):
        B, T, d = x.shape
        q, k, v = self.qkv(x).chunk(3, -1)
        q, k, v = (a.view(B, T, self.h, -1).transpose(1, 2)
                   for a in (q, k, v))
        y = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        return self.out(y.transpose(1, 2).reshape(B, T, d))

class Block(nn.Module):
    def __init__(self, d, heads):
        super().__init__()
        self.n1, self.n2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.att = Attention(d, heads)
        self.mlp = nn.Sequential(
            nn.Linear(d, 4 * d), nn.GELU(), nn.Linear(4 * d, d))
    def forward(self, x):
        x = x + self.att(self.n1(x))
        return x + self.mlp(self.n2(x))

class GPT(nn.Module):
    def __init__(self, d=48, heads=4, layers=2, size=32):
        super().__init__()
        self.size = size
        self.tok = nn.Embedding(V, d)
        self.pos = nn.Embedding(size, d)
        self.blocks = nn.Sequential(
            *[Block(d, heads) for _ in range(layers)])
        self.norm = nn.LayerNorm(d)
        self.head = nn.Linear(d, V)
    def forward(self, ids):
        x = self.tok(ids) + self.pos(torch.arange(ids.shape[1]))
        return self.head(self.norm(self.blocks(x)))

def batches(s, n=24, size=32):
    data = torch.tensor(encode(s))
    i = torch.randint(len(data) - size - 1, (n,))
    x = torch.stack([data[j:j + size] for j in i])
    y = torch.stack([data[j + 1:j + size + 1] for j in i])
    return x, y

def loss_of(model, x, y):
    return F.cross_entropy(model(x).flatten(0, 1), y.flatten())

def train(model, s, steps=150, lr=1e-2):
    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=lr)
    for _ in range(steps):
        loss = loss_of(model, *batches(s))
        opt.zero_grad()
        loss.backward()
        opt.step()
    return loss.item()

@torch.no_grad()
def score(model, s, size=32):
    """mean loss over the whole of s, in fixed windows"""
    data = torch.tensor(encode(s))
    at = range(0, len(data) - size - 1, size)
    x = torch.stack([data[j:j + size] for j in at])
    y = torch.stack([data[j + 1:j + size + 1] for j in at])
    return loss_of(model, x, y).item()

@torch.no_grad()
def write(model, start, n=60, temp=0.7):
    ids = encode(start)
    for _ in range(n):
        z = model(torch.tensor([ids[-model.size:]]))[0, -1]
        p = (z / temp).softmax(-1)
        ids.append(torch.multinomial(p, 1).item())
    return decode(ids)
`;

// questions and answers in a form the base text never uses: what the fine-tune learns, and what tests it
export const QA = `q: what hums? a: the fridge. q: what creaks? a: the gate. q: what drips? a: the barrel.
q: what barks? a: the dog. q: what rings? a: a bell. q: what taps? a: the rain.
q: who sings? a: the singer. q: what passes? a: a train.
`;
export const QA_HELD = `q: who taps? a: the drummer. q: what is loud? a: the river. q: what moves? a: wind.
`;

export const NP = { need: ['numpy'] };
export const TORCH = { need: ['torch'], files: { 'tiny.txt': TEXT, 'qa.txt': QA, 'held.txt': QA_HELD, 'tiny.py': TINY }, seconds: 20 };
export const TXT = { need: [], files: { 'tiny.txt': TEXT } };

/** a step where the learner writes the ⟪marked¦part⟫ */
export const st = (say, task, src, list, hints, py = NP, more = {}) => ({ say, task, ...fill(src), ...ask(list, py), hints, ...more });
/** a question; options are [text, why it is wrong] and the right one is [text] */
export const quiz = (say, q, options, why) => ({ say, quiz: { q, options: options.map(o => o[0]), answer: options.findIndex(o => !o[1]), why, wrong: Object.fromEntries(options.map((o, i) => [i, o[1]]).filter(e => e[1])) } });
export const lesson = (id, title, minutes, blurb, steps, more = {}) => ({ id, title, minutes, blurb, bench: 'python', lang: 'python', steps, ...more });
