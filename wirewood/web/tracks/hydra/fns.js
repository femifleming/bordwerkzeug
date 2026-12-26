// hydra: every function of the chain language, as GLSL written for this app from the documented behaviour (no hydra code).
// One text serves the graphics card and, through glsl.js, plain JavaScript. noise and voronoi have the same kind of
// picture and the same range as the real ones, with other hills and other cells.
//   F[name] = { name, type, inputs: [{ name, type, default }], glsl }     type: src coord color combine combineCoord

const HEAD = { src: ['vec4', 'vec2 _st'], coord: ['vec2', 'vec2 _st'], color: ['vec4', 'vec4 _c0'], combine: ['vec4', 'vec4 _c0, vec4 _c1'], combineCoord: ['vec2', 'vec2 _st, vec4 _c0'] };
export const TYPES = Object.keys(HEAD);
export const F = {};

export const head = f => `${HEAD[f.type][0]} ${f.name}(${[HEAD[f.type][1], ...f.inputs.filter(i => i.type !== 'vec4' || !f.type.startsWith('combine')).map(i => i.type + ' ' + i.name)].join(', ')})`;
export const source = f => `${head(f)} {\n${f.glsl.replace(/^\n+|\s+$/g, '')}\n}`;

const add = (type, name, inputs, glsl) => {
  const list = inputs.split(' ').filter(Boolean).map(s => { const [n, d] = s.split('='); return n === 'tex' ? { name: 'tex', type: 'sampler2D' } : { name: n, type: 'float', default: +d }; });
  F[name] = { name, type, inputs: type.startsWith('combine') ? [{ name: 'color', type: 'vec4' }, ...list] : list, glsl: '  ' + glsl.trim() };
};

/** small functions the others use; setFunction may use the first three as well */
export const UTIL = `
float _luminance(vec3 c) { return dot(c, vec3(0.2125, 0.7154, 0.0721)); }
vec3 _rgbToHsv(vec3 c) {
  float top = max(c.r, max(c.g, c.b)), span = top - min(c.r, min(c.g, c.b)), h = 0.;
  if (span > 0.) {
    if (top == c.r) h = (c.g - c.b) / span;
    else if (top == c.g) h = 2. + (c.b - c.r) / span;
    else h = 4. + (c.r - c.g) / span;
  }
  return vec3(fract(h / 6.), top > 0. ? span / top : 0., top);
}
vec3 _hsvToRgb(vec3 c) {
  vec3 ramp = clamp(abs(fract(c.x + vec3(1., 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.);
  return c.z * mix(vec3(1.), ramp, c.y);
}
vec3 _dice(vec3 p) {
  vec3 q = fract(p * vec3(0.1031, 0.1137, 0.0973));
  q += dot(q, q.yxz + 19.19);
  return fract(vec3((q.x + q.y) * q.z, (q.x + q.z) * q.y, (q.y + q.z) * q.x));
}
float _corner(vec3 cell, vec3 f, vec3 k) { return dot(_dice(cell + k) * 2. - 1., f - k); }
float _hills(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float a = mix(_corner(i, f, vec3(0., 0., 0.)), _corner(i, f, vec3(1., 0., 0.)), u.x);
  float b = mix(_corner(i, f, vec3(0., 1., 0.)), _corner(i, f, vec3(1., 1., 0.)), u.x);
  float c = mix(_corner(i, f, vec3(0., 0., 1.)), _corner(i, f, vec3(1., 0., 1.)), u.x);
  float d = mix(_corner(i, f, vec3(0., 1., 1.)), _corner(i, f, vec3(1., 1., 1.)), u.x);
  return clamp(1.45 * mix(mix(a, b, u.y), mix(c, d, u.y), u.z), -1., 1.);
}
`;

// ------------------------------------------------------------------ sources
add('src', 'noise', 'scale=10 offset=0.1', 'return vec4(vec3(_hills(vec3(_st * scale, offset * time))), 1.);');
add('src', 'voronoi', 'scale=5 speed=0.3 blending=0.3', `
  vec2 p = _st * scale, home = floor(p), won = vec2(0.);
  float near = 10.;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = home + vec2(float(i), float(j));
      vec2 dice = _dice(vec3(cell, 7.)).xy;
      vec2 seed = cell + 0.5 + 0.5 * sin(6.2831 * dice + speed * time);
      float far = distance(p, seed);
      if (far < near) { near = far; won = dice; }
    }
  }
  float grey = dot(won, vec2(0.3, 0.6)) * (1. - blending * near);
  return vec4(vec3(grey), 1.);`);
