// uxn.js: the uxn virtual machine and enough of Varvara (the computer around it) to make
// pictures, sound and words. Pure JavaScript, no DOM: node runs it in the tests.
//
// uxn is the tiny computer Hundred Rabbits (Devine Lu Linvega and Rek Bell) designed so their
// software would keep working on small, old, low-power machines while they live on a sailboat.
// It has 64 KB of memory, two 256-byte stacks (working and return) and 16 devices of 16 ports.
//
//   const m = new Varvara(); m.boot(rom); m.frame(); m.press('down'); m.screen.pixel(x, y)

const s8 = v => (v & 0x80 ? v - 256 : v);

export class Stack {
  constructor() { this.dat = new Uint8Array(256); this.ptr = 0; }
  push(v) { this.dat[this.ptr] = v; this.ptr = (this.ptr + 1) & 0xff; }
  push2(v) { this.push((v >> 8) & 0xff); this.push(v & 0xff); }
  items() { return Array.from(this.dat.slice(0, this.ptr)); }
}

export class Uxn {
  constructor() {
    this.ram = new Uint8Array(0x10000);
    this.dev = new Uint8Array(0x100);
    this.wst = new Stack(); this.rst = new Stack();
    this.pc = 0x100; this.steps = 0;
    this.dei = port => this.dev[port];
    this.deo = () => {};
  }
  /** one instruction; false when it was BRK */
  step() {
    const ram = this.ram;
    let pc = this.pc;
    const ins = ram[pc]; pc = (pc + 1) & 0xffff;
    this.steps++;
    const op = ins & 0x1f;
    if (op === 0) {
      switch (ins) {
        case 0x00: this.pc = pc; return false;                                   // BRK
        case 0x20: {                                                             // JCI
          const w = this.wst; w.ptr = (w.ptr - 1) & 0xff;
          if (!w.dat[w.ptr]) { this.pc = (pc + 2) & 0xffff; return true; }
          this.pc = (pc + ((ram[pc] << 8) | ram[(pc + 1) & 0xffff]) + 2) & 0xffff; return true;
        }
        case 0x40: this.pc = (pc + ((ram[pc] << 8) | ram[(pc + 1) & 0xffff]) + 2) & 0xffff; return true;   // JMI
        case 0x60: this.rst.push2((pc + 2) & 0xffff);                                                     // JSI
          this.pc = (pc + ((ram[pc] << 8) | ram[(pc + 1) & 0xffff]) + 2) & 0xffff; return true;
        default: {                                                               // LIT LIT2 LITr LIT2r
          const s = ins & 0x40 ? this.rst : this.wst;
          s.push(ram[pc]); pc = (pc + 1) & 0xffff;
          if (ins & 0x20) { s.push(ram[pc]); pc = (pc + 1) & 0xffff; }
          this.pc = pc; return true;
        }
      }
    }
    const sm = ins & 0x20, km = ins & 0x80;
    const s = ins & 0x40 ? this.rst : this.wst, o = ins & 0x40 ? this.wst : this.rst;
    const d = s.dat;
    let p = s.ptr;
    const pop = () => { if (sm) { p = (p - 2) & 0xff; return (d[p] << 8) | d[(p + 1) & 0xff]; } p = (p - 1) & 0xff; return d[p]; };
    const pop8 = () => { p = (p - 1) & 0xff; return d[p]; };
    const commit = () => { if (!km) s.ptr = p; };
    const push = v => { if (sm) s.push2(v & 0xffff); else s.push(v & 0xff); };
    const peek = a => sm ? (ram[a & 0xffff] << 8) | ram[(a + 1) & 0xffff] : ram[a & 0xffff];
    const poke = (a, v) => { if (sm) { ram[a & 0xffff] = (v >> 8) & 0xff; ram[(a + 1) & 0xffff] = v & 0xff; } else ram[a & 0xffff] = v & 0xff; };
    const jump = a => { pc = sm ? a : (pc + s8(a)) & 0xffff; };
    let a, b, c;
    switch (op) {
      case 1: a = pop(); commit(); push(a + 1); break;                           // INC
      case 2: pop(); commit(); break;                                            // POP
      case 3: b = pop(); pop(); commit(); push(b); break;                        // NIP
      case 4: b = pop(); a = pop(); commit(); push(b); push(a); break;           // SWP
      case 5: c = pop(); b = pop(); a = pop(); commit(); push(b); push(c); push(a); break;   // ROT
      case 6: a = pop(); commit(); push(a); push(a); break;                      // DUP
      case 7: b = pop(); a = pop(); commit(); push(a); push(b); push(a); break;  // OVR
      case 8: b = pop(); a = pop(); commit(); s.push(a === b ? 1 : 0); break;    // EQU
      case 9: b = pop(); a = pop(); commit(); s.push(a !== b ? 1 : 0); break;    // NEQ
      case 10: b = pop(); a = pop(); commit(); s.push(a > b ? 1 : 0); break;     // GTH
      case 11: b = pop(); a = pop(); commit(); s.push(a < b ? 1 : 0); break;     // LTH
      case 12: a = pop(); commit(); jump(a); break;                              // JMP
      case 13: a = pop(); c = pop8(); commit(); if (c) jump(a); break;           // JCN
      case 14: a = pop(); commit(); o.push2(pc); jump(a); break;                 // JSR
      case 15: a = pop(); commit(); if (sm) o.push2(a); else o.push(a); break;   // STH
      case 16: a = pop8(); commit(); push(sm ? (ram[a] << 8) | ram[(a + 1) & 0xff] : ram[a]); break;   // LDZ (a short wraps inside the zero page)
      case 17: a = pop8(); b = pop(); commit();                                  // STZ
        if (sm) { ram[a] = (b >> 8) & 0xff; ram[(a + 1) & 0xff] = b & 0xff; } else ram[a] = b & 0xff;
        break;
      case 18: a = pop8(); commit(); push(peek(pc + s8(a))); break;              // LDR
      case 19: a = pop8(); b = pop(); commit(); poke(pc + s8(a), b); break;      // STR
      case 20: { const q = p; p = (p - 2) & 0xff; a = (d[p] << 8) | d[(p + 1) & 0xff]; void q; commit(); push(peek(a)); break; }   // LDA
      case 21: { p = (p - 2) & 0xff; a = (d[p] << 8) | d[(p + 1) & 0xff]; b = pop(); commit(); poke(a, b); break; }               // STA
      case 22: {                                                                 // DEI
        a = pop8();
        const v = sm ? (this.dei(a) << 8) | this.dei((a + 1) & 0xff) : this.dei(a);
        commit(); push(v); break;
      }
      case 23: a = pop8(); b = pop(); commit();                                 // DEO
        this.pc = pc;
        if (sm) { this.dev[a] = (b >> 8) & 0xff; this.deo(a); this.dev[(a + 1) & 0xff] = b & 0xff; this.deo((a + 1) & 0xff); }
        else { this.dev[a] = b; this.deo(a); }
        break;
      case 24: b = pop(); a = pop(); commit(); push(a + b); break;              // ADD
      case 25: b = pop(); a = pop(); commit(); push(a - b); break;              // SUB
      case 26: b = pop(); a = pop(); commit(); push(Math.imul(a, b)); break;    // MUL
      case 27: b = pop(); a = pop(); commit(); push(b ? Math.floor(a / b) : 0); break;   // DIV
      case 28: b = pop(); a = pop(); commit(); push(a & b); break;              // AND
      case 29: b = pop(); a = pop(); commit(); push(a | b); break;              // ORA
      case 30: b = pop(); a = pop(); commit(); push(a ^ b); break;              // EOR
      case 31: b = pop8(); a = pop(); commit(); push((a >> (b & 0xf)) << (b >> 4)); break;   // SFT
    }
    this.pc = pc;
    return true;
  }
  /** run from addr until BRK (true) or until `limit` instructions have gone by (false) */
  eval(addr, limit = 2e6) {
    if (!addr) return true;
    this.pc = addr;
    for (let i = 0; i < limit; i++) if (!this.step()) return true;
    return false;
  }
}

