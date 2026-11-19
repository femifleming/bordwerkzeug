// The SP-1 on one page: a map (not a photo) of what its nRF52840 is wired to, from the Adafruit
// guide, Wakes, feldd and Sleepcousonique's firmware. Pure data + an SVG string: no DOM, so node
// tests can import it. circuit's board bench and iron's pin lesson both draw it.

export const PINS = {
  'P0.05': { what: 'fader 1', kind: 'analog', text: 'An analog pin. Each fader is a potentiometer wired as a voltage divider, so moving it moves the voltage here, and the ADC turns that into a number from 0 to 4095. Sleepcousonique calls it <code>fader1</code>.' },
  'P0.30': { what: 'fader 2', kind: 'analog', text: 'Fader 2: the same idea as fader 1, on its own analog pin.' },
  'P0.04': { what: 'fader 3', kind: 'analog', text: 'Fader 3, on an analog pin.' },
  'P0.31': { what: 'fader 4', kind: 'analog', text: 'Fader 4, on an analog pin.' },
  'P0.02': { what: 'ladder A: T1 T2 T3 T4 PLAY', kind: 'analog', text: 'One analog pin, five buttons: a <b>resistor ladder</b>. Each button adds its own resistor, so each press makes a different voltage. T1 reads about 210, T2 399, T3 728, T4 1215, PLAY 1813 (1850 on your unit).' },
  'P0.03': { what: 'ladder B: rocker and volume', kind: 'analog', text: 'The second ladder: the rocker (rewind 403, fast-forward 1216) and volume (down 729, up 1817).' },
  'P1.10': { what: 'ladder power', kind: 'out', text: 'Powers the two ladders, so they only use current while they are being read.' },
  'P0.27': { what: 'the •• button', kind: 'in', text: 'A plain digital pin, <b>active low</b>: a pull-up resistor holds it at 3.3 V (a 1), and pressing the button connects it to ground (a 0). Sleepcousonique calls it <code>dots</code>.' },
  'P0.29': { what: 'track LED 1', kind: 'out', text: 'An LED on a GPIO pin, dimmed by hardware PWM (switching on and off thousands of times a second; the on-share is the brightness).' },
  'P0.26': { what: 'track LED 2', kind: 'out', text: 'Track row, LED 2.' },
  'P1.15': { what: 'track LED 3', kind: 'out', text: 'Track row, LED 3.' },
  'P1.14': { what: 'track LED 4', kind: 'out', text: 'Track row, LED 4.' },
  'P1.13': { what: 'play-row LED (next to PLAY)', kind: 'out', text: 'The play row, the LED next to PLAY. The play row is wired right to left, which the firmware has to undo.' },
  'P0.00': { what: 'play-row LED', kind: 'out', text: 'Play row.' },
  'P1.12': { what: 'play-row LED', kind: 'out', text: 'Play row.' },
  'P0.01': { what: 'play-row LED', kind: 'out', text: 'Play row.' },
  'P1.11': { what: 'I2C clock (SCL)', kind: 'bus', text: '<b>I2C</b> is two wires shared by many chips; each chip has an address. SCL is its clock. Settings travel here (volume, power on, which output), not the sound.' },
  'P1.07': { what: 'I2C data (SDA)', kind: 'bus', text: 'I2C data. The CS42L42 answers at address 0x48, the TAS2505 at 0x18.' },
  'P1.09': { what: 'I2S data out (DOUT)', kind: 'bus', text: '<b>I2S</b> carries the sound itself, one bit at a time: every sample your code renders leaves the chip on this pin.' },
  'P0.11': { what: 'I2S word clock (LRCLK)', kind: 'bus', text: 'Flips once per frame, 48000 times a second: left sample, right sample, left, right.' },
  'P0.12': { what: 'I2S bit clock (BCLK)', kind: 'bus', text: 'Ticks once for every bit of every sample.' },
  'P0.28': { what: 'battery sense', kind: 'analog', text: 'Reads the battery through a <b>voltage divider</b> (very likely /2): a full 4.2 V cell shows up here as 2.1 V, inside the ADC\'s 3.6 V window.' },
};

