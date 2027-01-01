// saves and takes back tags on copies of real songs; everything else in the files has to stay the same
const dir='DIR', files=[...Array(12).keys()].map(i=>`${dir}/${i}.mp3`), flat=r=>JSON.stringify(r.fields??r.set??r.tags??r);
await step('tags',async()=>{const a=await ask('tags.read',{paths:files});out.keys=Object.keys(a[0]);
 const s=await ask('tags.save',{name:'t',files:files.map(p=>({path:p,set:{genre:['wartetest'],bpm:['123']}}))});
 const b=await ask('tags.read',{paths:files});await ask('host.none',{}).catch(()=>{});
 out.changed=b.map((r,i)=>{const x=r.fields??r.tags??{},y=a[i].fields??a[i].tags??{};return Object.keys({...x,...y}).filter(k=>JSON.stringify(x[k])!==JSON.stringify(y[k])).join('+');});
 out.bad=s.done.filter(d=>d.error);out.undo=s.undo;window.U=s.undo;});
await step('back',async()=>{if('MODE'==='save')return 'left as saved';const u=await ask('tags.undos');await ask('tags.undo',{id:u[0].id});return (await ask('tags.read',{paths:files})).map(r=>JSON.stringify((r.fields??r.tags??{}).genre));});
