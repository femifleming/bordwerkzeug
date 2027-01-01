// Scenario — floating window: the empty part of the top bar asks the shell to move the window (one press) or to
// toggle full screen (double press); the tabs in the same bar never do.
(async () => {
try {
  await section('floating window top bar');
  const h = window.webkit.messageHandlers.tv, post = h.postMessage, seen = [];
  h.postMessage = function (m) { if (m.cmd === 'drag' || m.cmd === 'zoom') { seen.push(m.cmd); return; } return post.call(h, m); };
  ok(h.postMessage !== post, 'the message handler can be watched');
  const r = $('#header').getBoundingClientRect(), nav = $('nav').getBoundingClientRect();
  const x = (nav.right + $('.scope').getBoundingClientRect().left) / 2, y = r.top + 8;   // empty bar, inside what was the title strip
  const el = document.elementFromPoint(x, y);
  ok(el && el.closest('#header') && !el.closest('a,canvas'), 'an empty spot of the top bar is the bar itself', el && el.outerHTML.slice(0, 80));
  const down = (t, d) => t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, detail: d, clientX: x, clientY: y }));
  down(el, 1); down(el, 2);
  down($('nav a[data-go="course"]'), 1); down($('#main'), 1);
  eq(seen, ['drag', 'zoom'], 'bar: press moves, double press is full screen; tabs and page send nothing');
} catch (e) { await stopped(e); }
finally { await T.log(`window scenario: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
