// Drawings for this module: each is a function(host) for step.fig. Colours come from style.css.
import { h } from '../../core/ww.js';
export const art = (label, W, H, inside) => host => { const f = h('figure', { class: 'fig' }, h('figcaption', {}, label), h('div', { class: 'fig-box' })); f.lastChild.innerHTML = `<svg class="speakers-draw" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${inside}</svg>`; host.append(f); };
export const t = (x, y, s, c = '', a = 'start') => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${s}</text>`;
export const p = (d, c = 'line') => `<path d="${d}" class="${c}"/>`, r = (x, y, w, h, c = 'wood') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${c}"/>`;
export const lead = (x, y, x2, y2, s, c) => p(`M${x} ${y}L${x2} ${y2}`, 'thin') + t(x2 + 4, y2 + 4, s, c);

export const driver = art('a driver, cut in half and seen from the side', 420, 236,
  r(52, 50, 10, 140) + r(62, 50, 46, 44) + r(62, 146, 46, 44) + r(62, 106, 60, 28) + r(108, 50, 12, 50) + r(108, 140, 12, 50) +
  r(102, 101, 24, 4, 'hot') + r(102, 135, 24, 4, 'hot') + p('M126 103H164M126 137H164') + p('M164 103L252 40M164 137L252 200') + p('M164 103q24 17 0 34') +
  p('M252 40q9-15 18 0M252 200q9 15 18 0', 'hotline') + p('M160 103l-4-8 8-7-8-7 8-7-8-7 4-8M160 137l-4 8 8 7-8 7 8 7-8 7 4 8', 'hotline') + p('M120 54L160 58L270 24V40M120 186L160 182L270 216V200') +
  lead(262, 34, 300, 34, 'surround', 'hot') + lead(226, 60, 300, 66, 'cone') + lead(160, 80, 300, 98, 'spider', 'hot') + lead(176, 120, 300, 130, 'dust cap') + lead(114, 137, 300, 162, 'coil, in the gap', 'hot') + lead(200, 194, 300, 194, 'basket') + t(82, 210, 'magnet', 'dim', 'middle') + t(90, 124, 'pole', 'on', 'middle'));

export const spring = art('the same driver as a weight on a spring', 420, 170,
  r(20, 20, 8, 130) + p('M28 62h20l6-12 12 24 12-24 12 24 12-24 12 24 6-12h20', 'hotline') + r(140, 40, 74, 90) + p('M28 108h50M78 96v24M72 92h40v32h-40M78 108h0M112 108h28') +
  t(84, 38, 'softness Cms', 'hot', 'middle') + t(84, 146, 'friction Rms', 'dim', 'middle') + t(177, 82, 'mass', '', 'middle') + t(177, 98, 'Mms', '', 'middle') + p('M224 85h54M268 77l10 8-10 8', 'hotline') + t(290, 82, 'the motor pushes', 'hot') + t(290, 98, 'force = Bl × current', 'dim'));

const cone = (x, y) => p(`M${x} ${y - 8}l16-14M${x} ${y + 8}l16 14M${x} ${y - 8}v16`) + r(x - 12, y - 11, 12, 22);
const wave = (x, y, d) => [0, 8, 16].map(k => p(`M${x + k * d} ${y - 14 - k / 2}q${8 * d} ${14 + k / 2} 0 ${28 + k}`, 'hotline')).join('');
export const boxKinds = art('three things to do with the sound from the back', 440, 170,
  r(30, 26, 90, 6) + r(30, 118, 90, 6) + r(30, 26, 6, 98) + r(114, 26, 6, 26) + r(114, 96, 6, 28) + cone(100, 74) + wave(126, 74, 1) + t(75, 148, 'sealed: kept in', '', 'middle') +
  r(186, 26, 90, 6) + r(186, 118, 90, 6) + r(186, 26, 6, 98) + r(270, 26, 6, 18) + r(270, 88, 6, 6) + r(270, 112, 6, 12) + r(244, 90, 30, 4) + r(244, 110, 30, 4) + cone(256, 66) + wave(282, 66, 1) + p('M250 102h44M286 97l8 5-8 5', 'hotline') + t(231, 148, 'vented: put to work', '', 'middle') +
  r(370, 26, 6, 26) + r(370, 96, 6, 28) + cone(356, 74) + wave(382, 74, 1) + wave(334, 74, -1) + t(370, 148, 'open baffle: let out', '', 'middle'));

const coil = (x, y) => p(`M${x} ${y}q5-12 10 0q5-12 10 0q5-12 10 0q5-12 10 0`, 'hotline'), cap = (x, y) => p(`M${x} ${y - 9}v18M${x + 6} ${y - 9}v18`, 'hotline');
const coilDown = (x, y) => p(`M${x} ${y}q12 5 0 10q12 5 0 10q12 5 0 10`, 'hotline'), capDown = (x, y) => p(`M${x - 9} ${y}h18M${x - 9} ${y + 6}h18`, 'hotline');
const spk = (x, y, s) => p(`M${x} ${y - 10}h10v20h-10zM${x + 10} ${y - 10}l12-9v38l-12-9`) + t(x + 30, y + 4, s);
export const crossover = art('the two halves of a second-order crossover', 440, 200,
  t(14, 54, 'amp') + t(14, 154, 'amp') + p('M44 40h40M124 40h120v14M244 74v16H44M170 40v20M170 66v24') + coil(84, 40) + capDown(170, 60) + spk(236, 64, 'woofer') + t(104, 24, 'L1', 'hot', 'middle') + t(184, 67, 'C1', 'hot') +
  p('M44 140h54M104 140h140v14M244 174v16H44M170 140v8M170 178v12') + cap(98, 140) + coilDown(170, 148) + spk(236, 164, 'tweeter') + t(101, 124, 'C2', 'hot', 'middle') + t(184, 168, 'L2', 'hot'));

