// Reads every note out of the Notes app (JavaScript for Automation).
// Prints JSON: { notes: [{id, name, folder, created, modified, locked, html}], errors: [...] }.
function run() {
  const Notes = Application('Notes');
  const errors = [], folderOf = {}, skip = {};
  // which folder each note is in (a note in a sub-folder keeps the sub-folder's name)
  try {
    const accounts = Notes.accounts();
    for (let a = 0; a < accounts.length; a++) {
      let folders = [];
      try { folders = accounts[a].folders(); } catch (e) { errors.push('folders: ' + e); continue; }
      for (let k = 0; k < folders.length; k++) {
        try {
          const name = folders[k].name();
          const ids = folders[k].notes.id();
          for (let i = 0; i < ids.length; i++) { if (/^recently deleted$/i.test(name)) skip[ids[i]] = true; else folderOf[ids[i]] = name; }
        } catch (e) { errors.push('folder ' + k + ': ' + e); }
      }
    }
  } catch (e) { errors.push('accounts: ' + e); }
  const ns = Notes.notes;
  let ids = [];
  try { ids = ns.id(); } catch (e) { errors.push('ids: ' + e); }
  const get = (what, fallback) => { try { return ns[what](); } catch (e) { errors.push(what + ': ' + e); return fallback; } };
  const names = get('name', []), cr = get('creationDate', []), mo = get('modificationDate', []), locked = get('passwordProtected', []);
  let bodies = null;
  try { bodies = ns.body(); } catch (e) { errors.push('body (all at once): ' + e); }
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    if (skip[ids[i]]) continue;
    let html = '';
    if (!locked[i]) {
      if (bodies) html = bodies[i] || '';
      else { try { html = ns[i].body(); } catch (e) { errors.push('note ' + i + ': ' + e); } }
    }
    out.push({ id: ids[i], name: names[i] || '', folder: folderOf[ids[i]] || 'Notes', created: cr[i] ? cr[i].getTime() : 0, modified: mo[i] ? mo[i].getTime() : 0, locked: !!locked[i], html: html });
  }
  return JSON.stringify({ notes: out, errors: errors });
}
