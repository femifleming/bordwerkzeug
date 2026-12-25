/* ESP_I2S.h: a pretend I2S port (Wirewood's boards module), with the names of Arduino-ESP32 3.x.
 * I2S is three wires (bit clock, word select, data) that carry samples to a DAC chip such as the
 * PCM5102. On the real chip i2s.write waits until there's room; here it writes the samples into
 * the sound you hear, and moves the pretend clock on by as long as they last. */
#ifndef WW_ESP_I2S_H
#define WW_ESP_I2S_H
#include "Arduino.h"
#include "ww_rtos.h"
enum i2s_mode_t { I2S_MODE_STD, I2S_MODE_TDM, I2S_MODE_PDM_TX };
enum i2s_data_bit_width_t { I2S_DATA_BIT_WIDTH_8BIT = 8, I2S_DATA_BIT_WIDTH_16BIT = 16, I2S_DATA_BIT_WIDTH_24BIT = 24, I2S_DATA_BIT_WIDTH_32BIT = 32 };
enum i2s_slot_mode_t { I2S_SLOT_MODE_MONO = 1, I2S_SLOT_MODE_STEREO = 2 };
class I2SClass {
  int rate = 44100, channels = 2, bits = 16; bool on = false; double owed = 0;
public:
  void setPins(int bclk, int ws, int dout, int din = -1, int mclk = -1) {
    (void)din; (void)mclk;
    fprintf(stderr, "@@ i2s pins %d %d %d\n", bclk, ws, dout);
  }
  bool begin(i2s_mode_t, uint32_t r, i2s_data_bit_width_t b, i2s_slot_mode_t s) {
    rate = (int)r; bits = (int)b; channels = (int)s; on = true;
    ww_i2s_rate = rate; ww_i2s_ch = channels;
    ww_dma_setup(rate, channels, 6 * 240);                /* what the real driver sets up: 6 DMA buffers of 240 frames */
    fprintf(stderr, "@@ i2s begin %d %d %d\n", rate, bits, channels);
    return true;
  }
  void end() { on = false; }
  size_t write(const uint8_t *buf, size_t bytes) {
    if (!on || bits != 16) { delay(1); return 0; }
    const int16_t *s = (const int16_t *)buf;
    size_t n = bytes / 2;
    if (ww_rtos) { ww_dma_write(s, n / channels); return bytes; }     /* with tasks running: a real buffer that fills and empties */
    ww_i2s_add(s, n);
    owed += (double)(n / channels) * 1e6 / rate;          /* how long those samples take to play */
    uint64_t us = (uint64_t)owed; owed -= (double)us;
    ww_tick(us);
    return bytes;
  }
  size_t write(uint8_t b) { return write(&b, 1); }
};
#endif