add('src', 'osc', 'frequency=60 sync=0.1 offset=0', `
  float x = _st.x + time * sync, slip = offset / frequency;
  return vec4(sin(vec3(x - slip, x, x + slip) * frequency) * 0.5 + 0.5, 1.);`);
add('src', 'shape', 'sides=3 radius=0.3 smoothing=0.01', `
  vec2 p = _st * 2. - 1.;
  float turn = atan(p.x, p.y) + 3.14159265359, slice = 6.28318530718 / sides;
  float d = cos(floor(0.5 + turn / slice) * slice - turn) * length(p);
  return vec4(vec3(1. - smoothstep(radius, radius + smoothing + 0.0000001, d)), 1.);`);
add('src', 'gradient', 'speed=0', 'return vec4(_st, sin(time * speed), 1.);');
add('src', 'src', 'tex', 'return texture2D(tex, fract(_st));');
add('src', 'solid', 'r=0 g=0 b=0 a=1', 'return vec4(r, g, b, a);');

// ------------------------------------------------------------------ geometry: move the place that is looked at
add('coord', 'rotate', 'angle=10 speed=0', `
  float t = angle + speed * time, s = sin(t), c = cos(t);
  vec2 p = _st - 0.5;
  return vec2(c * p.x + s * p.y, c * p.y - s * p.x) + 0.5;`);
add('coord', 'scale', 'amount=1.5 xMult=1 yMult=1 offsetX=0.5 offsetY=0.5', `
  vec2 mid = vec2(offsetX, offsetY);
  return (_st - mid) / (amount * vec2(xMult, yMult)) + mid;`);
add('coord', 'pixelate', 'pixelX=20 pixelY=20', `
  vec2 n = vec2(pixelX, pixelY);
  return (floor(_st * n) + 0.5) / n;`);
add('coord', 'repeat', 'repeatX=3 repeatY=3 offsetX=0 offsetY=0', `
  vec2 p = _st * vec2(repeatX, repeatY);
  p.x += step(1., mod(p.y, 2.)) * offsetX;
  p.y += step(1., mod(p.x, 2.)) * offsetY;
  return fract(p);`);
add('coord', 'repeatX', 'reps=3 offset=0', `
  vec2 p = _st * vec2(reps, 1.);
  p.y += step(1., mod(p.x, 2.)) * offset;
  return fract(p);`);
add('coord', 'repeatY', 'reps=3 offset=0', `
  vec2 p = _st * vec2(1., reps);
  p.x += step(1., mod(p.y, 2.)) * offset;
  return fract(p);`);
const FOLD = n => `
  vec2 p = _st - 0.5;
  float slice = 6.28318530718 / ${n}, r = length(p);
  float a = abs(mod(atan(p.y, p.x), slice) - slice / 2.);
  return r * vec2(cos(a), sin(a));`;
add('coord', 'kaleid', 'nSides=4', FOLD('nSides'));
add('coord', 'scroll', 'scrollX=0.5 scrollY=0.5 speedX=0 speedY=0', 'return fract(_st + vec2(scrollX + time * speedX, scrollY + time * speedY));');
add('coord', 'scrollX', 'scrollX=0.5 speed=0', 'return vec2(fract(_st.x + scrollX + time * speed), _st.y);');
add('coord', 'scrollY', 'scrollY=0.5 speed=0', 'return vec2(_st.x, fract(_st.y + scrollY + time * speed));');

// ------------------------------------------------------------------ colour
add('color', 'posterize', 'bins=3 gamma=0.6', `
  vec4 c = floor(pow(_c0, vec4(gamma)) * bins) / bins;
  return vec4(pow(c.rgb, vec3(1. / gamma)), _c0.a);`);
add('color', 'shift', 'r=0.5 g=0 b=0 a=0', 'return fract(_c0 + vec4(r, g, b, a));');
add('color', 'invert', 'amount=1', 'return vec4(mix(_c0.rgb, 1. - _c0.rgb, amount), _c0.a);');
add('color', 'contrast', 'amount=1.6', 'return vec4((_c0.rgb - 0.5) * amount + 0.5, _c0.a);');
add('color', 'brightness', 'amount=0.4', 'return vec4(_c0.rgb + amount, _c0.a);');
const GATE = 'float keep = smoothstep(threshold - (tolerance + 0.0000001), threshold + (tolerance + 0.0000001), _luminance(_c0.rgb));';
add('color', 'luma', 'threshold=0.5 tolerance=0.1', GATE + '\n  return vec4(_c0.rgb * keep, keep);');
add('color', 'thresh', 'threshold=0.5 tolerance=0.04', GATE + '\n  return vec4(vec3(keep), _c0.a);');
add('color', 'color', 'r=1 g=1 b=1 a=1', `
  vec4 k = vec4(r, g, b, a);
  return mix((1. - _c0) * abs(k), _c0 * k, step(0., k));`);