// ------------------------------------------------------------------ Varvara: the devices around uxn

const blending = [
  [0, 0, 0, 0, 1, 0, 1, 1, 2, 2, 0, 2, 3, 3, 3, 0],
  [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3],
  [1, 2, 3, 1, 1, 2, 3, 1, 1, 2, 3, 1, 1, 2, 3, 1],
  [2, 3, 1, 2, 2, 3, 1, 2, 2, 3, 1, 2, 2, 3, 1, 2]];

export class Screen {
  constructor(w = 256, h = 192) { this.resize(w, h); this.palette = ['#efefef', '#17112b', '#b9a6f2', '#ef7d6b']; this.paletteSet = false; this.pixels = 0; this.sprites = 0; this.dirty = true; }
  resize(w, h) {
    w = Math.max(8, Math.min(512, w)); h = Math.max(8, Math.min(512, h));
    this.width = w; this.height = h;
    this.bg = new Uint8Array(w * h); this.fg = new Uint8Array(w * h); this.dirty = true;
  }
  /** the colour (0-3) showing at x, y: the foreground unless it's 0 there */
  pixel(x, y) { if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0; const i = x + y * this.width; return this.fg[i] || this.bg[i]; }
  /** how many pixels are not colour 0 */
  count(color = null) { let n = 0; for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) { const v = this.pixel(x, y); if (color === null ? v : v === color) n++; } return n; }
  put(layer, x, y, c) { if (x >= 0 && y >= 0 && x < this.width && y < this.height) layer[x + y * this.width] = c; }
  /** the picture as RGBA bytes (for a canvas ImageData) */
  rgba(out) {
    const cols = this.palette.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    for (let i = 0, n = this.width * this.height; i < n; i++) {
      const c = cols[this.fg[i] || this.bg[i]];
      out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255;
    }
    return out;
  }
}

