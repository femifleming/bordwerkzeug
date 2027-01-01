// Scenario — the suite's shared colour themes: the page is untouched until one is chosen, a choice reaches the shared
// file and the whole page, a bad file changes nothing, and going back leaves no trace.
(async () => {
try {
  await section('colour themes');
  const root = document.documentElement, h = window.webkit.messageHandlers.tv, post = h.postMessage, saved = [];
  h.postMessage = function (m) { if (m.cmd === 'theme') saved.push(m.data); return post.call(h, m); };
  const views = async name => { for (const v of ['home', 'course', 'settings']) { go(v); await wait(250); await shot(`${name}-${v}`); } };
  ok(!BordThemes.current && !root.style.length, 'no theme: no variable is overridden', root.style.cssText);
  await views('default');
  eq($('#colours').options.length, BordThemes.names.length + 1, 'every bundled theme and the own look are offered');
  for (const n of ['nightowl', 'marble']) {
    $('#colours').value = n; $('#colours').onchange({ target: $('#colours') });
    eq(BordThemes.name(), n, `${n} is on`); eq(BordThemes.parse(saved[saved.length - 1]), BordThemes.bundled(n), `${n} went to the shared file`);
    eq(root.dataset.theme, n === 'marble' ? 'light' : 'dark', `${n}: the right ground for the data colours`);
    await views(n);
  }
  await BordThemes.read(new File(['<svg><script>1</script></svg>'], 'x.svg')); eq(BordThemes.name(), 'marble', 'a bad file changes nothing');
  const own = BordThemes.svg({ ...BordThemes.bundled('orca'), b_inv: '#00ff00' }), dt = new DataTransfer(); dt.items.add(new File([own], 'mine.svg'));
  dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true })); await until(() => BordThemes.name() === 'your own', 'the dropped theme');
  eq($('#colours').value, 'your own', 'a dropped theme shows in the row');
  BordThemes.got(''); ok(!root.style.length, 'the shared file is gone: the own look is back', root.style.cssText); eq($('#colours').value, '', 'and the row says so');
  const n = saved.length; BordThemes.got(BordThemes.svg(BordThemes.bundled('nord'))); eq(BordThemes.name(), 'nord', 'a change in another app arrives'); eq(saved.length, n, 'and is not written back');
  $('#colours').value = ''; $('#colours').onchange({ target: $('#colours') }); eq(saved[saved.length - 1], '', 'the own look empties the shared file');
} catch (e) { await stopped(e); }
finally { await T.log(`themes scenario: ${T.passes} passed, ${T.fails} failed`); await wait(300); T.call('done', { code: T.fails ? 1 : 0 }); }
})();
