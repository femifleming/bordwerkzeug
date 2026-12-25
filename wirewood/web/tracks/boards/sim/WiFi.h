/* WiFi.h: a pretend ESP32 radio (Wirewood's boards module). On the real chip this joins your
 * Wi-Fi (WiFi.begin) or makes its own network (WiFi.softAP); here it just says it did. */
#ifndef WW_WIFI_H
#define WW_WIFI_H
#include "Arduino.h"
#define WL_CONNECTED 3
#define WL_DISCONNECTED 6
#define WIFI_STA 1
#define WIFI_AP 2
#define WIFI_AP_STA 3
struct IPAddress {
  int a, b, c, d;
  String toString() const { char t[32]; snprintf(t, sizeof t, "%d.%d.%d.%d", a, b, c, d); return String(t); }
  operator String() const { return toString(); }
};
class WwWiFi {
  bool station = false;
public:
  void mode(int) {}
  void begin(const char *ssid, const char *pass = nullptr) { (void)pass; station = true; ww_wifi_on = true; fprintf(stderr, "@@ wifi join %s\n", ssid); delay(800); }
  bool softAP(const char *ssid, const char *pass = nullptr) { (void)pass; ww_wifi_on = true; fprintf(stderr, "@@ wifi ap %s\n", ssid); delay(100); return true; }
  int status() { delay(10); return WL_CONNECTED; }
  IPAddress localIP() { return station ? IPAddress{192, 168, 1, 42} : IPAddress{192, 168, 4, 1}; }
  IPAddress softAPIP() { return IPAddress{192, 168, 4, 1}; }
  void setSleep(bool) {}
};
static WwWiFi WiFi;
#endif
