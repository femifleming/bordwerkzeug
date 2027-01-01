// every tile on the covers page gets a picture: on the first visit, and again when the pictures are already loaded
await step('covers', async () => {
  const blank = () => { const t = [...document.querySelectorAll('.tile .tart')]; return { tiles: t.length, blank: t.filter((x) => !x.querySelector('canvas,img')).length }; };
  go('covers'); await w(6000); const first = blank(); go('songs'); await w(400); go('covers'); await w(2500); return { first, again: blank() };
});
