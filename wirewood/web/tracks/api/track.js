// api: programs that answer other programs. HTTP by hand, streaming, auth, limits and a small SDK.
import { pythonBench } from '../../core/benches/python.js';
import http from './lessons-http.js';
import stream from './lessons-stream.js';
import live from './lessons-live.js';
import puzzles from './puzzles.js';

export default {
  id: 'api', name: 'apis', tagline: 'programs that answer other programs', glyph: '⇄', color: '#8fc4d9', ink: '#0f1b20', order: 36, hp: 10,
  lang: 'python',
  benches: { python: pythonBench({ seconds: 15 }) },
  lessons: [...http, ...stream, ...live],
  puzzles,
  about: '<p>From the raw text of a request to a client library of your own. Everything runs on this computer.</p>',
  playground: { bench: 'python', lang: 'python', file: 'main.py', about: 'A server and a client in one program, on your own machine. Change the handler and see what arrives.', starter: `from http.server import BaseHTTPRequestHandler, HTTPServer
import threading, urllib.request

class Handler(BaseHTTPRequestHandler):
    log_message = lambda *a: None

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(("you asked for " + self.path).encode())

srv = HTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/anything"
print(urllib.request.urlopen(url, timeout=2).read().decode())
` },
  links: [
    ['HTTP semantics, RFC 9110', 'https://www.rfc-editor.org/rfc/rfc9110'],
    ['Python: http.server', 'https://docs.python.org/3/library/http.server.html'],
    ['server-sent events, HTML standard', 'https://html.spec.whatwg.org/multipage/server-sent-events.html'],
    ['WebSocket, RFC 6455', 'https://www.rfc-editor.org/rfc/rfc6455'],
    ['Protocol Buffers encoding', 'https://protobuf.dev/programming-guides/encoding/'],
    ['JSON Web Token, RFC 7519', 'https://www.rfc-editor.org/rfc/rfc7519'],
    ['PKCE, RFC 7636', 'https://www.rfc-editor.org/rfc/rfc7636'],
    ['problem details, RFC 9457', 'https://www.rfc-editor.org/rfc/rfc9457'],
  ],
  tests: [{ name: 'every lesson has a task with a check', run: async () => [...http, ...stream, ...live].every(l => l.steps.some(s => s.check)) || 'a lesson has nothing to do' }],
};