export const BUTTONS = { a: 0x01, b: 0x02, select: 0x04, start: 0x08, up: 0x10, down: 0x20, left: 0x40, right: 0x80 };

export class Varvara {
  constructor({ width = 256, height = 192, cpu = null, files = null, clock = null } = {}) {
    this.u = cpu || new Uxn();             // cpu: anything with ram, dev, wst, rst, eval(addr, limit) (the "write uxn itself" lesson plugs its own in)
    this.files = files || {};              // the disk the File devices see: { 'name.txt': Uint8Array }
    this.clock = clock;                    // () => Date, for the Datetime device (the real time when null)
    this.file = [0, 1].map(() => ({ name: '', state: 0, pos: 0 }));
    this.screen = new Screen(width, height);
    this.out = []; this.err = [];          // what the program wrote to Console/write and Console/error
    this.notes = [];                       // every note started on an Audio device
    this.onNote = null;                    // called with each note as it starts
    this.halted = 0; this.frames = 0; this.running = false;
    this.u.deo = port => this.deo(port);
    this.u.dei = port => this.dei(port);
  }
  get ram() { return this.u.ram; }
  get dev() { return this.u.dev; }
  peek2(port) { return (this.u.dev[port] << 8) | this.u.dev[(port + 1) & 0xff]; }
  poke2(port, v) { this.u.dev[port] = (v >> 8) & 0xff; this.u.dev[(port + 1) & 0xff] = v & 0xff; }

