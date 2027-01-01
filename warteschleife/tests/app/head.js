// put in front of every app test: waits for the app, collects errors. A hidden window gets no frames, so frames come from a timer.
// a covered window's own timers run once a second, those of a worker do not
const wk=new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])']))),wm=new Map(); let wi=0; wk.onmessage=e=>{const f=wm.get(e.data);wm.delete(e.data);f?.();}; const later=(f,n=0)=>{wm.set(++wi,f);wk.postMessage([wi,n]);return wi;};
const w=n=>new Promise(r=>later(r,n)); const errs=[]; addEventListener('error',e=>errs.push(e.message+' '+(e.filename||'').split('/').pop()+':'+e.lineno)); addEventListener('unhandledrejection',e=>errs.push('rej '+(e.reason?.stack||e.reason)));
const ce=console.error; console.error=(...a)=>{errs.push('log '+a.map(x=>x?.stack?x.message+' '+x.stack:x).join(' ').slice(0,300));ce(...a);};
window.requestAnimationFrame=f=>later(()=>f(performance.now()),16); window.cancelAnimationFrame=i=>wm.delete(i); Object.defineProperty(document,'hidden',{get:()=>false});
// while the app opens nothing but the opening screen may show
const opens=new Set(); for(let i=0;i<300&&!window.loaded;i++){const o=document.querySelector('#opening');if(o&&!o.classList.contains('done')){const bg=getComputedStyle(o).backgroundColor,shows=[...document.body.children].filter(x=>x!==o&&x.tagName!=='SCRIPT'&&getComputedStyle(x).visibility!=='hidden');if(!/^rgb\(/.test(bg)||shows.length)opens.add('opening shows '+bg+' '+shows.map(x=>x.id));}await w(50);} errs.push(...opens);
const A=await import('/js/app.js'), snd=await import('/js/sound.js'); const {ask,S,go}=A, D=A.D(), out={};
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], click=(sel,text)=>{const n=$$(sel).find(b=>b.textContent.trim().startsWith(text)); if(!n) throw new Error('no '+sel+' '+text); n.click(); return n;};
const pic=async n=>{await w(700); document.getAnimations().forEach(a=>{try{a.finish()}catch{}}); await w(60); await ask('picture',{name:n});};
const step=async(n,f)=>{try{const r=await f(); if(r!==undefined) out[n]=r;}catch(e){errs.push(n+': '+(e.message||e)+' '+(e.stack||'').split('\n')[0]);}};
