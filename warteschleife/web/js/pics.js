// every file with pictures; one that fails does not take the others with it
const FILES = ['./pics-deep.js', './pics-zoom.js', './pics-covers.js', './pics-bloom.js', './pics-seen.js', './pics-liquid.js', './pics-lyrics.js', './pics-sand.js', './pics-sung.js', './clip.js'];
export const loadPictures = async () => { for (const f of FILES) try { await import(f); } catch (e) { console.error(f, e); } };
