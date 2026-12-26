// learn: machine learning from a fitted line to small networks, numpy by hand first and PyTorch after.
import { pythonBench } from '../../core/benches/python.js';
import lines from './lessons-lines.js';
import judge from './lessons-judge.js';
import nets from './lessons-nets.js';
import shapes from './lessons-shapes.js';
import puzzles from './puzzles.js';

export default {
  id: 'learn', name: 'learn', tagline: 'machine learning, from a fitted line to networks', glyph: 'ƒ', color: '#a9cbb0', ink: '#101a13', order: 12, hp: 10,
  lang: 'python',
  benches: { python: pythonBench({ seconds: 15 }) },
  lessons: [...lines, ...judge, ...nets, ...shapes],
  about: `<p>Programs whose numbers are chosen from examples. You start with a threshold and a straight line in
    numpy, learn to distrust your own scores, write backpropagation yourself, then move to PyTorch, convolutions and
    recurrent nets. The data is small, seeded and mostly about sound and gigs, and all of it is invented.</p>`,
  puzzles,
  playground: { bench: 'python', lang: 'python', file: 'main.py',
    starter: `import torch
from torch import nn
import show

torch.manual_seed(0)
x = torch.linspace(-3, 3, 200)[:, None]
y = torch.sin(2 * x) + 0.1 * torch.randn_like(x)
net = nn.Sequential(nn.Linear(1, 32), nn.Tanh(),
                    nn.Linear(32, 1))
opt = torch.optim.Adam(net.parameters(), lr=0.03)
for step in range(300):
    opt.zero_grad()
    loss = ((net(x) - y) ** 2).mean()
    loss.backward()
    opt.step()
with torch.no_grad():
    show.lines({"data": y[:, 0], "net": net(x)[:, 0]},
               x=x[:, 0])
print(loss.item())
`,
    about: `<p>A small network fitting a wave. Change the width, the rate, the noise or the target and run it again.</p>` },
  links: [['PyTorch: learn the basics', 'https://docs.pytorch.org/tutorials/beginner/basics/intro.html'],
    ['PyTorch: torch.nn reference', 'https://docs.pytorch.org/docs/stable/nn.html'],
    ['PyTorch: autograd mechanics', 'https://docs.pytorch.org/docs/stable/notes/autograd.html'],
    ['PyTorch: saving and loading models', 'https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html'],
    ['scikit-learn user guide', 'https://scikit-learn.org/stable/user_guide.html'],
    ['scikit-learn: common pitfalls and leakage', 'https://scikit-learn.org/stable/common_pitfalls.html'],
    ['Google: machine learning crash course', 'https://developers.google.com/machine-learning/crash-course'],
    ['Guo and others: calibration of modern neural networks', 'https://arxiv.org/abs/1706.04599'],
    ['He and others: deep residual learning', 'https://arxiv.org/abs/1512.03385']],
  tests: [{ name: 'every quiz has an answer and a word on each wrong option', run: async () => lessonsWhole() || 'a quiz is missing something' }],
};

function lessonsWhole() {
  return [...lines, ...judge, ...nets, ...shapes].every(l => l.steps.every(s => !s.quiz
    || (s.quiz.answer >= 0 && s.quiz.options.every((_, k) => k === s.quiz.answer || s.quiz.wrong[k]))));
}
