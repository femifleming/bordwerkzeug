/* the ESP-IDF "std" I2S driver (driver/i2s_std.h), pretend: the same names, the same steps.
 * i2s_new_channel -> i2s_channel_init_std_mode -> i2s_channel_enable -> i2s_channel_write, again and again.
 * dma_desc_num buffers of dma_frame_num frames sit between your task and the DAC: that many frames of
 * latency, and that much time your task may be late before the sound breaks. */
#ifndef WW_IDF_I2S_H
#define WW_IDF_I2S_H
#include "Arduino.h"
#include "ww_rtos.h"
#include "ESP_I2S.h"
typedef int gpio_num_t;
enum { GPIO_NUM_NC = -1, GPIO_NUM_0 = 0, GPIO_NUM_1, GPIO_NUM_2, GPIO_NUM_3, GPIO_NUM_4, GPIO_NUM_5, GPIO_NUM_6, GPIO_NUM_7, GPIO_NUM_8, GPIO_NUM_9,
  GPIO_NUM_10, GPIO_NUM_11, GPIO_NUM_12, GPIO_NUM_13, GPIO_NUM_14, GPIO_NUM_15, GPIO_NUM_16, GPIO_NUM_17, GPIO_NUM_18, GPIO_NUM_19,
  GPIO_NUM_20, GPIO_NUM_21, GPIO_NUM_22, GPIO_NUM_23, GPIO_NUM_25 = 25, GPIO_NUM_26, GPIO_NUM_27, GPIO_NUM_32 = 32, GPIO_NUM_33, GPIO_NUM_34,
  GPIO_NUM_35, GPIO_NUM_36, GPIO_NUM_39 = 39 };
#define I2S_GPIO_UNUSED GPIO_NUM_NC
typedef enum { I2S_NUM_0 = 0, I2S_NUM_1 = 1, I2S_NUM_AUTO = 2 } i2s_port_t;
typedef enum { I2S_ROLE_MASTER, I2S_ROLE_SLAVE } i2s_role_t;
typedef struct { i2s_port_t id; i2s_role_t role; uint32_t dma_desc_num; uint32_t dma_frame_num; bool auto_clear; } i2s_chan_config_t;
#define I2S_CHANNEL_DEFAULT_CONFIG(port, role) i2s_chan_config_t{ port, role, 6, 240, false }
typedef struct { uint32_t sample_rate_hz; int clk_src; int mclk_multiple; } i2s_std_clk_config_t;
typedef struct { i2s_data_bit_width_t data_bit_width; int slot_bit_width; i2s_slot_mode_t slot_mode; int slot_mask; } i2s_std_slot_config_t;
typedef struct { gpio_num_t mclk, bclk, ws, dout, din; struct { uint32_t mclk_inv : 1, bclk_inv : 1, ws_inv : 1; } invert_flags; } i2s_std_gpio_config_t;
typedef struct { i2s_std_clk_config_t clk_cfg; i2s_std_slot_config_t slot_cfg; i2s_std_gpio_config_t gpio_cfg; } i2s_std_config_t;
#define I2S_STD_CLK_DEFAULT_CONFIG(rate) i2s_std_clk_config_t{ (uint32_t)(rate), 0, 256 }
#define I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(bits, mode) i2s_std_slot_config_t{ bits, 0, mode, 3 }
#define I2S_STD_MSB_SLOT_DEFAULT_CONFIG(bits, mode) i2s_std_slot_config_t{ bits, 0, mode, 3 }
struct WwI2sChan { i2s_chan_config_t cfg; int rate, bits, ch; bool ready, on, warned; };
typedef WwI2sChan *i2s_chan_handle_t;
static esp_err_t i2s_new_channel(const i2s_chan_config_t *cfg, i2s_chan_handle_t *tx, i2s_chan_handle_t *rx) {
  ww_rtos_start();
  if (rx) *rx = nullptr;
  if (!cfg || !tx) return ESP_FAIL;
  WwI2sChan *c = (WwI2sChan *)calloc(1, sizeof(WwI2sChan));
  c->cfg = *cfg; *tx = c;
  return ESP_OK;
}
static esp_err_t i2s_channel_init_std_mode(i2s_chan_handle_t c, const i2s_std_config_t *cfg) {
  if (!c || !cfg) return ESP_FAIL;
  c->rate = (int)cfg->clk_cfg.sample_rate_hz; c->bits = (int)cfg->slot_cfg.data_bit_width; c->ch = (int)cfg->slot_cfg.slot_mode; c->ready = true;
  fprintf(stderr, "@@ i2s pins %d %d %d\n", cfg->gpio_cfg.bclk, cfg->gpio_cfg.ws, cfg->gpio_cfg.dout);
  fprintf(stderr, "@@ i2s begin %d %d %d\n", c->rate, c->bits, c->ch);
  ww_dma_setup(c->rate, c->ch, (long)c->cfg.dma_desc_num * (long)c->cfg.dma_frame_num);
  return ESP_OK;
}
static esp_err_t i2s_channel_enable(i2s_chan_handle_t c) { if (!c || !c->ready) return ESP_FAIL; c->on = true; return ESP_OK; }
static esp_err_t i2s_channel_disable(i2s_chan_handle_t c) { if (!c) return ESP_FAIL; c->on = false; return ESP_OK; }
static esp_err_t i2s_del_channel(i2s_chan_handle_t c) { free(c); return ESP_OK; }
static esp_err_t i2s_channel_write(i2s_chan_handle_t c, const void *src, size_t size, size_t *written, uint32_t timeout_ms) {
  (void)timeout_ms;
  if (written) *written = 0;
  if (!c || !c->on || c->bits != 16) {
    if (c && !c->warned) { c->warned = true; fprintf(stderr, "note: i2s_channel_write before the channel is ready (init_std_mode, then enable; 16 bits here): nothing is sent\n"); }
    vTaskDelay(1);
    return ESP_FAIL;
  }
  ww_dma_write((const int16_t *)src, size / 2 / (size_t)c->ch);
  if (written) *written = size;
  return ESP_OK;
}
#endif
