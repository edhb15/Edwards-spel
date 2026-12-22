// Looks at the car from 45 directions (and closer at the lamps) and notes which faces can be seen, and from which side.
const {chromium}=require('playwright');const S=process.argv[2];
(async()=>{const srv=require('http').createServer((q,a)=>{const f=S+'/w'+q.url;a.setHeader('content-type',f.endsWith('.js')?'text/javascript':f.endsWith('html')?'text/html':'application/octet-stream');require('fs').readFile(f,(e,b)=>{if(e)a.statusCode=404;a.end(b)})}).listen(0);
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage();p.on('pageerror',e=>console.log(String(e)));
await p.goto(`http://localhost:${srv.address().port}/vis.html`);await p.waitForFunction('window.ready',null,{timeout:40000});
const D=[];for(const [el,n] of [[-12,8],[8,16],[30,12],[55,8],[89,1]])for(let i=0;i<n;i++){const a=(i+.3)/n*6.2832,e=el/57.3;D.push([Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e)]);}
console.log(await p.evaluate(D=>run(0,[[0,.9,-.1,2.8]],D),D));
const F=D.filter(d=>d[2]>.3&&d[1]<.6),R=D.filter(d=>d[2]<-.3&&d[1]<.6);
console.log(await p.evaluate(D=>run(0,[[-.75,.95,2.1,.4],[.75,.95,2.1,.4],[0,.7,2.3,.6]],D),F));
console.log(await p.evaluate(D=>run(0,[[-.65,1.05,-2.45,.4],[.65,1.05,-2.45,.4]],D),R));
console.log(await p.evaluate(D=>run(2,[[.85,.39,1.56,.42]],D),D.filter(d=>d[0]>.3)));
require('fs').writeFileSync(S+'/vis.txt',await p.evaluate('res()'));await b.close();srv.close()})()