export const PARTS = {
  nrf: { title: 'nRF52840', text: 'The brain: a 64 MHz Arm Cortex-M4F (the F: it does floating-point maths in hardware), 1 MB of flash for the program, 256 KB of RAM, USB built in. Your firmware runs here; at 48 kHz it has 64 000 000 / 48 000 = 1333 cycles for every sample.' },
  flash: { title: 'flash: the bootloader lives at the bottom', text: 'The first 128 KB, addresses 0x00000 to 0x20000, hold the <b>bootloader</b>: the little program that lets you flash new firmware. Overwrite it and the unit can\'t be rescued over USB. Firmware goes from 0x20000 up. To flash, hold T1+T4 while plugging in.' },
  cs42l42: { title: 'CS42L42 (headphones)', text: 'A codec: it turns the numbers arriving over I2S into a voltage for the headphones (a DAC), and could also go the other way (an ADC). Set up over I2C at address 0x48.' },
  tas2505: { title: 'TAS2505 (speaker amp)', text: 'A small amplifier with its own DAC for the built-in speaker, set up over I2C at 0x18.' },
  battery: { title: 'LiPo battery', text: 'A lithium-polymer cell: about 3.0 V empty, 3.7 V in the middle, 4.2 V full. Treat it kindly: never puncture, bend or short it, never let metal tools bridge its wires, and unplug it first when you open the unit. A puffy battery is a dead battery: replace it.' },
  charger: { title: 'BQ24232 charger', text: 'Charges the LiPo from USB and powers the unit while it does. Charging lithium safely is a careful job, which is why it has its own chip.' },
  emmc: { title: 'eMMC (about 4 GB)', text: 'Storage for stems and recordings, like a tiny SD card soldered on. On the SP-1 it uses one data line, so it\'s roomy but not fast.' },
  bt: { title: 'CYBT-353027 (Bluetooth)', text: 'A separate Bluetooth module with its own chip. The nRF52840 has a radio too, but the SP-1 uses this one.' },
  usb: { title: 'USB-C', text: 'Power, charging, and data. Sleepcousonique talks over it (SCQ HELLO, SCQ TRY), and the bootloader flashes over it.' },
  fpc: { title: 'FPC ribbon', text: 'A flat flexible printed cable joins parts of the unit inside. Its connector has a tiny hinged latch: lift the latch, then slide the ribbon out. Never pull the ribbon itself and never fold it sharply: it tears, and it is the hardest part to replace.' },
  faders: { title: 'the four faders', text: 'Potentiometers: a resistor with a slider. Each one is a voltage divider whose middle moves with your finger, read on its own analog pin.' },
  ladderA: { title: 'ladder A', text: 'T1, T2, T3, T4 and PLAY on one pin (P0.02).' },
  ladderB: { title: 'ladder B', text: 'The rocker and volume on one pin (P0.03).' },
  dots: { title: 'the •• button', text: 'On its own digital pin, P0.27, active low.' },
  leds: { title: 'the eight LEDs', text: 'Two rows of four, each on its own GPIO pin, each with a resistor to limit its current.' },
};

const COL = { analog: '#e8875f', in: '#8fd18a', out: '#f2c46a', bus: '#7fb2e5' };

