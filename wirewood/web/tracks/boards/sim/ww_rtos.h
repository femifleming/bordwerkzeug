/* ww_rtos.h: a pretend FreeRTOS for the pretend ESP32 (Wirewood's boards module), with the real names.
 *
 * The ESP32 has two cores, and every Arduino-ESP32 sketch already runs on FreeRTOS: setup() and loop()
 * are one task ("loopTask", priority 1, core 1), the Wi-Fi stack is another (priority 23, core 0).
 * Here each task is a thread of its own, but only one of them moves at a time, and time is the same
 * pretend clock as the rest of the board:
 *
 *   - a task runs until it waits (vTaskDelay, delay, a queue, an I2S write) or works (delayMicroseconds);
 *   - on each core the ready task with the highest priority runs; equal priorities take turns every
 *     tick (1 ms, as in Arduino-ESP32); a task that becomes ready interrupts a lower one at once;
 *   - I2S is a DMA buffer that empties at the sample rate: writing waits while it is full, and when
 *     it runs dry that is an underrun (a gap of silence), which is counted;
 *   - when Wi-Fi is on, a pretend radio task takes core 0 for 3 ms at every beacon (102.4 ms). The real
 *     one is busier and less regular; this is enough to show why sound lives on core 1.
 */
#ifndef WW_RTOS_H
#define WW_RTOS_H
#include "Arduino.h"
#include <pthread.h>
#include <unistd.h>

typedef void (*TaskFunction_t)(void *);
typedef int BaseType_t;
typedef unsigned int UBaseType_t;
typedef uint32_t TickType_t;
typedef int esp_err_t;
#define ESP_OK 0
#define ESP_FAIL (-1)
#define ESP_ERR_TIMEOUT 0x107
#define ESP_ERROR_CHECK(x) do { if ((x) != ESP_OK) { fprintf(stderr, "note: ESP_ERROR_CHECK failed: on a real ESP32 the chip restarts here\n"); ww_finish(); } } while (0)
#define pdTRUE 1
#define pdFALSE 0
#define pdPASS 1
#define pdFAIL 0
#define errQUEUE_FULL 0
#define errQUEUE_EMPTY 0
#define portMAX_DELAY ((TickType_t)0xffffffffUL)
#define portTICK_PERIOD_MS ((TickType_t)1)          /* Arduino-ESP32 runs 1000 ticks a second (plain ESP-IDF: 100) */
#define configTICK_RATE_HZ 1000
#define pdMS_TO_TICKS(ms) ((TickType_t)(ms))
#define tskNO_AFFINITY 0x7FFFFFFF
#define tskIDLE_PRIORITY 0
#define configMAX_PRIORITIES 25
#define ARDUINO_RUNNING_CORE 1
#define PRO_CPU_NUM 0
#define APP_CPU_NUM 1

enum { WW_READY, WW_BUSY, WW_BLOCKED, WW_DEAD };
struct WwTask {
  char name[20]; TaskFunction_t fn; void *arg; int prio, core;
  int st; uint64_t wake, busy; void *waitq; bool timedOut;
  pthread_t th; pthread_cond_t cv; bool go, internal; void (*step)(WwTask *);
  uint64_t ran, waited, stamp; int oncore;
};
typedef WwTask *TaskHandle_t;
static WwTask ww_tasks[24];
static int ww_ntasks = 0;
static WwTask *ww_cur = nullptr, *ww_last[2] = { nullptr, nullptr }, *ww_radio = nullptr;
static pthread_mutex_t ww_m = PTHREAD_MUTEX_INITIALIZER;
static bool ww_rtos = false;
static uint64_t ww_stamp = 0;
static volatile unsigned long ww_progress = 0;
static void ww_sched(WwTask *self);

static void ww_radio_step(WwTask *t) {             /* the Wi-Fi task: 3 ms of work at every beacon */
  if (t->waitq) { t->waitq = nullptr; t->st = WW_BUSY; t->busy = 3000; }
  else { t->waitq = t; t->st = WW_BLOCKED; t->wake = ww_us + 102400 - 3000; }
}
static WwTask *ww_task_new(const char *name, int prio, int core) {
  if (ww_ntasks >= 24) return nullptr;
  WwTask *t = &ww_tasks[ww_ntasks++];
  memset(t, 0, sizeof *t);
  strncpy(t->name, name ? name : "task", 19);
  t->prio = prio < 0 ? 0 : prio > 24 ? 24 : prio;
  t->core = core == 0 || core == 1 ? core : -1;
  t->st = WW_READY; t->oncore = t->core < 0 ? 1 : t->core; t->stamp = ++ww_stamp;
  pthread_cond_init(&t->cv, nullptr);
  return t;
}