  dei(port) {
    const d = this.u.dev;
    switch (port) {
      case 0x04: return this.u.wst.ptr;
      case 0x05: return this.u.rst.ptr;
      case 0x22: return this.screen.width >> 8; case 0x23: return this.screen.width & 0xff;
      case 0x24: return this.screen.height >> 8; case 0x25: return this.screen.height & 0xff;
    }
    if (port >= 0xc0 && port < 0xcb) {                                 // Datetime
      const t = this.clock ? this.clock() : new Date(), doy = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(t.getFullYear(), 0, 1)) / 864e5);
      const v = [t.getFullYear() >> 8, t.getFullYear() & 0xff, t.getMonth(), t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds(), t.getDay(), doy >> 8, doy & 0xff, 0];
      return v[port - 0xc0];
    }
    return d[port];
  }

  deo(port) {
    const d = this.u.dev;
    switch (port) {
      case 0x04: this.u.wst.ptr = d[4]; return;
      case 0x05: this.u.rst.ptr = d[5]; return;
      case 0x08: case 0x09: case 0x0a: case 0x0b: case 0x0c: case 0x0d: {
        const r = this.peek2(0x08), g = this.peek2(0x0a), b = this.peek2(0x0c), hx = v => v.toString(16).repeat(2);
        this.screen.palette = [0, 1, 2, 3].map(i => { const sh = 12 - i * 4; return '#' + hx((r >> sh) & 15) + hx((g >> sh) & 15) + hx((b >> sh) & 15); });
        this.screen.paletteSet = true; this.screen.dirty = true; return;
      }
      case 0x0e: if (d[0x0e]) {
        const hx = v => v.toString(16).padStart(2, '0');
        const line = st => { let t = ''; for (let k = 8; k >= 1; k--) { const i = (st.ptr - k) & 0xff; t += hx(st.dat[i]) + (i === 0xff ? '|' : ' '); } return t; };
        this.err.push(...new TextEncoder().encode(`WST ${line(this.u.wst)}< \nRST ${line(this.u.rst)}< \n`));
      } return;
      case 0x0f: this.halted = d[0x0f] & 0x7f || (d[0x0f] ? 0x80 : 0); return;
      case 0x18: this.out.push(d[0x18]); return;
      case 0x19: this.err.push(d[0x19]); return;
      case 0x23: case 0x25: this.screen.resize(this.peek2(0x22), this.peek2(0x24)); return;
      case 0x2e: return this.pixel();
      case 0x2f: return this.sprite();
    }
    if ((port & 0xf) === 0xf && port >= 0x3f && port <= 0x6f) this.note(port & 0xf0);
    if (port >= 0xa0 && port < 0xc0) this.fileDeo(port & 0xf0, port & 0xf);
  }

  /** the File devices (a0 and b0): a name, a length, then an address written to read or write starts the work */
  fileDeo(base, p) {
    const d = this.u.dev, ram = this.u.ram, c = this.file[(base - 0xa0) >> 4];
    const length = addr => Math.min(this.peek2(base + 0xa), 0x10000 - addr);
    const done = n => this.poke2(base + 0x2, n);
    const bytes = () => this.files[c.name];
    if (p === 0x9) {                                                 // name: a zero-ended string in memory
      let a = this.peek2(base + 0x8), name = '';
      while (a < 0x10000 && ram[a]) name += String.fromCharCode(ram[a++]);
      c.name = name; c.state = 0; c.pos = 0; done(0);
    } else if (p === 0xd) {                                          // read: up to length bytes, carrying on where the last read stopped
      const addr = this.peek2(base + 0xc), len = length(addr);
      if (c.state !== 1) { c.state = 1; c.pos = 0; c.dir = c.name === '.' ? this.listing() : null; }
      const src = c.dir || bytes();
      if (!src) return done(0);
      const n = Math.max(0, Math.min(len, src.length - c.pos));
      ram.set(src.subarray(c.pos, c.pos + n), addr); c.pos += n; done(n);
    } else if (p === 0xf) {                                          // write: length bytes; the first write empties the file unless append is 01
      const addr = this.peek2(base + 0xe), len = length(addr);
      if (!c.name || c.name === '.') return done(0);
      if (c.state !== 2) { c.state = 2; if (!d[base + 0x7] || !bytes()) this.files[c.name] = new Uint8Array(0); }
      const old = bytes(), out = new Uint8Array(old.length + len);
      out.set(old); out.set(ram.subarray(addr, addr + len), old.length);
      this.files[c.name] = out; done(len);
    } else if (p === 0x6) { delete this.files[c.name]; c.state = 0; done(0); }   // delete
    else if (p === 0x5) {                                            // stat: the size as hex digits (!!!! when there is no such file, ---- for a folder)
      const addr = this.peek2(base + 0x4), len = length(addr), f = bytes();
      const text = c.name === '.' ? '-'.repeat(len) : !f ? '!'.repeat(len) : len > 8 || f.length >= 16 ** len ? '?'.repeat(len) : f.length.toString(16).padStart(len, '0');
      for (let i = 0; i < len; i++) ram[addr + i] = text.charCodeAt(i);
      done(len);
    }
  }
  /** a folder, read as a file: one line each, "size-in-hex name" */
  listing() {
    const t = Object.keys(this.files).sort().map(n => (this.files[n].length < 0x10000 ? this.files[n].length.toString(16).padStart(4, '0') : '????') + ' ' + n + '\n').join('');
    return new TextEncoder().encode(t);
  }
  /** a file on the disk as text (null when it isn't there) */
  fileText(name) { return this.files[name] ? new TextDecoder().decode(this.files[name]) : null; }

  pixel() {
    const d = this.u.dev, sc = this.screen, ctrl = d[0x2e], color = ctrl & 3;
    let x0 = this.peek2(0x28), y0 = this.peek2(0x2a);
    const layer = ctrl & 0x40 ? sc.fg : sc.bg;
    if (ctrl & 0x80) {                                               // fill to the edges
      let x1 = sc.width, y1 = sc.height;
      if (ctrl & 0x10) { x1 = x0; x0 = 0; }
      if (ctrl & 0x20) { y1 = y0; y0 = 0; }
      for (let y = y0; y < y1 && y < sc.height; y++) for (let x = x0; x < x1 && x < sc.width; x++) layer[x + y * sc.width] = color;
    } else {
      sc.put(layer, x0, y0, color);
      sc.pixels++;
      if (d[0x26] & 1) this.poke2(0x28, x0 + 1);
      if (d[0x26] & 2) this.poke2(0x2a, y0 + 1);
    }
    sc.dirty = true;
  }

  sprite() {
    const d = this.u.dev, sc = this.screen, ram = this.u.ram;
    const ctrl = d[0x2f], move = d[0x26], length = move >> 4, twobpp = !!(ctrl & 0x80);
    const layer = ctrl & 0x40 ? sc.fg : sc.bg, color = ctrl & 0xf;
    const flipx = ctrl & 0x10, flipy = ctrl & 0x20, fx = flipx ? -1 : 1, fy = flipy ? -1 : 1;
    const x = this.peek2(0x28), y = this.peek2(0x2a);
    const dx = (move & 1) << 3, dy = (move & 2) << 2;
    let addr = this.peek2(0x2c);
    const addrIncr = (move & 4) << (1 + (twobpp ? 1 : 0));
    const dyx = dy * fx, dxy = dx * fy, opaque = color % 5;
    for (let i = 0; i <= length; i++) {
      const x1 = (x + dyx * i) & 0xffff, y1 = (y + dxy * i) & 0xffff;
      for (let v = 0; v < 8; v++) {
        let ch = ram[(addr + v) & 0xffff] | (twobpp ? ram[(addr + v + 8) & 0xffff] << 8 : 0);
        const yy = (y1 + (flipy ? 7 - v : v)) & 0xffff;
        for (let hh = 7; hh >= 0; hh--, ch >>= 1) {
          const c = (ch & 1) | ((ch >> 7) & 2);
          if (opaque || c) sc.put(layer, (x1 + (flipx ? 7 - hh : hh)) & 0xffff, yy, blending[c][color]);
        }
      }
      sc.sprites++;
      addr = (addr + addrIncr) & 0xffff;
    }
    if (move & 1) this.poke2(0x28, x + dx * fx);
    if (move & 2) this.poke2(0x2a, y + dy * fy);
    if (move & 4) this.poke2(0x2c, addr);
    sc.dirty = true;
  }

  note(base) {
    const d = this.u.dev, ram = this.u.ram;
    const pitch = d[base + 0xf] & 0x7f, len = this.peek2(base + 0xa), addr = this.peek2(base + 0xc);
    const wave = len ? ram.slice(addr, Math.min(0x10000, addr + Math.min(len, 0x10000))) : null;
    const n = { channel: (base - 0x30) >> 4, pitch, loop: !(d[base + 0xf] & 0x80), adsr: this.peek2(base + 0x8), volume: d[base + 0xe],
      wave, frame: this.frames, steps: this.u.steps };
    this.notes.push(n);
    if (this.onNote) this.onNote(n);
  }

  /** load a ROM and run its reset vector (from |0100) */
  boot(rom, limit = 2e6) {
    const u = this.u;
    u.ram.fill(0); u.dev.fill(0); u.wst.ptr = 0; u.rst.ptr = 0; u.steps = 0;
    u.ram.set(rom.subarray ? rom.subarray(0, 0xff00) : rom, 0x100);
    this.out = []; this.err = []; this.notes = []; this.halted = 0; this.frames = 0;
    this.screen.pixels = 0; this.screen.sprites = 0;
    this.file.forEach(c => { c.name = ''; c.state = 0; c.pos = 0; });
    this.running = !u.eval(0x100, limit);       // true: it never reached BRK
    return !this.running;
  }
  /** one screen frame: runs the Screen/vector (60 times a second in a real Varvara) */
  frame(limit = 2e5) {
    if (this.halted) return;
    this.frames++;
    const v = this.peek2(0x20);
    if (v) this.u.eval(v, limit);
  }
  /** a controller button ('up', 'a'...) or a key (a character or a code) going down, then up */
  press(what, limit = 2e5) {
    if (this.halted) return;
    const v = this.peek2(0x80), d = this.u.dev;
    if (typeof what === 'string' && BUTTONS[what] !== undefined) {
      d[0x82] |= BUTTONS[what]; this.u.eval(v, limit);
      d[0x82] &= ~BUTTONS[what]; this.u.eval(v, limit);
    } else {
      d[0x83] = typeof what === 'number' ? what : what.charCodeAt(0);
      this.u.eval(v, limit); d[0x83] = 0;
    }
  }
  buttonDown(name, down, limit = 2e5) {
    if (this.halted) return;
    const d = this.u.dev;
    if (down) d[0x82] |= BUTTONS[name]; else d[0x82] &= ~BUTTONS[name];
    this.u.eval(this.peek2(0x80), limit);
  }
  /** the mouse at x, y with buttons state (1 = pressed) */
  mouse(x, y, state, limit = 2e5) {
    if (this.halted) return;
    this.poke2(0x92, x); this.poke2(0x94, y); this.u.dev[0x96] = state;
    this.u.eval(this.peek2(0x90), limit);
  }
  /** the mouse wheel: how far it turned (signed shorts), then the vector */
  scroll(dx, dy, limit = 2e5) {
    if (this.halted) return;
    this.poke2(0x9a, dx & 0xffff); this.poke2(0x9c, dy & 0xffff);
    this.u.eval(this.peek2(0x90), limit);
    this.poke2(0x9a, 0); this.poke2(0x9c, 0);
  }
  /** a character typed into the console */
  type(ch, limit = 2e5) {
    if (this.halted) return;
    this.u.dev[0x12] = typeof ch === 'number' ? ch : ch.charCodeAt(0); this.u.dev[0x17] = 1;
    this.u.eval(this.peek2(0x10), limit);
  }
  get text() { return new TextDecoder().decode(new Uint8Array(this.out)); }
  get errText() { return new TextDecoder().decode(new Uint8Array(this.err)); }
}

