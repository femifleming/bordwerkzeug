// fork: a pocket copy of the parts of your forks that the lessons read.
//
// These are excerpts, trimmed from the real files (read-only) in ~/cirrostratus, ~/wingie-alt and ~/octa/aeria,
// so line numbers are the excerpt's own. Each file says where the whole one lives.
// No Elektron code is in here, ever: only octabam's own (MIT) words about it.

export const REPO = {
  'cirrostratus-monsoon/README.md': `# Cirrostratus (excerpt; the whole file is ~/cirrostratus/cirrostratus-monsoon/README.md)
Alternative firmware for the Monsoon (Jak Plugg's 12HP Mutable Instruments Clouds variant):
30 modes in two banks, a 48 kHz floating-point engine, and a clean output section.

## Install
Download cirrostratus.wav from the latest release, hold FREEZE while powering on,
and play the file into IN L.

## Build and test
make -f monsoon/makefile              # firmware -> build/cirrostratus/cirrostratus.bin
make -f monsoon/makefile wav          # audio update file
make -f monsoon/makefile flash        # SWD (ST-Link + OpenOCD)

## Credits
Mutable Instruments / Emilie Gillet (Clouds, stmlib, audio bootloader), Tom
Burns (Monsoon firmware port), Jak Plugg (Monsoon hardware), ARM (CMSIS-DSP).
MIT licence; see LICENSE.
`,
  'cirrostratus-monsoon/LICENSE': `MIT License

Copyright (c) 2026 Cirrostratus contributors
Portions copyright (c) 2013-2020 Emilie Gillet (Mutable Instruments) and
Tom Burns, also under the MIT license. stmlib/third_party contains ARM CMSIS
and ST peripheral libraries under their own licenses.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.
`,
  'cirrostratus-monsoon/monsoon/makefile': `# Cirrostratus - alternative firmware for the Monsoon. (excerpt)
#   make -f monsoon/makefile          build build/cirrostratus/cirrostratus.bin
#   make -f monsoon/makefile wav      firmware update as audio (bootloader)

F_CPU          = 168000000L
FAMILY         = f4xx
BOOTLOADER     = monsoon_bootloader
TARGET         = cirrostratus
PACKAGES       = monsoon monsoon/drivers monsoon/dsp monsoon/dsp/modes stmlib/utils stmlib/system

include stmlib/makefile.inc

# Our own linker script (keeps libm, stops before the save-slot sectors).
LINKER_SCRIPT = monsoon/monsoon.ld

# Just the application (keeps the bootloader, settings and save slots).
flash: $(TARGET_BIN)
	openocd -f interface/stlink.cfg -f target/stm32f4x.cfg -c "program $(TARGET_BIN) 0x08008000 verify reset exit"
`,
  'cirrostratus-monsoon/monsoon/monsoon.cc': `// Cirrostratus firmware - entry point. (excerpt)
//
// Hardware: Monsoon (Jak Plugg), a 12HP Clouds variant: STM32F405 + WM8731.
// Audio runs at 48 kHz in blocks of 32 frames from the codec DMA interrupt;
// the main loop runs the UI and the modes' background work (FFTs etc).

Engine engine;
Codec codec;
CvScaler cv_scaler;
Ui ui;
Controls controls;

// The two big RAM blocks the engine carves up. No malloc anywhere.
uint8_t block_main[kMainMemoryBytes] __attribute__ ((aligned (8)));
uint8_t block_ccm[kCcmMemoryBytes] __attribute__ ((aligned (8), section (".ccmdata")));

void SysTick_Handler() {
  ui.Poll();
}

void FillBuffer(Codec::Frame* input, Codec::Frame* output, size_t n) {
  const uint32_t t0 = DWT->CYCCNT;
  cv_scaler.Read(&controls);
  engine.Process(controls, reinterpret_cast<const ShortFrame*>(input),
                 reinterpret_cast<ShortFrame*>(output), n);
  engine.set_shed(DWT->CYCCNT - t0 > kShedCycles);
}

void Init() {
  settings.Init();
  bool engine_ok = engine.Init(block_main, sizeof(block_main),
                               block_ccm, sizeof(block_ccm));
  if (!codec.Init(master, 48000)) {
    ui.Panic();
  }
  if (!codec.Start(kBlockSize, &FillBuffer)) {
    ui.Panic();
  }
}

int main(void) {
  RunStaticConstructors();
  Init();
  while (1) {
    ui.DoEvents();
    engine.Prepare();
  }
}
`,
  'cirrostratus-monsoon/monsoon/monsoon.ld': `/* Cirrostratus: application from 0x08008000 to 0x0807FFFF (480 KB). Sectors
   8-11 above it hold the four save slots. (excerpt) */

MEMORY
{
  RAM (xrw)        : ORIGIN = 0x20000000, LENGTH = 128K
  CCMRAM (xrw)     : ORIGIN = 0x10000000, LENGTH = 64K
  FLASH (rx)       : ORIGIN = 0x08008000, LENGTH = 480K
}
`,
  'cirrostratus-monsoon/monsoon/dsp/mode.h': `// Interface every Monsoon HiFi mode implements. (excerpt)

class Mode {
 public:
  // Short name, used by the harness and the manual.
  virtual const char* name() const = 0;

  // Allocate everything from the arena and reset. Called from the main
  // loop while the mode is muted. Returns false if memory ran out.
  virtual bool Init(Arena* arena) = 0;

  // Audio interrupt: process n frames (n == kBlockSize on the module).
  virtual void Process(const Controls& c, const FloatFrame* in,
                       FloatFrame* out, size_t n) = 0;

  // Main loop: heavy, non-real-time work (FFTs, rebuilding tables).
  virtual void Prepare() { }
};
`,
  'cirrostratus-monsoon/monsoon/dsp/engine.h': `// (excerpt)
enum ModeId {
  MODE_SPRING,       // 1  spring reverb tank (was GRAINS until 1.5)
  MODE_SPECTRAL,     // 2  spectral freeze / resynthesis
  MODE_CONVOLVE,     // 3  convolution, freeze captures the IR
  MODE_RESONATOR,    // 4  sympathetic strings + jawari
  MODE_DIFFERENCE,   // 5  difference tones
  // ... 6 to 29 ...
  MODE_POLISH,       // 30 mastering chain
  MODE_LAST,
  MODE_FIRST = MODE_SPRING   // the lowest mode
};
`,
  'cirrostratus-monsoon/monsoon/dsp/engine.cc': `// (excerpt)
static SpectralMode spectral_mode;
static ConvolveMode convolve_mode;
static ResonatorMode resonator_mode;
// ... one static object for each mode ...
static PolishMode polish_mode;
static SpringMode spring_mode;

static Mode* const kModes[MODE_LAST] = {
  &spring_mode, &spectral_mode, &convolve_mode, &resonator_mode,
  &difference_mode, &cross_mode, &stretch_mode, &spreek_mode,
  &capture_mode, &gendy_mode, &shimmer_mode, &tape_mode, &plates_mode,
  &chloe_mode,
  &faltung_mode, &quell_mode, &leitner_mode, &tantri_mode, &harmonizer_mode,
  &putz_mode, &ensemble_mode, &barberpole_mode, &specdelay_mode, &choir_mode, &folder_mode,
  &hall_mode, &bloom_mode, &gamelan_mode, &mirror_mode, &polish_mode
};

// Header stored at the start of every save slot.
struct SlotHeader {
  uint32_t magic;
  uint16_t version;
  uint8_t mode;
  uint8_t option;
  uint32_t payload_size;
};
`,
  'cirrostratus-monsoon/monsoon/dsp/modes/cold_code.h': `// MONSOON_COLD: compile a function for size (-Os) on the firmware. For code
// that runs once (Init) or rarely, where flash matters more than speed.
// The host build (clang) ignores it.

#if defined(__GNUC__) && !defined(__clang__)
#define MONSOON_COLD __attribute__((optimize("Os")))
#else
#define MONSOON_COLD
#endif
`,
  'cirrostratus-monsoon/monsoon/bootloader/bootloader.cc': `// Copyright 2014 Olivier Gillet. (MIT; excerpt)

const double kSampleRate = 48000.0;
const double kModulationRate = 6000.0;
const double kBitRate = 12000.0;
const uint32_t kStartAddress = 0x08008000;

int main(void) {
  InitializeReception();
  Init();

  bool exit_updater = !switches.pressed_immediate(2);   // FREEZE held at power-on?

  while (!exit_updater) {
    // ... demodulate the audio into symbols, symbols into packets ...
      switch (state) {
        case PACKET_DECODER_STATE_OK:
          // copy the packet into rx_buffer; every 16 KB, write it to flash
          break;
        case PACKET_DECODER_STATE_ERROR_SYNC:
        case PACKET_DECODER_STATE_ERROR_CRC:
          error = true;
          break;
        case PACKET_DECODER_STATE_END_OF_TRANSMISSION:
          exit_updater = true;
          break;
      }
  }
  JumpTo(kStartAddress);
}
`,
  'cirrostratus-monsoon/stmlib/makefile.inc': `# Mutable Instruments' shared makefile (excerpt)

ARCHFLAGS = -mcpu=cortex-m4 -mthumb -mfloat-abi=hard -mfpu=fpv4-sp-d16 -mthumb-interwork -funroll-loops

CCFLAGS = -g -O2 -Wall -Werror -fdata-sections -ffunction-sections -fshort-enums $(ARCHFLAGS)

$(BUILD_DIR)%.o: %.cc
	$(CXX) -c $(CCFLAGS) $(CPPFLAGS) $< -o $@

$(TARGET_ELF):  $(OBJS)
	$(LD) $(LDFLAGS) -o $(TARGET_ELF) $(OBJS)

$(TARGET_BIN): $(TARGET_ELF)
	$(OBJCOPY) -O binary $< $@
`,
  'cirrostratus-stages/README.md': `# Cirrostratus Stages (excerpt; ~/cirrostratus/cirrostratus-stages/README.md)
A new mode for Stages in which every segment is its own instrument.
It is built on BRIBESTAGES (qiemem's bipolar multi-mode firmware plus segment linking,
envelope followers and sync LFOs). All of that still works in its own modes; Cirrostratus
Stages is one more mode, on button 6 (hold 5 s).

## Install
Patch a headphone out into the CV input of segment 6, set slider 6 to the middle,
hold button 6 and power on, play the .wav. The updater can't be damaged by a failed attempt.

## Credits
- Mutable Instruments / Emilie Gillet: Stages, stmlib, the audio bootloader (MIT).
- qiemem (and joeSeggiola): the bipolar multi-mode firmware (MIT).
- BRIBESTAGES by Bribery: linking, Follow and Sync LFO segments (MIT).
`,
  'cirrostratus-stages/LICENSE': `MIT License

Copyright 2012-2018 Emilie Gillet (Mutable Instruments).
Multi-mode and bipolar firmware changes copyright joeSeggiola and qiemem.
Linking and Follow changes copyright 2026 Bribery.
Cirrostratus Stages mode copyright 2026 femifleming.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software ... (the same MIT text)
`,
  'cirrostratus-stages/stages/modes.h': `namespace stages {
enum MultiMode {
  MULTI_MODE_STAGES = 0,
  MULTI_MODE_STAGES_ADVANCED = 5,
  MULTI_MODE_STAGES_SLOW_LFO = 2,
  MULTI_MODE_SIX_EG = 3,
  MULTI_MODE_OUROBOROS = 1,
  MULTI_MODE_OUROBOROS_ALTERNATE = 4,
  MULTI_MODE_DOBBEL = 6  // Cirrostratus Stages: every segment its own instrument
};
}
`,
  'cirrostratus-stages/stages/stages.cc': `// (excerpt)
const uint32_t kCyclesPerBlock = 72000000 / 31250 * kBlockSize;

void ProcessDobbel(IOBuffer::Block* block, size_t size) {
  const uint32_t start = DWT->CYCCNT;
  // ... copy the sliders, pots, CVs and gates into dobbel_input ...
  dobbel_engine->Process(settings.dobbel(), dobbel_input, dobbel_out, size);
  // ... turn dobbel_out into DAC codes ...
  load_cycles += DWT->CYCCNT - start;
}

int main(void) {
  Init();
  while (1) {
    const MultiMode mode = (MultiMode) settings.state().multimode;
    switch (mode) {
      case MULTI_MODE_DOBBEL:
        io_buffer.Process(&ProcessDobbel);
        break;
      case MULTI_MODE_SIX_EG:
        io_buffer.Process(&ProcessSixEg);
        break;
      case MULTI_MODE_OUROBOROS:
      case MULTI_MODE_OUROBOROS_ALTERNATE:
        io_buffer.Process(&ProcessOuroboros);
        break;
      default:
        io_buffer.Process(&Process);
        break;
    }
  }
}
`,
  'cirrostratus-stages/stages/dobbel.cc': `// Cirrostratus Stages engine. See dobbel.h. (excerpt)

// Code size: the module's flash is nearly full, so loops are not unrolled
// here, except the short per-sample ones of the oscillators, the effects and
// Engine::Process (HOT_LOOP: 8 samples a block, unrolled whole). The wave-bank, additive,
// Gendy, rider, echo and lo-fi loops measured as fast or faster rolled.
#if defined(__GNUC__) && !defined(__clang__)
#pragma GCC optimize ("no-unroll-loops")
#endif
#define HOT_LOOP _Pragma("GCC unroll 8")
`,
  'cirrostratus-stages/stmlib/linker_scripts/stm32f373x_flash_application_large.ld': `/* (excerpt) */
MEMORY
{
  RAM (xrw)        : ORIGIN = 0x20000000, LENGTH = 32K
  FLASH (rx)       : ORIGIN = 0x08008000, LENGTH = 224K
}
`,
  'wingie-alt/LICENSE': `GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.
 ...
`,
  'wingie-alt/firmware/WingieAlt/WingieAlt.ino': `// wingie-alt — alternative firmwares for the Meng Qi Wingie2. (excerpt)
//
// Hardware layer: codec (AC101), I2S audio task, the two AW9523 key
// expanders, faders, LEDs, MIDI, USB serial, settings.  The sound and the
// behaviour of the panel come from one "personality" chosen at build time
// with -DWA_FW=1..8 (see tools/build.sh).  Pins, codec setup and I2S config
// are taken unchanged from the stock Wingie2 firmware (GPLv3, Meng Qi).

static const int BLOCK = 64;
static const float CYCLES_PER_BLOCK = 240e6f * BLOCK / 44100.0f;

static void i2sInit() {
  i2s_pin_config_t pins = {};
  pins.bck_io_num = 27; pins.ws_io_num = 26; pins.data_out_num = 25; pins.data_in_num = 35;
  i2s_config_t cfg = {};
  cfg.sample_rate = 44100;
  cfg.bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT;
  cfg.dma_buf_count = 3;
  cfg.dma_buf_len = BLOCK;
  i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr);
  i2s_set_pin(I2S_NUM_0, &pins);
}

static void audioTask(void *) {
  for (;;) {
    i2s_read(I2S_NUM_0, rx, sizeof rx, &n, portMAX_DELAY);
    // ... 32-bit samples -> floats inL, inR ...
    P->audio(inL, inR, outL, outR, BLOCK);
    // ... floats -> 32-bit samples tx ...
    i2s_write(I2S_NUM_0, tx, sizeof tx, &w, portMAX_DELAY);
  }
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_MODE_NULL);
  P = wa::makePersonalityById(WA_FW);
  i2sInit();
  xTaskCreatePinnedToCore(audioTask, "audio", 6144, nullptr, 24, nullptr, 0);
  xTaskCreatePinnedToCore(controlTask, "control", 12288, nullptr, 1, nullptr, 1);
}

void loop() {
  MIDI.read();
  delay(1);
}
`,
  'wingie-alt/engine/personality.h': `// wingie-alt engine: the interface every firmware ("personality") implements. (excerpt)
//   control(ui)  ~ every 2 ms on core 1: read keys/faders, set parameters, LEDs
//   audio(...)   per 64-sample block on core 0
// Parameters cross cores as plain 32-bit floats/ints (atomic on the ESP32).

class Personality {
 public:
  virtual const char *name() const = 0;
  virtual void init() = 0;
  virtual void control(Ui &ui) = 0;
  virtual void audio(const float *inL, const float *inR, float *outL, float *outR, int n) = 0;
};

// Stock-style key to semitone with octave switch. Left side base is
// MIDI 48 (C3), right side one octave higher, as on the stock firmware.
inline int sideNote(int side, int key, int oct) { return 48 + key + oct * 12 + (side ? 12 : 0); }
`,
  'wingie-alt/tools/build.sh': `#!/bin/sh
# Build all eight firmwares (or the ones named) into dist/. (excerpt)
FQBN="esp32:esp32:esp32:PartitionScheme=default,FlashMode=dio,FlashFreq=80"
arduino-cli compile --fqbn "$FQBN" \\
  --build-property "compiler.cpp.extra_flags=-DWA_FW=$id -DWA_VERSION=\\"$VERSION\\" -O2" \\
  --output-dir "$out" firmware/WingieAlt
# one merged image per firmware, written at 0x0 (bootloader + partitions + boot_app0 + app)
esptool --chip esp32 merge_bin -o "dist/wingie-alt-$id-$slug.bin" \\
  --flash_mode dio --flash_freq 80m --flash_size 4MB \\
  0x1000 WingieAlt.ino.bootloader.bin 0x8000 WingieAlt.ino.partitions.bin \\
  0xe000 boot_app0.bin 0x10000 WingieAlt.ino.bin
`,
  'octa/aeria/README.md': `# octabam (excerpt; ~/octa/aeria is your clone, branch aeria)

octabam is a community remixer for the Elektron Octatrack's operating system.
You pick the features you want, and octabam builds them into one firmware
image from your own copy of OS 1.40C. Each feature is a module, credited to
its author. A named set of modules is a remix.

octabam is unofficial: it is not made, endorsed or supported by Elektron.

## No Elektron bytes
No Elektron binary is in this repository, and none may be added. A built
.bin or .syx contains Elektron's OS, so never share one: share the
repository and let everyone build their own.

## License
MIT for this repository's own code and documentation. It does not
cover Elektron's firmware, which is not distributed here.
`,
  'octa/aeria/docs/firmware/ARCHITECTURE.md': `# Octatrack firmware architecture (OS 1.40C) (excerpt)

| CPU       | Freescale ColdFire MCF54455 (32-bit, big-endian, 266 MHz) |
| Audio DSP | Freescale Symphony DSP56721: two DSP5636x cores, 200 MHz each |
| RAM       | 128 MB SDRAM at 0x40000000 |

.bin  = [ELUP hdr][seed] + XOR-feedback( [len] + ELEK( aPLib( MAIN OS ) ) ) + checksum
.syx  = SysEx 7-bit(              ELEK( aPLib( MAIN OS ) )              )

OS validation on update, error codes: -1 IO, -2 not a valid OS, -3 length,
-4 checksum, -5 MK1 not allowed, -6 cannot downgrade.
`,
  'octa/aeria/docs/contributing/MODULES.md': `# Writing a module (excerpt)

A Detour rewrites one stock instruction to reach a symbol. \`expect\`
is the stock bytes at \`site\` (whole instructions), asserted before anything
is written.

A Poke is a plain asserted rewrite.

## Declaring a ROM cave: CavePatch
A few hundred bytes planted in one of the OS image's free zero runs, hooked
by a jsr. The installer asserts the hook site still holds the stock bytes, plants a
jsr to the cave, and the cave replays what it displaced before its own work.
`,
};

/** the folders and files directly inside `path` ('' = the top) */
export function lsRepo(path = '') {
  path = String(path || '').replace(/^\.?\/+|\/+$/g, '');
  const pre = path ? path + '/' : '';
  const out = new Set();
  for (const f of Object.keys(REPO)) {
    if (!f.startsWith(pre)) continue;
    const rest = f.slice(pre.length), cut = rest.indexOf('/');
    out.add(cut < 0 ? rest : rest.slice(0, cut + 1));
  }
  return [...out].sort();
}

/** every line that matches (text or a /regex/), in the files under `path` */
export function grepRepo(pattern, path = '') {
  path = String(path || '').replace(/^\.?\/+|\/+$/g, '');
  const re = pattern instanceof RegExp ? pattern : new RegExp(String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const hits = [];
  for (const [f, text] of Object.entries(REPO)) {
    if (path && !(f === path || f.startsWith(path + '/'))) continue;
    text.split('\n').forEach((l, i) => { if (re.test(l)) hits.push({ file: f, line: i + 1, text: l }); });
  }
  return hits;
}
