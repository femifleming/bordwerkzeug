// Small makers for the steps of the services modules (api, base).
import { S, ask } from '../maths/lib.js';
import { fill } from '../../core/fill.js';
export { S };
/** a step the learner codes: say, task, source with ⟪answer¦stub⟫, probes, hints, py options */
export const code = (say, task, src, probes, hints, py, extra) => ({ say, task, ...fill(src), ...ask(probes, py), hints, ...extra });
export const quiz = (say, q, options, answer, why, wrong, extra) => ({ say, quiz: { q, options, answer, why, wrong }, ...extra });
export const lesson = (id, title, minutes, blurb, steps, extra) => ({ id, title, minutes, blurb, bench: 'python', lang: 'python', steps, ...extra });
/** a helper file for steps that talk over this computer's own network */
export const LOOP = S`import http.client, socket, threading
from http.server import ThreadingHTTPServer

# the server looks up this computer's name when it starts,
# which can hang for many seconds on some networks
socket.getfqdn = lambda name="": name

def serve(handler):
    """start a server on a free port, return the port"""
    handler.log_message = lambda *a: None
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever,
                     args=(0.02,), daemon=True).start()
    return srv.server_address[1]

def call(port, method, path, body=None, headers={}):
    """one request: (status, headers, body bytes)"""
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    c.request(method, path, body, headers)
    r = c.getresponse()
    out = r.status, {k.lower(): v for k, v in r.getheaders()}, r.read()
    c.close()
    return out
`;
export const net = { files: { 'loop.py': LOOP } };
