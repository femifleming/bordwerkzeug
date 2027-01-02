// What the picture files need of app.js, for tests/visuals.html?words only: the real app.js wants the whole window of the app.
export const S = { byId: new Map(), q: { ids: [], i: 0 }, page: 'visuals', favs: new Set() };
const state = { set: { palette: 'orange', lyrics: { under: 'flow' } } };
export const D = () => state;
export const save = () => {};
export const ask = async () => { throw new Error('no app here'); };
export const song = () => S.byId.get(S.q.ids[S.q.i]);