add('color', 'saturate', 'amount=2', 'return vec4(mix(vec3(_luminance(_c0.rgb)), _c0.rgb, amount), _c0.a);');
add('color', 'hue', 'hue=0.4', `
  vec3 c = _rgbToHsv(_c0.rgb);
  c.x = fract(c.x + hue);
  return vec4(_hsvToRgb(c), _c0.a);`);
add('color', 'colorama', 'amount=0.005', 'return vec4(fract(_hsvToRgb(_rgbToHsv(_c0.rgb) + amount)), _c0.a);');
add('color', 'sum', 'scale=1', 'return vec4(dot(_c0, vec4(scale)));');
for (const k of 'rgba') add('color', k, 'scale=1 offset=0', `return vec4(_c0.${k} * scale + offset);`);

// ------------------------------------------------------------------ two pictures into one
add('combine', 'add', 'amount=1', 'return mix(_c0, _c0 + _c1, amount);');
add('combine', 'sub', 'amount=1', 'return mix(_c0, _c0 - _c1, amount);');
add('combine', 'layer', '', 'return vec4(mix(_c0.rgb, _c1.rgb, _c1.a), clamp(_c0.a + _c1.a, 0., 1.));');
add('combine', 'blend', 'amount=0.5', 'return mix(_c0, _c1, amount);');
add('combine', 'mult', 'amount=1', 'return mix(_c0, _c0 * _c1, amount);');
add('combine', 'diff', '', 'return vec4(abs(_c0.rgb - _c1.rgb), max(_c0.a, _c1.a));');
add('combine', 'mask', '', 'float m = _luminance(_c1.rgb);\n  return vec4(_c0.rgb * m, m * _c0.a);');

// ------------------------------------------------------------------ one picture moves the places of the other
add('combineCoord', 'modulateRepeat', 'repeatX=3 repeatY=3 offsetX=0.5 offsetY=0.5', `
  vec2 p = _st * vec2(repeatX, repeatY);
  p.x += step(1., mod(p.y, 2.)) + _c0.r * offsetX;
  p.y += step(1., mod(p.x, 2.)) + _c0.g * offsetY;
  return fract(p);`);
add('combineCoord', 'modulateRepeatX', 'reps=3 offset=0.5', `
  vec2 p = _st * vec2(reps, 1.);
  p.y += step(1., mod(p.x, 2.)) + _c0.r * offset;
  return fract(p);`);
// the real modulateRepeatY multiplies x, not y; a sketch must look the same in both, so this one does too
add('combineCoord', 'modulateRepeatY', 'reps=3 offset=0.5', `
  vec2 p = _st * vec2(reps, 1.);
  p.x += step(1., mod(p.y, 2.)) + _c0.r * offset;
  return fract(p);`);
add('combineCoord', 'modulateKaleid', 'nSides=4', FOLD('nSides').replace('r = length(p)', 'r = _c0.r + length(p)'));
add('combineCoord', 'modulateScrollX', 'scrollX=0.5 speed=0', 'return vec2(fract(_st.x + _c0.r * scrollX + time * speed), _st.y);');
add('combineCoord', 'modulateScrollY', 'scrollY=0.5 speed=0', 'return vec2(_st.x, fract(_st.y + _c0.r * scrollY + time * speed));');
add('combineCoord', 'modulate', 'amount=0.1', 'return _st + _c0.xy * amount;');
add('combineCoord', 'modulateScale', 'multiple=1 offset=1', 'return (_st - 0.5) / (offset + multiple * _c0.xy) + 0.5;');
add('combineCoord', 'modulatePixelate', 'multiple=10 offset=3', `
  vec2 n = offset + _c0.xy * multiple;
  return (floor(_st * n) + 0.5) / n;`);
add('combineCoord', 'modulateRotate', 'multiple=1 offset=0', `
  float t = offset + _c0.x * multiple, s = sin(t), c = cos(t);
  vec2 p = _st - 0.5;
  return vec2(c * p.x + s * p.y, c * p.y - s * p.x) + 0.5;`);
add('combineCoord', 'modulateHue', 'amount=1', 'return _st + vec2(_c0.g - _c0.r, _c0.b - _c0.g) * amount / resolution;');