/** the board as an SVG string; every clickable thing has class cir-hot and data-id */
export function boardSvg({ ink = '#ece3d0', dim = '#9d9384', line = '#4a4038', chip = '#24201c' } = {}) {
  const o = [];
  const hot = (id, inner) => `<g class="cir-hot" data-id="${id}">${inner}</g>`;
  const t = (x, y, s, size = 11, anchor = 'start', fill = ink, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${fill}" ${extra}>${s}</text>`;
  const CX = 250, CY = 130, CW = 240, CH = 300;
  // the chip
  o.push(hot('nrf', `<rect x="${CX}" y="${CY}" width="${CW}" height="${CH}" rx="10" fill="${chip}" stroke="#6b6358" stroke-width="2"/>` +
    t(CX + CW / 2, CY + 140, 'nRF52840', 15, 'middle') + t(CX + CW / 2, CY + 156, '64 MHz · Cortex-M4F', 10, 'middle', dim)));
  o.push(hot('flash', `<rect x="${CX + 60}" y="${CY + 180}" width="120" height="18" rx="3" fill="#151311" stroke="#6b6358"/>` +
    `<rect x="${CX + 60}" y="${CY + 180}" width="20" height="18" rx="3" fill="#ef7d6b"/>` + t(CX + 130, CY + 193, 'boot | firmware', 8.5, 'middle', dim) + t(CX + 120, CY + 212, 'flash', 9, 'middle', dim)));
  // left: faders, ladders, the dots button
  const left = [['P0.05', 'fader 1', 'faders'], ['P0.30', 'fader 2', 'faders'], ['P0.04', 'fader 3', 'faders'], ['P0.31', 'fader 4', 'faders'],
    ['P0.02', 'T1 T2 T3 T4 PLAY', 'ladderA'], ['P0.03', 'rocker · volume', 'ladderB'], ['P1.10', 'ladder power', 'ladderA'], ['P0.27', '•• button', 'dots']];
  left.forEach(([pin, label, part], i) => {
    const y = CY + 60 + i * 28;
    const k = PINS[pin].kind;
    o.push(`<line x1="178" y1="${y}" x2="${CX}" y2="${y}" stroke="${COL[k]}" stroke-width="1.6" opacity=".75"/>`);
    let glyph;
    if (part === 'faders') glyph = `<line x1="22" y1="${y}" x2="92" y2="${y}" stroke="#6b6358" stroke-width="4" stroke-linecap="round"/><rect x="${36 + i * 14}" y="${y - 6}" width="9" height="12" rx="2" fill="${ink}"/>` + t(100, y + 4, label, 10.5, 'start', dim);
    else if (part === 'ladderA' && pin === 'P0.02') glyph = [0, 1, 2, 3, 4].map(k2 => `<rect x="${12 + k2 * 17}" y="${y - 6}" width="13" height="12" rx="3" fill="#36302a" stroke="${dim}"/>`).join('') + t(100, y + 4, 'ladder A', 10.5, 'start', dim);
    else if (part === 'ladderB') glyph = `<path d="M14 ${y} l6 -6 h56 l6 6 l-6 6 h-56 z" fill="#36302a" stroke="${dim}"/>` + t(100, y + 4, 'ladder B', 10.5, 'start', dim);
    else if (part === 'dots') glyph = `<circle cx="30" cy="${y}" r="7" fill="#36302a" stroke="${dim}"/>` + t(26, y + 3.5, '••', 8, 'start', ink) + t(100, y + 4, '•• button', 10.5, 'start', dim);
    else glyph = `<path d="M18 ${y} h10 l3 -5 l5 10 l5 -10 l5 10 l5 -10 l3 5 h10" fill="none" stroke="${dim}"/>` + t(100, y + 4, label, 10.5, 'start', dim);
    o.push(hot(part, glyph));
    o.push(hot(pin, `<rect x="${CX + 2}" y="${y - 8}" width="44" height="16" rx="3" fill="${COL[k]}" opacity=".22"/>` + t(CX + 6, y + 4, pin, 10, 'start', ink)));
  });
  // top: eight LEDs
  const top = ['P0.29', 'P0.26', 'P1.15', 'P1.14', 'P1.13', 'P0.00', 'P1.12', 'P0.01'];
  top.forEach((pin, i) => {
    const x = CX + 16 + i * 24 + (i > 3 ? 4 : 0);
    o.push(`<line x1="${x}" y1="56" x2="${x}" y2="${CY}" stroke="${COL.out}" stroke-width="1.6" opacity=".75"/>`);
    o.push(hot('leds', `<circle cx="${x}" cy="46" r="7" fill="#ffd36e" opacity=".9"/><path d="M${x - 4} 66 l4 4 l4 -4" stroke="${dim}" fill="none"/>`));
    o.push(hot(pin, `<rect x="${x - 8}" y="${CY + 2}" width="16" height="44" rx="3" fill="${COL.out}" opacity=".22"/>` + t(x + 3.5, CY + 6, pin, 9.5, 'start', ink, `transform="rotate(90 ${x + 3.5} ${CY + 6})"`)));
  });
  o.push(t(CX + 52, 26, 'track LEDs', 10, 'middle', dim), t(CX + 150, 26, 'play row', 10, 'middle', dim));
  // right: the codecs on I2C and I2S
  const ry = i => CY + 60 + i * 30 + (i > 1 ? 14 : 0);
  const right = [['P1.11', 'SCL'], ['P1.07', 'SDA'], ['P1.09', 'DOUT'], ['P0.11', 'LRCLK'], ['P0.12', 'BCLK']];
  right.forEach(([pin, short], i) => {
    const y = ry(i);
    o.push(`<line x1="${CX + CW}" y1="${y}" x2="${CX + CW + 74 + (i > 1 ? 10 : 0)}" y2="${y}" stroke="${COL.bus}" stroke-width="1.6" opacity=".75"/>`);
    o.push(t(CX + CW + 40, y - 3, short, 9, 'middle', dim));
    o.push(hot(pin, `<rect x="${CX + CW - 46}" y="${y - 8}" width="44" height="16" rx="3" fill="${COL.bus}" opacity=".22"/>` + t(CX + CW - 6, y + 4, pin, 10, 'end', ink)));
  });
  o.push(`<line x1="${CX + CW + 74}" y1="${ry(0)}" x2="${CX + CW + 74}" y2="${CY + 206}" stroke="${COL.bus}" stroke-width="2" opacity=".5"/>`);
  o.push(`<line x1="${CX + CW + 84}" y1="${ry(2)}" x2="${CX + CW + 84}" y2="${CY + 206}" stroke="${COL.bus}" stroke-width="2" opacity=".5"/>`);
  o.push(hot('cs42l42', `<rect x="${CX + CW + 96}" y="${CY + 40}" width="120" height="62" rx="6" fill="${chip}" stroke="${COL.bus}"/>` +
    t(CX + CW + 156, CY + 66, 'CS42L42', 12, 'middle') + t(CX + CW + 156, CY + 82, 'headphones · 0x48', 9.5, 'middle', dim)));
  o.push(hot('tas2505', `<rect x="${CX + CW + 96}" y="${CY + 170}" width="120" height="62" rx="6" fill="${chip}" stroke="${COL.bus}"/>` +
    t(CX + CW + 156, CY + 196, 'TAS2505', 12, 'middle') + t(CX + CW + 156, CY + 212, 'speaker amp · 0x18', 9.5, 'middle', dim)));
  for (const yy of [CY + 64, CY + 194]) o.push(`<line x1="${CX + CW + 74}" y1="${yy}" x2="${CX + CW + 96}" y2="${yy}" stroke="${COL.bus}" opacity=".5"/>`);
  for (const yy of [CY + 80, CY + 206]) o.push(`<line x1="${CX + CW + 84}" y1="${yy}" x2="${CX + CW + 96}" y2="${yy}" stroke="${COL.bus}" opacity=".5"/>`);
  // bottom: power and storage
  const B = CY + CH;
  o.push(`<line x1="${CX + 30}" y1="${B}" x2="${CX + 30}" y2="${B + 40}" stroke="${COL.analog}" stroke-width="1.6" opacity=".75"/>`);
  o.push(hot('P0.28', `<rect x="${CX + 8}" y="${B - 20}" width="44" height="16" rx="3" fill="${COL.analog}" opacity=".22"/>` + t(CX + 12, B - 8, 'P0.28', 10, 'start', ink)));
  o.push(hot('battery', `<rect x="40" y="${B + 50}" width="110" height="44" rx="6" fill="#2a2420" stroke="${COL.analog}"/><rect x="150" y="${B + 64}" width="6" height="16" fill="${COL.analog}"/>` +
    t(95, B + 70, 'LiPo cell', 11.5, 'middle') + t(95, B + 85, '3.0 – 4.2 V', 9.5, 'middle', dim)));
  o.push(`<path d="M156 ${B + 72} H${CX + 30} V${B + 40}" fill="none" stroke="${COL.analog}" stroke-width="1.6" opacity=".75"/>`);
  o.push(hot('P0.28', `<path d="M${CX + 30} ${B + 44} l-5 3 l10 4 l-10 4 l10 4 l-5 3" fill="none" stroke="${ink}"/>` + t(CX + 20, B + 56, 'divider', 9.5, 'end', dim)));
  o.push(hot('charger', `<rect x="${CX + 70}" y="${B + 50}" width="96" height="44" rx="6" fill="${chip}" stroke="#6b6358"/>` + t(CX + 118, B + 70, 'BQ24232', 11, 'middle') + t(CX + 118, B + 85, 'charger', 9.5, 'middle', dim)));
  o.push(hot('usb', `<rect x="${CX + 186}" y="${B + 58}" width="54" height="26" rx="13" fill="#151311" stroke="${ink}"/>` + t(CX + 213, B + 75, 'USB-C', 9.5, 'middle')));
  o.push(`<line x1="${CX + 166}" y1="${B + 72}" x2="${CX + 186}" y2="${B + 72}" stroke="#6b6358"/><line x1="${CX + 150}" y1="${B}" x2="${CX + 150}" y2="${B + 50}" stroke="#6b6358" stroke-dasharray="3 3"/>`);
  o.push(hot('emmc', `<rect x="${CX + 262}" y="${B + 30}" width="96" height="40" rx="6" fill="${chip}" stroke="#6b6358"/>` + t(CX + 310, B + 48, 'eMMC', 11, 'middle') + t(CX + 310, B + 62, '≈ 4 GB', 9.5, 'middle', dim)));
  o.push(`<path d="M${CX + 190} ${B} V${B + 20} H${CX + 310} V${B + 30}" fill="none" stroke="#6b6358"/>`);
  o.push(hot('bt', `<rect x="${CX + 262}" y="${B + 78}" width="140" height="34" rx="6" fill="${chip}" stroke="#6b6358"/>` + t(CX + 332, B + 99, 'CYBT-353027 · Bluetooth', 9.5, 'middle')));
  o.push(hot('fpc', `<path d="M40 ${B + 126} h120 l10 -6 h40" fill="none" stroke="#c9a46a" stroke-width="7" stroke-linecap="round" opacity=".8"/>` + t(40, B + 112, 'FPC ribbon (fragile)', 9.5, 'start', dim)));
  return `<svg viewBox="0 0 720 ${B + 138}" xmlns="http://www.w3.org/2000/svg" font-family="Plex, ui-monospace, Menlo, monospace">${o.join('')}</svg>`;
}

/** what a click on `id` means: { title, text } */
export function explain(id) {
  if (PINS[id]) return { title: id + ' · ' + PINS[id].what, text: PINS[id].text, pin: true };
  if (PARTS[id]) return { title: PARTS[id].title, text: PARTS[id].text };
  return null;
}
