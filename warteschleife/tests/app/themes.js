// the shared Bordwerkzeug theme: every one reads, it is written down, and an own scheme takes it off
const v=n=>document.body.style.getPropertyValue('--'+n), B=BordThemes, own=v('c');
await step('poor contrast (wants none)',async()=>{const bad=[];for(const n of B.names){B.choose(n);for(const g of ['a','b','c','head'])for(const t of ['ink','dimink'])if(B.contrast(v(t),v(g))<4.5)bad.push(n+' '+t+' on '+g);if(B.contrast(v('on-orange'),v('orange'))<4.5)bad.push(n+' accent');}return bad;});
await step('worn and kept',async()=>{await go('setup');B.choose('orca');await w(300);const t=(await ask('theme')).text;await pic('theme-setup');await go('library');await pic('theme-library');if(!B.parse(t)||v('c')===own)throw new Error('not worn');return B.name();});
await step('own look again',async()=>{await go('setup');$$('.swatches button')[0].click();await w(300);const t=(await ask('theme')).text;if(t||B.current)throw new Error('still worn');return v('c');});
