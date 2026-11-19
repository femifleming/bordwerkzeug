/* WebServer.h: a pretend ESP32 web server (Wirewood's boards module).
 * server.on("/path", handler) remembers a function for an address; server.handleClient() answers
 * the next request waiting (here they come from the bench: your page's fetch() calls). */
#ifndef WW_WEBSERVER_H
#define WW_WEBSERVER_H
#include "Arduino.h"
enum HTTPMethod { HTTP_ANY, HTTP_GET, HTTP_POST };
typedef void (*WwHandler)();
class WebServer {
  struct Route { char path[96]; WwHandler fn; };
  Route routes[24]; int nroutes = 0;
  WwHandler missing = nullptr;
  char keys[16][64], vals[16][192]; int nargs = 0;
  char path[192] = "/";
  bool started = false;
  static void decode(const char *s, size_t len, char *o, size_t max) {
    size_t k = 0;
    for (size_t i = 0; i < len && k + 1 < max; i++) {
      if (s[i] == '+') o[k++] = ' ';
      else if (s[i] == '%' && i + 2 < len) { char h[3] = {s[i + 1], s[i + 2], 0}; o[k++] = (char)strtol(h, nullptr, 16); i += 2; }
      else o[k++] = s[i];
    }
    o[k] = 0;
  }
public:
  WebServer(int port = 80) { (void)port; }
  void on(const char *p, WwHandler fn) { if (nroutes < 24) { strncpy(routes[nroutes].path, p, 95); routes[nroutes].path[95] = 0; routes[nroutes++].fn = fn; } }
  void on(const char *p, HTTPMethod, WwHandler fn) { on(p, fn); }
  void onNotFound(WwHandler fn) { missing = fn; }
  void begin() { started = true; }
  String uri() { return String(path); }
  bool hasArg(const char *n) { for (int i = 0; i < nargs; i++) if (!strcmp(keys[i], n)) return true; return false; }
  String arg(const char *n) { for (int i = 0; i < nargs; i++) if (!strcmp(keys[i], n)) return String(vals[i]); return String(); }
  String arg(int i) { return i >= 0 && i < nargs ? String(vals[i]) : String(); }
  int args() { return nargs; }
  void send(int code, const char *type = "text/plain", const String &body = String()) {
    fprintf(stderr, "@@ http %d %s %s %u\n", code, path, type, body.length());
    fwrite(body.c_str(), 1, body.length(), stderr);
    fprintf(stderr, "\n@@ /http\n");
    delay(2);
  }
  void send(int code, const char *type, const char *body) { send(code, type, String(body)); }
  void handleClient() {
    delay(0);
    if (!started || ww_atreq >= ww_nreq) return;
    const char *req = ww_requests[ww_atreq++];
    const char *q = strchr(req, '?');
    size_t plen = q ? (size_t)(q - req) : strlen(req);
    if (plen > 191) plen = 191;
    memcpy(path, req, plen); path[plen] = 0;
    nargs = 0;
    if (q) {
      const char *at = q + 1;
      while (*at && nargs < 16) {
        const char *amp = strchr(at, '&'); size_t len = amp ? (size_t)(amp - at) : strlen(at);
        const char *eq = (const char *)memchr(at, '=', len);
        size_t klen = eq ? (size_t)(eq - at) : len;
        if (len) { decode(at, klen, keys[nargs], 64); decode(eq ? eq + 1 : at + len, eq ? len - klen - 1 : 0, vals[nargs], 192); nargs++; }
        if (!amp) break;
        at = amp + 1;
      }
    }
    for (int i = 0; i < nroutes; i++) if (!strcmp(routes[i].path, path)) { routes[i].fn(); return; }
    if (missing) missing(); else send(404, "text/plain", "not found");
  }
};
#endif
