/* WiFiUdp.h: pretend UDP for the pretend ESP32 (Wirewood's boards module). UDP is the postcard of
 * networking: one packet, no connection, no answer. OSC (Open Sound Control) travels this way.
 * Here the packets come from the bench ("UDP <ms> <hex bytes>" on stdin) at their times. */
#ifndef WW_WIFIUDP_H
#define WW_WIFIUDP_H
#include "Arduino.h"
#include "WiFi.h"
class WiFiUDP {
  int at = 0, pos = 0, cur = -1; bool open = false; uint16_t port_ = 0;
public:
  uint8_t begin(uint16_t port) { port_ = port; open = true; fprintf(stderr, "@@ udp listen %d\n", port); return 1; }
  void stop() { open = false; }
  int parsePacket() {                       /* is there a new packet? its size, or 0 */
    ww_tick(20);
    if (!open || at >= ww_nudp || ww_udp[at].ms > (long)(ww_us / 1000)) { cur = -1; return 0; }
    cur = at++; pos = 0;
    return ww_udp[cur].len;
  }
  int available() { return cur < 0 ? 0 : ww_udp[cur].len - pos; }
  int read() { return available() > 0 ? ww_udp[cur].data[pos++] : -1; }
  int read(unsigned char *buf, size_t len) {
    int n = available(); if (n > (int)len) n = (int)len;
    if (n > 0) { memcpy(buf, ww_udp[cur].data + pos, (size_t)n); pos += n; }
    return n;
  }
  int read(char *buf, size_t len) { return read((unsigned char *)buf, len); }
  void flush() { cur = -1; }
  IPAddress remoteIP() { return IPAddress{192, 168, 4, 2}; }
  uint16_t remotePort() { return 9000; }
  int beginPacket(IPAddress, uint16_t) { return 1; }
  int beginPacket(const char *, uint16_t) { return 1; }
  size_t write(const uint8_t *, size_t n) { return n; }
  size_t write(uint8_t) { return 1; }
  int endPacket() { return 1; }
};
#endif
