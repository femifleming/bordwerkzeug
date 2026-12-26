// Serves the invented open-call pages in tests/calls to the in-app test, the way a website would.
//   node tests/call-server.mjs [port]
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'calls');
const port = +(process.argv[2] || 18766);
const Y = new Date().getFullYear() + 1;      // the planner looks two years ahead
let moved = false;      // /moving: the deadline changes once /move was asked for (the app may read a short page twice, the second time with its scripts)
const page = (deadline) => `<!doctype html><html><head><title>Quiet Pier Residency | Quiet Pier</title><meta property="og:site_name" content="Quiet Pier"></head><body>
<nav><a>Home</a><a>Apply</a></nav><h1>Quiet Pier Residency</h1>
<p>Quiet Pier invites artists working with sound to live and work beside the harbour in Port Example for four weeks.</p>
<p>Application deadline: ${deadline} at 5:00 PM ET.</p><p>The residency runs from June 1 to June 28, ${Y}.</p>
<p>Applicants will be notified by April 10, ${Y}.</p><p>Residents receive a stipend of $1,800. There is no application fee.</p>
<h2>To apply, send</h2><ul><li>Artist statement (max 250 words)</li><li>Project proposal, up to 600 words</li><li>CV</li></ul>
<p>Questions: hello@quietpier.example</p><footer>© 2030 Quiet Pier</footer></body></html>`;
http.createServer((q, r) => {
  const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1);
  const html = (s, code = 200) => { r.writeHead(code, { 'content-type': 'text/html; charset=utf-8' }); r.end(s); };
  if (name === 'pier') return html(page(`March 3, ${Y}`));
  if (name === 'moving') { return html(page(moved ? `March 17, ${Y}` : `March 3, ${Y}`)); }
  if (name === 'move') { moved = true; return html('<h1>Moved</h1>'); }
  if (name === 'shows') return html(`<!doctype html><html><body><h1>Shows</h1><section>
<p class="p"><time datetime="${Y}-05-01">${Y}</time> Ada Example live @ Pier Hall ~ Port Example, NY <i>first show</i></p>
<p class="ws"><time datetime="${Y - 6}-03-02">${Y - 6}</time> Knots <a href="knots.html">workshop</a> @ Lamp Room ~ Port Example, RI</p>
<p class="p"><time datetime="2019">2019</time> Old night @ Pier Hall</p></section><script>document.title='ran'</script></body></html>`);
  if (name === 'gone') return html('<h1>Not found</h1>', 404);
  const f = path.join(dir, path.basename(name));
  if (name && fs.existsSync(f)) return html(fs.readFileSync(f, 'utf8'));
  return html('<h1>Not found</h1>', 404);
}).listen(port, '127.0.0.1');
