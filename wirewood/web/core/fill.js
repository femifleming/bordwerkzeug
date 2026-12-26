// One source for a step's answer and its starting code. Mark the part the learner writes: ⟪the answer¦what stands there first⟫
//   fill('def f(x):\n    ⟪return x * 2¦pass⟫')  ->  { solution: '...return x * 2', code: '...pass' }
export function fill(src) {
  const text = src.replace(/^\n/, ''), pick = n => text.replace(/⟪([\s\S]*?)¦([\s\S]*?)⟫/g, (_, good, stub) => n ? stub : good);
  if (/[⟪⟫¦]/.test(pick(0))) throw new Error('fill: a marker is not closed: ' + text.slice(0, 60));
  return { solution: pick(0), code: pick(1) };
}
