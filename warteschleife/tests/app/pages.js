// opens every page while a song plays; counts what is on it and what goes wrong
A.playList(S.songs.filter(x=>x.ms>120000).slice(200,210).map(x=>x.id),'t'); await w(1500);
const P=await import('/js/pages.js');
for(const id of Object.keys(P.SUBS)) await step(id,async()=>{const n=errs.length;A.go(id);await w(900);const g=document.getElementById('pg-'+id);return {at:S.page,shown:g?getComputedStyle(g).display!=='none'&&g.clientWidth>0:0,text:(g?.innerText||'').replace(/\s+/g,' ').slice(0,70),el:g?g.querySelectorAll('*').length:0,canvas:g?g.querySelectorAll('canvas').length:0,wide:g?g.scrollWidth>g.clientWidth+2:0,new:errs.slice(n).map(e=>String(e).slice(0,160))};});
