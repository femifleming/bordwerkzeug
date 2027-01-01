out.songs=S.songs.length; out.broken=S.broken?.length; out.tabs=$$('#header .tab').map(t=>t.textContent).join(' ');
await step('library',async()=>{await go('library');await pic('b-lib');});
await step('play',async()=>{A.playList(S.songs.filter(x=>x.ms>120000).slice(50,60).map(x=>x.id),'t');await w(2500);const f=snd.listen();return {place:snd.place(),ctx:snd.ctx.state,l:f.l,r:f.r,max:Math.max(...f.bands),playing:S.playing,clock:$('#d-t0').textContent,song:A.song()?.t};});
await step('seek',async()=>{await ask('seek',{t:60});await w(600);return snd.place();});
await step('next',async()=>{const a=A.song().id;const d=snd.cur().el.duration;await ask('seek',{t:d-1});await w(2500);return {changed:a!==A.song().id,place:snd.place()};});
await step('pause',async()=>{A.toggle();await w(300);const a=snd.place();await w(300);const b=snd.place();A.toggle();await w(300);return {held:a===b,on:snd.place()>b};});
for(const p of ['playing','visuals','radio','setup','map']) await step(p,async()=>{await go(p);await pic('b-'+p);});
await step('sort',async()=>{await go('library');await w(300);click('.bhead span','bpm');await w(200);return $$('.bhead span').map(x=>x.textContent).join('|');});