/* who runs on each core now: highest priority first; among equals, the one already there, then whoever has waited longest */
static void ww_pick(WwTask *run[2]) {
  run[0] = run[1] = nullptr;
  WwTask *order[24]; int n = 0;
  for (int i = 0; i < ww_ntasks; i++) if (ww_tasks[i].st <= WW_BUSY) order[n++] = &ww_tasks[i];
  for (int i = 1; i < n; i++) {
    WwTask *t = order[i]; int j = i - 1;
    auto before = [](WwTask *a, WwTask *b) {
      if (a->prio != b->prio) return a->prio > b->prio;
      bool ca = a == ww_last[0] || a == ww_last[1], cb = b == ww_last[0] || b == ww_last[1];
      if (ca != cb) return ca;
      return a->stamp < b->stamp;
    };
    while (j >= 0 && before(t, order[j])) { order[j + 1] = order[j]; j--; }
    order[j + 1] = t;
  }
  for (int i = 0; i < n; i++) {
    WwTask *t = order[i];
    int c = t->core;
    if (c < 0) {                                    /* no home core: take a free one, the one it was on if possible */
      int want = t->oncore;
      bool pinnedWants[2] = { false, false };
      for (int k = i + 1; k < n; k++) if (order[k]->core >= 0) pinnedWants[order[k]->core] = true;
      if (!run[want] && !pinnedWants[want]) c = want;
      else if (!run[1 - want] && !pinnedWants[1 - want]) c = 1 - want;
      else if (!run[want]) c = want;
      else if (!run[1 - want]) c = 1 - want;
      else continue;
    } else if (run[c]) continue;
    run[c] = t; t->oncore = c;
  }
}

static void ww_sched(WwTask *self) {
  for (;;) {
    ww_progress++;
    if (ww_us >= ww_limit) ww_finish();
    if (ww_wifi_on && !ww_radio) {
      ww_radio = ww_task_new("wifi", 23, 0);
      if (ww_radio) { ww_radio->internal = true; ww_radio->step = ww_radio_step; ww_radio->st = WW_BLOCKED; ww_radio->waitq = ww_radio; ww_radio->wake = ww_us + 50000; }
    }
    WwTask *run[2];
    ww_pick(run);
    WwTask *next = nullptr;
    for (int c = 0; c < 2 && !next; c++) if (run[c] && run[c]->st == WW_READY) next = run[c];
    if (next) {
      ww_last[next->oncore] = next;
      if (next->internal) { next->step(next); continue; }
      ww_cur = next;
      if (next == self) return;
      next->go = true;
      pthread_cond_signal(&next->cv);
      while (!self->go) pthread_cond_wait(&self->cv, &ww_m);
      self->go = false;
      return;
    }
    /* nobody has code to run this instant: move the clock to the next thing that happens */
    uint64_t dt = ww_limit > ww_us ? ww_limit - ww_us : 0;
    bool contention = false;
    for (int c = 0; c < 2; c++) if (run[c]) { ww_last[c] = run[c]; if (run[c]->busy < dt) dt = run[c]->busy; }
    for (int i = 0; i < ww_ntasks; i++) {
      WwTask *t = &ww_tasks[i];
      if (t->st == WW_BLOCKED && t->wake != WW_NEVER) { uint64_t w = t->wake > ww_us ? t->wake - ww_us : 0; if (w < dt) dt = w; }
      if (t->st <= WW_BUSY && t != run[0] && t != run[1])
        for (int c = 0; c < 2; c++) if (run[c] && run[c]->prio == t->prio && (t->core < 0 || t->core == c)) contention = true;
    }
    if (contention) { uint64_t toTick = 1000 - ww_us % 1000; if (toTick < dt) dt = toTick; }
    ww_us += dt;
    for (int i = 0; i < ww_ntasks; i++) {
      WwTask *t = &ww_tasks[i];
      if (t == run[0] || t == run[1]) { t->busy -= dt; t->ran += dt; if (!t->busy) t->st = WW_READY; }
      else if (t->st <= WW_BUSY) t->waited += dt;
      else if (t->st == WW_BLOCKED && t->wake <= ww_us) { t->st = WW_READY; t->timedOut = true; }
    }
    if (contention && ww_us % 1000 == 0)            /* a tick: equal priorities swap places */
      for (int c = 0; c < 2; c++) if (run[c]) { run[c]->stamp = ++ww_stamp; if (ww_last[c] == run[c]) ww_last[c] = nullptr; }
  }
}

