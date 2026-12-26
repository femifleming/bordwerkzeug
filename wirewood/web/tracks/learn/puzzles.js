// Puzzles for learn: short problems that lean on several lessons at once.
import { S, code } from './lib.js';

const N = { need: ['numpy'], setup: 'import numpy as np' };
const p = (id, title, say, task, src, asks, hints, py = N) => ({ id, title, bench: 'python', lang: 'python', ...code(say, task, src, asks, hints, py) });

export default [
  p('learn-neighbours', 'ask the neighbours', '<p>The simplest model keeps every example. A new point takes the commonest label among its k nearest.</p>', 'Write <code>knn</code>.',
    S`
import numpy as np

def knn(X, y, q, k=3):
    ⟪near = ((X - q) ** 2).sum(1).argsort()[:k]
    return int(np.bincount(y[near]).argmax())¦return 0⟫
`, [['knn(np.array([[0.],[1.],[2.],[10.],[11.]]), np.array([0,0,0,1,1]), np.array([9.]), 3)', 1], ['knn(np.array([[0.],[5.],[6.]]), np.array([1,0,0]), np.array([1.]), 1)', 1]],
    ['<code>argsort</code> gives row numbers from nearest to farthest.']),
  p('learn-groups', 'groups with no labels', '<p><b>k-means</b> clusters: give each point to its nearest centre, move each centre to the mean of its points, repeat.</p>', 'Write one round.',
    S`
import numpy as np

def round_of(X, centres):
    ⟪d = ((X[:, None] - centres[None]) ** 2).sum(2)
    who = d.argmin(1)
    return np.array([X[who == k].mean(0)
                     if (who == k).any() else centres[k]
                     for k in range(len(centres))])¦return centres⟫
`, [['round_of(np.array([[0.],[2.],[10.],[12.]]), np.array([[0.],[3.]])).tolist()', [[0], [8]]], ['round_of(np.array([[1.],[3.]]), np.array([[2.],[99.]])).tolist()', [[2], [99]], 'A centre with no points stays.']],
    ['A table of distances, one row a point and one column a centre.']),
  p('learn-stop', 'know when to stop', '<p>Early stopping keeps the epoch with the best validation loss, and gives up after <code>patience</code> epochs with no improvement.</p>', 'Return the best epoch you would have seen before stopping.',
    S`
def stop(losses, patience=3):
    ⟪best = 0
    for i, v in enumerate(losses):
        if v < losses[best]:
            best = i
        elif i - best >= patience:
            break
    return best¦return len(losses) - 1⟫
`, [['stop([5,4,3,4,5,6,1])', 2], ['stop([3,2,1])', 2], ['stop([5,6,4,3], 2)', 3]], ['Track where the best was, and how long ago.'], {}),
  p('learn-weights', 'the rare class', '<p>When one class is rare, its mistakes can be given more weight in the loss.</p>', 'Weight each class by total divided by (classes × its count).',
    S`
import numpy as np

def weights(y):
    ⟪counts = np.bincount(y)
    return len(y) / (len(counts) * counts)¦return np.ones(2)⟫
`, [['weights(np.array([0,0,0,1])).tolist()', [2 / 3, 2]], ['weights(np.array([0,1])).tolist()', [1, 1]]], ['<code>np.bincount</code> counts each class.']),
];