// ------------------------------------------------------------------ sound

export const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

/** a note from an Audio device as samples (-1..1) at `sr`: its waveform (or a triangle) shaped by ADSR */
export function renderNote(n, sr = 48000) {
  const A = (n.adsr >> 12) & 15, D = (n.adsr >> 8) & 15, S = (n.adsr >> 4) & 15, R = n.adsr & 15;
  const step = sr / 15;
  const a = A * step, dd = a + D * step, ss = dd + S * step, rr = ss + R * step;
  const total = Math.min(sr * 4, Math.max(1, Math.round(rr || sr * 0.5)));
  const vol = (((n.volume >> 4) + (n.volume & 15)) / 30) || 0.5;
  const f = mtof(n.pitch), out = new Float32Array(total), w = n.wave;
  const env = t => {
    if (!rr) return 1;
    if (t < a) return t / a;
    if (t < dd) return 1 - 0.5 * (t - a) / (dd - a);
    if (t < ss) return 0.5;
    return 0.5 * (rr - t) / (rr - ss);
  };
  for (let i = 0; i < total; i++) {
    let x;
    if (w && w.length) {
      if (w.length <= 256) { const ph = (i * f / sr) % 1; x = (w[Math.floor(ph * w.length)] - 128) / 128; }
      else { const k = Math.floor(i * f / mtof(60) * 44100 / sr); if (k >= w.length) { if (!n.loop) break; } x = (w[k % w.length] - 128) / 128; }
    } else { const ph = (i * f / sr) % 1; x = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4; }
    out[i] = x * env(i) * vol * 0.8;
  }
  return out;
}