static void ww_rtos_busy(uint64_t us) {
  if (!us) return;
  WwTask *t = ww_cur;
  t->st = WW_BUSY; t->busy += us;
  ww_sched(t);
}
static void ww_rtos_block(uint64_t us) {
  WwTask *t = ww_cur;
  if (us == 0) { t->stamp = ++ww_stamp; if (ww_last[t->oncore] == t) ww_last[t->oncore] = nullptr; ww_sched(t); return; }   /* a yield */
  t->st = WW_BLOCKED; t->wake = us == WW_NEVER ? WW_NEVER : ww_us + us; t->waitq = nullptr; t->timedOut = false;
  ww_sched(t);
}
static void *ww_task_thread(void *p) {
  WwTask *t = (WwTask *)p;
  pthread_mutex_lock(&ww_m);
  while (!t->go) pthread_cond_wait(&t->cv, &ww_m);
  t->go = false;
  t->fn(t->arg);
  fprintf(stderr, "note: the task \"%s\" came to the end of its function. A FreeRTOS task must never return: loop forever, or end with vTaskDelete(NULL). A real ESP32 stops with an error here.\n", t->name);
  t->st = WW_DEAD;
  ww_sched(t);
  return nullptr;
}
static void *ww_watchdog(void *) {                  /* a task that never waits would hang the pretend board: say so instead */
  unsigned long seen = ww_progress; int stale = 0;
  for (;;) {
    usleep(250000);
    if (ww_progress == seen) stale++; else { stale = 0; seen = ww_progress; }
    if (stale >= 8) {
      fprintf(stderr, "@@ stuck %s\nnote: the task \"%s\" runs on and on without ever waiting (no vTaskDelay, no queue, no I2S write), so nothing else on its core gets a turn. On a real ESP32 the task watchdog restarts the chip.\n",
        ww_cur ? ww_cur->name : "?", ww_cur ? ww_cur->name : "?");
      ww_finish();
    }
  }
  return nullptr;
}
static void ww_rtos_report() {
  for (int i = 0; i < ww_ntasks; i++) {
    WwTask *t = &ww_tasks[i];
    fprintf(stderr, "@@ task %s %d %d %.3f %.3f %d\n", t->name, t->prio, t->core, t->ran / 1000.0, t->waited / 1000.0, t->st);
  }
}
static void ww_rtos_start() {
  if (ww_rtos) return;
  ww_rtos = true;
  pthread_mutex_lock(&ww_m);
  WwTask *t = ww_task_new("loopTask", 1, 1);        /* setup() and loop(): priority 1, core 1 */
  t->th = pthread_self();
  ww_cur = t; ww_last[1] = t;
  ww_busy_hook = ww_rtos_busy; ww_block_hook = ww_rtos_block;
  if (ww_nreport < 4) ww_report_hook[ww_nreport++] = ww_rtos_report;
  pthread_t w; pthread_create(&w, nullptr, ww_watchdog, nullptr); pthread_detach(w);
}

/* ------------------------------------------------------------------ tasks */
static BaseType_t xTaskCreatePinnedToCore(TaskFunction_t fn, const char *name, uint32_t stackBytes, void *arg, UBaseType_t prio, TaskHandle_t *handle, BaseType_t core) {
  (void)stackBytes;
  ww_rtos_start();
  WwTask *t = ww_task_new(name, (int)prio, (int)core);
  if (!t) return pdFAIL;
  t->fn = fn; t->arg = arg;
  pthread_attr_t a; pthread_attr_init(&a); pthread_attr_setstacksize(&a, 1 << 20);
  pthread_create(&t->th, &a, ww_task_thread, t);
  pthread_detach(t->th);
  if (handle) *handle = t;
  ww_sched(ww_cur);                                 /* a new task of higher priority starts at once */
  return pdPASS;
}
static inline BaseType_t xTaskCreate(TaskFunction_t fn, const char *name, uint32_t stackBytes, void *arg, UBaseType_t prio, TaskHandle_t *handle) {
  return xTaskCreatePinnedToCore(fn, name, stackBytes, arg, prio, handle, tskNO_AFFINITY);
}
static inline void vTaskDelay(TickType_t ticks) { ww_rtos_start(); ww_rtos_block(ticks == portMAX_DELAY ? WW_NEVER : (uint64_t)ticks * 1000); }
static inline void vTaskDelayUntil(TickType_t *last, TickType_t every) {
  ww_rtos_start();
  *last += every;
  uint64_t at = (uint64_t)*last * 1000;
  if (at > ww_us) ww_rtos_block(at - ww_us);
}
static inline BaseType_t xTaskDelayUntil(TickType_t *last, TickType_t every) { vTaskDelayUntil(last, every); return pdTRUE; }
static inline void taskYIELD() { ww_rtos_start(); ww_rtos_block(0); }
static inline TickType_t xTaskGetTickCount() { return (TickType_t)(ww_us / 1000); }
static inline BaseType_t xPortGetCoreID() { return ww_rtos && ww_cur ? ww_cur->oncore : 1; }
static inline UBaseType_t uxTaskPriorityGet(TaskHandle_t t) { ww_rtos_start(); return (UBaseType_t)(t ? t : ww_cur)->prio; }
static inline void vTaskPrioritySet(TaskHandle_t t, UBaseType_t p) { ww_rtos_start(); (t ? t : ww_cur)->prio = (int)p; ww_sched(ww_cur); }
static inline const char *pcTaskGetName(TaskHandle_t t) { ww_rtos_start(); return (t ? t : ww_cur)->name; }
static inline TaskHandle_t xTaskGetCurrentTaskHandle() { ww_rtos_start(); return ww_cur; }
static inline void vTaskDelete(TaskHandle_t t) {
  ww_rtos_start();
  if (!t) t = ww_cur;
  t->st = WW_DEAD;
  if (t == ww_cur) ww_sched(t);                     /* never comes back */
}

