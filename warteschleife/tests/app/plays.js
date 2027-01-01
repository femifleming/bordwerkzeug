// the things that must not break: songs play, seek, change and go on without errors; a film plays with sound and subtitles
const film='FILM', t0=()=>snd.time?.()??snd.now?.()??null;
await step('sound exports',async()=>Object.keys(snd).join(' '));
await step('song',async()=>{A.playList(S.songs.filter(x=>x.ms>120000).slice(300,306).map(x=>x.id),'t');await w(1500);const a=$('#d-bar')?.parentElement?.innerText.replace(/\s+/g,' ');await w(2000);const b=$('#d-bar')?.parentElement?.innerText.replace(/\s+/g,' ');return [A.song()?.t,a,b];});
await step('next',async()=>{const a=A.song()?.t;(A.next||A.skip)?.(1);await w(2500);return [a,A.song()?.t,$('#d-bar')?.parentElement?.innerText.replace(/\s+/g,' ')];});
await step('meters',async()=>{const c=$('#vu-l'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n;});
await step('film',async()=>{await A.go('films');await w(500);const F=await import('/js/pg-films.js');await F.open(film);await w(3000);const a=F.T();await w(2000);const b=F.T();await F.seek(12);await w(2500);return {a,b,sought:F.T(),paused:F.video.paused,state:F.video.readyState,err:F.video.error?.message,size:[F.video.videoWidth,F.video.videoHeight],subs:F.film.subs?.length,line:$('.fl-lines')?.innerText};});
await step('film pic',()=>pic('film'));
await step('song after film',async()=>{await A.go('library');await w(300);$$('.brow,.board .row')[3]?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await w(2500);return [S.page,A.song()?.t,$('#d-bar')?.parentElement?.innerText.replace(/\s+/g,' ')];});
for(const p of ['setup','map','mix']) await step(p,async()=>{await A.go(p);await w(900);await pic(p);return S.page;});