/** bytes as 8-bit unsigned samples at `rate`, held to 48 kHz (what a cheap DAC does) */
export function bytesToSamples(bytes, rate = 8000, sr = 48000) {
  const k = sr / rate, out = new Float32Array(Math.floor(bytes.length * k));
  for (let i = 0; i < out.length; i++) out[i] = (bytes[Math.floor(i / k)] - 128) / 128;
  return out;
}

// ------------------------------------------------------------------ reading a ROM back

import { opname } from './uxnasm.js';
/** the instruction at addr as text, and how many bytes it takes */
export function disasm(ram, addr) {
  const b = ram[addr & 0xffff];
  const hx = (v, n = 2) => v.toString(16).padStart(n, '0');
  const sh = () => (ram[(addr + 1) & 0xffff] << 8) | ram[(addr + 2) & 0xffff];
  if (b === 0x20 || b === 0x40 || b === 0x60) return { text: opname(b) + ' ' + hx((addr + 3 + sh()) & 0xffff, 4), size: 3 };
  if ((b & 0x1f) === 0 && b & 0x80) return b & 0x20 ? { text: '#' + hx(sh(), 4) + (b & 0x40 ? 'r' : ''), size: 3 } : { text: '#' + hx(ram[(addr + 1) & 0xffff]) + (b & 0x40 ? 'r' : ''), size: 2 };
  return { text: opname(b), size: 1 };
}