/* ------------------------------------------------------------------ queues: the safe way to pass things between tasks */
struct WwQueue { uint8_t *data; int len, size, count, head; };
typedef WwQueue *QueueHandle_t;
typedef WwQueue *SemaphoreHandle_t;
static QueueHandle_t xQueueCreate(UBaseType_t length, UBaseType_t itemSize) {
  ww_rtos_start();
  WwQueue *q = (WwQueue *)calloc(1, sizeof(WwQueue));
  q->len = (int)length; q->size = (int)itemSize; q->data = (uint8_t *)calloc(length ? length : 1, itemSize ? itemSize : 1);
  return q;
}
static void ww_queue_wake(WwQueue *q) {
  for (int i = 0; i < ww_ntasks; i++) if (ww_tasks[i].st == WW_BLOCKED && ww_tasks[i].waitq == q) { ww_tasks[i].st = WW_READY; ww_tasks[i].waitq = nullptr; ww_tasks[i].timedOut = false; }
}
static bool ww_queue_wait(WwQueue *q, TickType_t ticks) {     /* wait for the queue to change; false when the time ran out */
  if (ticks == 0) return false;
  WwTask *t = ww_cur;
  t->st = WW_BLOCKED; t->waitq = q; t->timedOut = false;
  t->wake = ticks == portMAX_DELAY ? WW_NEVER : ww_us + (uint64_t)ticks * 1000;
  ww_sched(t);
  return !t->timedOut;
}
static BaseType_t xQueueSend(QueueHandle_t q, const void *item, TickType_t ticks) {
  if (!q) return pdFAIL;
  while (q->count >= q->len) if (!ww_queue_wait(q, ticks)) return errQUEUE_FULL;
  memcpy(q->data + (size_t)((q->head + q->count) % q->len) * q->size, item, (size_t)q->size);
  q->count++;
  ww_queue_wake(q);
  ww_sched(ww_cur);                                 /* whoever was waiting for this may be more urgent than the sender */
  return pdPASS;
}
#define xQueueSendToBack xQueueSend
static BaseType_t xQueueOverwrite(QueueHandle_t q, const void *item) {     /* for a queue of length 1: the newest value replaces the old one */
  if (!q) return pdFAIL;
  if (q->count >= q->len) { q->head = (q->head + 1) % q->len; q->count--; }
  return xQueueSend(q, item, 0);
}
static BaseType_t xQueueReceive(QueueHandle_t q, void *into, TickType_t ticks) {
  if (!q) return pdFAIL;
  while (q->count == 0) if (!ww_queue_wait(q, ticks)) return errQUEUE_EMPTY;
  memcpy(into, q->data + (size_t)q->head * q->size, (size_t)q->size);
  q->head = (q->head + 1) % q->len; q->count--;
  ww_queue_wake(q);
  return pdPASS;
}
static BaseType_t xQueuePeek(QueueHandle_t q, void *into, TickType_t ticks) {
  if (!q) return pdFAIL;
  while (q->count == 0) if (!ww_queue_wait(q, ticks)) return errQUEUE_EMPTY;
  memcpy(into, q->data + (size_t)q->head * q->size, (size_t)q->size);
  return pdPASS;
}
static inline UBaseType_t uxQueueMessagesWaiting(QueueHandle_t q) { return q ? (UBaseType_t)q->count : 0; }
static inline UBaseType_t uxQueueSpacesAvailable(QueueHandle_t q) { return q ? (UBaseType_t)(q->len - q->count) : 0; }
static inline BaseType_t xQueueReset(QueueHandle_t q) { if (q) { q->count = 0; q->head = 0; ww_queue_wake(q); } return pdPASS; }
/* a mutex: a queue with room for one empty thing */
static SemaphoreHandle_t xSemaphoreCreateMutex() { WwQueue *q = xQueueCreate(1, 1); q->count = 1; return q; }
static SemaphoreHandle_t xSemaphoreCreateBinary() { return xQueueCreate(1, 1); }
static inline BaseType_t xSemaphoreTake(SemaphoreHandle_t s, TickType_t ticks) { uint8_t x; return xQueueReceive(s, &x, ticks); }
static inline BaseType_t xSemaphoreGive(SemaphoreHandle_t s) { uint8_t x = 1; if (s && s->count) return pdFAIL; return xQueueSend(s, &x, 0); }