export const pads = art('an L-pad on a tweeter, a Zobel on a woofer', 440, 200,
  p('M20 40h50M110 40h84v14M194 74v16H20M140 40v12M140 80v10') + r(70, 34, 40, 12, 'hot') + r(134, 52, 12, 28, 'hot') + spk(186, 64, 'tweeter') + t(90, 24, 'Rs', 'hot', 'middle') + t(152, 70, 'Rp', 'hot') +
  p('M20 130h174v24M194 174v16H20M130 130v8M130 160v6M130 172v18') + r(124, 138, 12, 22, 'hot') + capDown(130, 166) + spk(186, 164, 'woofer') + t(142, 153, 'Rz', 'hot') + t(144, 174, 'Cz', 'hot') + t(290, 60, 'quieter, and the filter', 'dim') + t(290, 75, 'still sees 8 ohms', 'dim') + t(290, 160, 'the coil inside the', 'dim') + t(290, 175, 'woofer is hidden', 'dim'));

export const jig = art('measuring impedance with one resistor', 440, 160,
  r(20, 30, 70, 90, 'air') + t(55, 70, 'sound', '', 'middle') + t(55, 84, 'card', '', 'middle') + p('M90 50h70M210 50h100v20M310 90v20H90') + r(160, 43, 50, 14, 'hot') + t(185, 34, 'R known', 'hot', 'middle') + spk(302, 80, 'the driver') + p('M130 50v80M250 50v80', 'thin') + t(130, 144, 'V1 in', 'dim', 'middle') + t(250, 144, 'V2 in', 'dim', 'middle') + t(120, 40, '', '') );

export const dipoles = art('an open baffle and a ripole, seen from above', 440, 190,
  r(96, 30, 7, 40) + r(96, 110, 7, 40) + p('M103 76l16-13M103 104l16 13M103 76v28') + r(88, 80, 15, 20) + p('M96 28q-34 -14 -34 20M96 152q-34 14 -34 -20', 'thin') + t(138, 94, 'front +', 'hot') + t(24, 94, 'back −', 'dim') + t(100, 178, 'open baffle', '', 'middle') +
  r(250, 30, 150, 7) + r(250, 143, 150, 7) + r(290, 62, 26, 6) + r(358, 62, 42, 6) + r(290, 112, 26, 6) + r(358, 112, 42, 6) + r(284, 62, 6, 56) + p('M316 65l8 12h26l8-12M316 115l8-12h26l8 12') + r(327, 52, 20, 22) + r(327, 106, 20, 22) + p('M362 90h50M402 84l10 6-10 6', 'hotline') + p('M286 48h-46M250 42l-10 6 10 6M286 132h-46M250 126l-10 6 10 6', 'thin') + t(400, 80, '+', 'hot') + t(236, 94, '−', 'dim') + t(325, 178, 'ripole: two woofers, one slot', '', 'middle'));

export const cabinet = art('a box, taken apart', 440, 210,
  r(150, 20, 130, 12) + r(150, 176, 130, 12) + r(150, 34, 12, 140) + r(268, 34, 12, 140) + r(164, 98, 102, 10, 'hot') + t(215, 14, 'top', '', 'middle') + t(215, 204, 'bottom', '', 'middle') + t(144, 108, 'side', '', 'end') + t(286, 90, 'side') + t(215, 92, 'brace', 'hot', 'middle') +
  r(24, 26, 12, 156) + t(30, 200, 'front', '', 'middle') + r(384, 26, 12, 156) + t(390, 200, 'back', '', 'middle') + p('M150 32H162M268 32H280', 'hotline') + t(215, 56, 'top, bottom', 'dim', 'middle') + t(215, 68, 'overlap', 'dim', 'middle'));

export const gate = art('the direct sound comes first, the floor a little later', 440, 190,
  r(20, 166, 400, 5) + r(50, 60, 26, 60) + r(56, 120, 14, 46) + r(330, 90, 4, 76) + `<circle cx="332" cy="86" r="5" class="hot"/>` + p('M76 86H326', 'hotline') + p('M76 86L201 166L326 86', 'thin') + t(200, 78, 'direct', 'hot', 'middle') + t(200, 184, 'by way of the floor', 'dim', 'middle') + t(342, 90, 'microphone') + t(24, 184, 'floor', 'dim'));

export const wiring = art('four 8 ohm drivers on one amplifier', 440, 170,
  p('M20 30h60v14M80 64v30M80 114v26H20M80 30h110v14M190 64v30M190 114v26H80') + spk(72, 54, '8') + spk(72, 104, '8') + spk(182, 54, '8') + spk(182, 104, '8') + t(270, 60, 'each row: 8 + 8 = 16', 'dim') + t(270, 78, 'two rows side by side: 8', 'dim') + t(270, 104, 'the amplifier sees 8 ohms', 'hot'));

/** a data sheet: rows of [name, value] */
export const sheet = (title, rows) => host => host.append(h('figure', { class: 'fig' }, h('figcaption', {}, title), h('table', { class: 'speakers-sheet' }, ...rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b))))));
