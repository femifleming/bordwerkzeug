// A stand-in for LM Studio during the self-test: answers the two calls the app makes, in the same wire format.
import http from 'node:http';
const port = +process.argv[2] || 18765;
http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'mock-model' }, { id: 'mock-model-2' }] })); return; }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const j = JSON.parse(body || '{}');
      const user = (j.messages || []).filter((m) => m.role === 'user').pop()?.content || '';
      const system = (j.messages || [])[0]?.content || '';
      const answer = /^Somebody looks something up/.test(system) ? 'hydrophone, pier' : /^You answer questions about/.test(system) ? 'It is under the pier [1]. It hums at night [1].' : /^You put together a first draft/.test(system) ? 'I record harbours. My work was shown in Atlantis.' : /^Shorten/.test(user) ? 'Shorter text from the mock.' : 'MOCK ANSWER for: ' + user.slice(0, 40);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      const parts = [answer.slice(0, 5), answer.slice(5, 12), answer.slice(12)];
      let i = 0;
      const send = () => {
        if (i < parts.length) { res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: parts[i++] } }] }) + '\n\n'); setTimeout(send, 40); }
        else { res.write('data: [DONE]\n\n'); res.end(); }
      };
      send();
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1');
