// All the motion of the app: letters that flap into place, a headline that types itself, bars that grow, rows that
// rise, a page uncovered in blocks, a crosshair with its readings. Each is short, each only moves towards a state that
// is already in the page, and each does nothing when the computer is set to reduced motion (or in a test or a photo).
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
export const motion = () => !calm.matches && !globalThis.WIREWOOD_TEST && !globalThis.WIREWOOD_SHOT;

const SNAP = 'cubic-bezier(0.2, 0.8, 0.2, 1)', POOL = 'abcdefghijklmnopqrstuvwxyz0123456789#%&*+-/';
const many = x => (!x ? [] : x instanceof Element ? [x] : [...x]).filter(Boolean);
const flaps = new WeakMap();

/** the departure board: the text runs through letters and settles from left to right */
export function scramble(node, target = node.textContent, { delay = 0, per = 22 } = {}) {
  target = String(target);
  const was = flaps.get(node);
  if (was) cancelAnimationFrame(was.raf);
  if (!motion()) { node.textContent = target; return; }
  const t0 = performance.now() + delay, st = { raf: 0 };
  flaps.set(node, st);
  const step = now => {
    if (!node.isConnected && now > t0 + 400) { node.textContent = target; return; }
    let out = '', done = true;
    for (let i = 0; i < target.length; i++) {
      if (target[i] === ' ' || now - t0 >= 90 + per * i) out += target[i];
      else { out += POOL[(Math.random() * POOL.length) | 0]; done = false; }
    }
    node.textContent = out;
    if (!done) st.raf = requestAnimationFrame(step); else flaps.delete(node);
  };
  st.raf = requestAnimationFrame(step);
}
/** a headline typed out behind a block cursor */
export function typewriter(node, text = node.textContent, { cps = 45 } = {}) {
  clearInterval(node._type);
  if (!motion()) { node.textContent = text; return; }
  const span = document.createElement('span'), cur = document.createElement('i');
  cur.className = 'cursor'; node.replaceChildren(span, cur);
  let i = 0, blinks = 0;
  node._type = setInterval(() => {
    if (i < text.length) { span.textContent = text.slice(0, ++i); return; }
    cur.style.visibility = ++blinks % 16 < 8 ? '' : 'hidden';
    if (blinks > 48 || !node.isConnected) { clearInterval(node._type); node.textContent = text; }
  }, 1000 / cps);
}
/** things grow out of their left end (or, with axis 'y', from the bottom) */
export function grow(nodes, { ms = 420, step = 14, axis = 'x' } = {}) {
  if (!motion()) return;
  many(nodes).slice(0, 160).forEach((n, i) => {
    n.style.transformOrigin = axis === 'x' ? 'left' : 'bottom';
    n.animate([{ transform: `scale${axis.toUpperCase()}(0)` }, { transform: 'none' }], { duration: ms, delay: Math.min(i, 40) * step, easing: SNAP, fill: 'backwards' });
  });
}
/** rows come up one after another */
export function rise(nodes, { ms = 260, step = 16, by = 7 } = {}) {
  if (!motion()) return;
  many(nodes).slice(0, 60).forEach((n, i) => n.animate([{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }], { duration: ms, delay: Math.min(i, 24) * step, easing: SNAP, fill: 'backwards' }));
}
/** an area is uncovered block by block, left to right */
export function blockwipe(node, { ms = 240, size = 102 } = {}) {
  if (!motion() || !node) return;
  const r = node.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const w = document.createElement('div'), n = Math.ceil(r.width / size);
  w.className = 'wipe'; w.setAttribute('aria-hidden', 'true');
  w.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;grid-template-columns:repeat(${n},${size}px)`;
  for (let i = 0; i < n; i++) {
    const b = document.createElement('i'); w.append(b);
    b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1, delay: (i / n) * ms, fill: 'both', easing: 'steps(1, end)' });
  }
  document.body.append(w);
  setTimeout(() => w.remove(), ms + 40);
}
/** a figure runs to its value */
export function countTo(node, n, { ms = 500, from = 0, format = String } = {}) {
  cancelAnimationFrame(node._count || 0);
  if (!motion() || n === from) { node.textContent = format(n); return; }
  const t0 = performance.now(), step = now => {
    const t = Math.min(1, Math.max(0, now - t0) / ms);
    node.textContent = format(Math.round(from + (n - from) * (1 - (1 - t) ** 3)));
    if (t < 1) node._count = requestAnimationFrame(step);
  };
  node._count = requestAnimationFrame(step);
}
/** two hairlines and two tags follow the pointer over host. label(x, y) in px answers { x: 'text', y: 'text' } or null */
export function crosshair(host, label) {
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const layer = document.createElement('div'); layer.className = 'cross'; layer.setAttribute('aria-hidden', 'true');
  const [cx, cy, tx, ty] = ['i', 'i', 'b', 'b'].map(t => layer.appendChild(document.createElement(t)));
  cx.className = 'cx'; cy.className = 'cy';
  const move = e => {
    const r = host.getBoundingClientRect(), x = Math.round(e.clientX - r.left), y = Math.round(e.clientY - r.top), t = label(x, y);
    layer.classList.toggle('on', !!t);
    if (!t) return;
    if (!layer.isConnected) host.append(layer);
    cx.style.transform = `translateX(${x}px)`; cy.style.transform = `translateY(${y}px)`;
    tx.textContent = t.x || ''; ty.textContent = t.y || '';
    tx.style.transform = `translate(min(${x + 5}px, ${r.width}px - 100%), 0)`; ty.style.transform = `translate(0, min(${y + 5}px, ${r.height}px - 100%))`;
  };
  const leave = () => layer.classList.remove('on');
  host.append(layer); host.addEventListener('pointermove', move); host.addEventListener('pointerleave', leave);
  return () => { host.removeEventListener('pointermove', move); host.removeEventListener('pointerleave', leave); layer.remove(); };
}