/* ------------------------------------------------------------------ I2S through a DMA buffer */
struct WwDma { bool started, dry; int rate, ch; long cap; double level, owed, gapUs, levelSum; uint64_t at; long underruns, writes; };
static WwDma ww_dma = { false, false, 44100, 2, 1440, 0, 0, 0, 0, 0, 0, 0 };
static void ww_dma_report() {
  if (!ww_dma.writes) return;
  fprintf(stderr, "@@ dma %ld %d %ld %.3f %.3f\n", ww_dma.cap, ww_dma.rate, ww_dma.underruns, ww_dma.gapUs / 1000.0, ww_dma.cap * 1000.0 / ww_dma.rate);
  if (ww_dma.underruns) fprintf(stderr, "note: the I2S buffer (%ld frames, %.1f ms) ran dry %ld time%s: %.0f ms of silence in all. Whatever fills it was kept waiting longer than the buffer lasts.\n",
    ww_dma.cap, ww_dma.cap * 1000.0 / ww_dma.rate, ww_dma.underruns, ww_dma.underruns == 1 ? "" : "s", ww_dma.gapUs / 1000.0);
}
static void ww_dma_setup(int rate, int ch, long capFrames) {
  ww_dma.rate = rate; ww_dma.ch = ch; ww_dma.cap = capFrames < 8 ? 8 : capFrames;
  ww_i2s_rate = rate; ww_i2s_ch = ch;
  static bool hooked = false;
  if (!hooked && ww_nreport < 4) { hooked = true; ww_report_hook[ww_nreport++] = ww_dma_report; }
}
static void ww_dma_drain() {                        /* the DAC has been taking samples out since we last looked */
  if (!ww_dma.started) return;
  double played = (ww_us - ww_dma.at) * (double)ww_dma.rate / 1e6;
  ww_dma.at = ww_us;
  if (played <= ww_dma.level) { ww_dma.level -= played; return; }
  double gap = played - ww_dma.level + ww_dma.owed;   /* nothing left: silence goes out instead */
  ww_dma.level = 0;
  long frames = (long)gap; ww_dma.owed = gap - frames;
  if (frames > 0) {
    if (!ww_dma.dry) { ww_dma.dry = true; ww_dma.underruns++; }
    ww_dma.gapUs += frames * 1e6 / ww_dma.rate;
    static const int16_t zeros[512] = {0};
    long left = frames * ww_dma.ch;
    while (left > 0) { long n = left > 512 ? 512 : left; ww_i2s_add(zeros, (size_t)n); left -= n; }
  }
}
static void ww_dma_write(const int16_t *s, size_t frames) {
  ww_rtos_start();
  while (frames) {
    size_t n = frames > (size_t)ww_dma.cap ? (size_t)ww_dma.cap : frames;
    ww_dma_drain();
    while (ww_dma.level + n > ww_dma.cap + 0.001) {
      uint64_t wait = (uint64_t)((ww_dma.level + n - ww_dma.cap) * 1e6 / ww_dma.rate) + 1;
      ww_rtos_block(wait);
      ww_dma_drain();
    }
    if (!ww_dma.started) { ww_dma.started = true; ww_dma.at = ww_us; }
    ww_i2s_add(s, n * ww_dma.ch);
    ww_dma.level += n; ww_dma.dry = false; ww_dma.writes++;
    s += n * ww_dma.ch; frames -= n;
  }
}
#endif
