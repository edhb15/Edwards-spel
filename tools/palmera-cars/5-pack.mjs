// high-resolution parts -> three detail levels per car, plus wheels, in one binary file
import fs from 'fs';import {MeshoptSimplifier as MS} from 'meshoptimizer';await MS.ready;
const S=process.argv[2],out=process.argv[3],log=process.argv[4];
// (the order is the order of MODELS in js/cars.js)
const names=['sedan','hatch','suv','sport','van','estate','crossover'];
const f32=f=>new Float32Array(fs.readFileSync(f).buffer.slice(0)),u32=f=>new Uint32Array(fs.readFileSync(f).buffer.slice(0));
const rd=(f,T)=>{const b=fs.readFileSync(f);return new T(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));};
const chunks=[];let off=0;const put=(a)=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength);const p=(4-b.length%4)%4;const o=off;chunks.push(b,Buffer.alloc(p));off+=b.length+p;return o;};
function load(n){const J=JSON.parse(fs.readFileSync(`${S}/hi/${n}.json`));return {J,P:rd(`${S}/hi/${n}.p`,Float32Array),N:rd(`${S}/hi/${n}.n`,Float32Array),T:rd(`${S}/hi/${n}.t`,Uint32Array),M:rd(`${S}/hi/${n}.m`,Uint8Array)};}
// one part: its own compact vertices
function sub(m,ids){ // weld by position, merge normals that are close (keeps the sharp edges), drop doubled faces
 const pos=new Map(),cl=[],P=[],N=[],I=[],tris=[],seen=new Set();
 for(let i=0;i<m.M.length;i++){if(!ids.has(m.M[i]))continue;const w=[],vs=[];for(let k=0;k<3;k++){const v=m.T[i*3+k];const key=[0,1,2].map(j=>Math.round(m.P[v*3+j]*2500)).join();let x=pos.get(key);if(x===undefined){x=cl.length;pos.set(key,x);cl.push({p:[m.P[v*3],m.P[v*3+1],m.P[v*3+2]],n:[]});}w.push(x);vs.push(v);}
  if(w[0]===w[1]||w[1]===w[2]||w[0]===w[2])continue;const k3=[...w].sort((a,b)=>a-b).join();if(seen.has(k3))continue;seen.add(k3);
  const a=cl[w[0]].p,b=cl[w[1]].p,c=cl[w[2]].p,u=b.map((q,j)=>q-a[j]),v=c.map((q,j)=>q-a[j]);const ar=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])+1e-9;
  tris.push(w.map((x,k)=>{const n=[0,1,2].map(j=>m.N[vs[k]*3+j]);const g=cl[x].n;let h=g.find(h=>{const l=Math.hypot(...h.s);return (h.s[0]*n[0]+h.s[1]*n[1]+h.s[2]*n[2])/l>.8;});if(!h){h={s:[0,0,0],id:-1};g.push(h);}for(let j=0;j<3;j++)h.s[j]+=n[j]*ar;return[x,h];}));}
 for(const t of tris)for(const[x,h]of t){if(h.id<0){h.id=P.length/3;P.push(...cl[x].p);const l=Math.hypot(...h.s)||1;N.push(h.s[0]/l,h.s[1]/l,h.s[2]/l);}I.push(h.id);}
 return{P:new Float32Array(P),N:new Float32Array(N),I:new Uint32Array(I)};}
const area=g=>{let a=0;for(let i=0;i<g.I.length;i+=3){const q=[0,1,2].map(k=>g.I[i+k]*3),u=[],v=[];for(let j=0;j<3;j++){u.push(g.P[q[1]+j]-g.P[q[0]+j]);v.push(g.P[q[2]+j]-g.P[q[0]+j]);}a+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;}return a;};
function simp(g,tris,err,nw,flags=['Prune','ErrorAbsolute','Permissive']){if(!g.I.length)return g.I;const t=Math.min(g.I.length,Math.max(3,Math.round(tris))*3);let [r]=MS.simplifyWithAttributes(g.I,g.P,3,g.N,3,[nw,nw,nw],null,t,err,flags);return r;}
let FLIP=0;function join(list){ // [{g,idx,part}] -> quantized arrays
 const P=[],N=[],C=[],I=[];for(const{g,idx,part}of list){const m=new Map();for(const v of idx){let x=m.get(v);if(x===undefined){x=C.length;m.set(v,x);for(let j=0;j<3;j++)P.push(Math.round(g.P[v*3+j]*10000));const l=Math.hypot(g.N[v*3],g.N[v*3+1],g.N[v*3+2])||1;for(let j=0;j<3;j++)N.push(Math.round(g.N[v*3+j]/l*127));C.push(part);}I.push(x);}}
 for(let i=0;i<I.length;i+=3){const v=[0,1,2].map(k=>[0,1,2].map(j=>P[I[i+k]*3+j])),u=v[1].map((q,j)=>q-v[0][j]),w=v[2].map((q,j)=>q-v[0][j]),g=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];let d=0;for(let k=0;k<3;k++)for(let j=0;j<3;j++)d+=N[I[i+k]*3+j]*g[j];if(d<0){const t=I[i+1];I[i+1]=I[i+2];I[i+2]=t;FLIP++;}}
 return{nv:C.length,ni:I.length,p:put(new Int16Array(P)),n:put(new Int8Array(N)),c:put(new Uint8Array(C)),i:put(new Uint16Array(I))};}
const H={parts:null,cars:[],wheels:[]};
for(const n of names){const m=load(n);H.parts=m.J.parts;const id=x=>m.J.parts.indexOf(x);const g={};for(const p of m.J.parts)if(!p.startsWith('WHEEL'))g[p]=sub(m,new Set([id(p)]));
 const car={name:n,R:m.J.R,zA:m.J.zA,zB:m.J.zB,x:m.J.x,rim:m.J.rim,plate:m.J.plate.map(v=>v.map(q=>+q.toFixed(3))),lo:m.J.lo.map(q=>+q.toFixed(3)),hi:m.J.hi.map(q=>+q.toFixed(3)),lods:[]};
 const budget=[{PAINT:[8000,.003,.06],GLASS:[600,.004,.02],ROOFGLASS:[60,.004,.02],CHROME:[1100,.004,.01],RAIL:[350,.006,.01],EXHAUST:[250,.004,.01],GLOSS:[1500,.004,.01],PLASTIC:[1000,.006,.02],SILL:[300,.005,.02],GRILLE:[500,.006,.01],LAMPDARK:[1100,.003,.01],LAMPCHROME:[450,.003,.01],DRL:[220,.003,.01],PROJ:[160,.003,.01],REDA:[500,.003,.01],REDB:[1100,.003,.01],REFL:[40,.004,.01]},
  {PAINT:[1700,.02,.05],GLASS:[200,.02,.02],ROOFGLASS:[24,.02,.02],CHROME:[220,.02,.005],RAIL:[90,.02,.005],EXHAUST:[24,.03,.005],GLOSS:[220,.02,.005],PLASTIC:[260,.03,.01],SILL:[60,.02,.01],GRILLE:[160,.02,.005],FLENS:[70,.01,.01],RLENS:[130,.01,.01]},
  {PAINT:[330,.08,.03],GLASS:[60,.08,.01],ROOFGLASS:[6,.06,.01],CHROME:[24,.06,.002],PLASTIC:[60,.08,.005],SILL:[12,.06,.005],GRILLE:[40,.06,.002],FLENS:[10,.05,.002],RLENS:[14,.05,.002]}];
 for(const b of budget){const L=[[],[],[]];const lg=[];for(const p in b){const q=g[p];if(!q||!q.I.length)continue;const idx=simp(q,b[p][0],b[p][1]*3,b[p][2]);if(!idx.length)continue;lg.push(p+':'+idx.length/3);L[p==='PAINT'?0:p==='GLASS'||p==='ROOFGLASS'?1:2].push({g:q,idx,part:id(p)});}
  const o={body:join(L[0]),glass:join(L[1]),trim:join(L[2])};car.lods.push(o);if(log)console.log(n,[o.body,o.glass,o.trim].map(x=>x.ni/3+'t/'+x.nv+'v').join(' '),n==='sedan'?lg.join(' '):'');}
 H.cars.push(car);}
// ---- wheels: tyre from the model; rims: the model's (0), twice as many thin spokes (1), five wide spokes (2), split ten (3), steel with a cap (4)
{const m=load('wheel');const id=x=>m.J.parts.indexOf(x);const K=.34/.3866;for(let i=0;i<m.P.length;i++)m.P[i]*=K; for(let i=0;i<m.P.length;i+=3)m.P[i]-=.03;
 const g={};for(const p of ['WHEEL_TYRE','WHEEL_RIM','WHEEL_HUB','WHEEL_DISC'])g[p]=sub(m,new Set([id(p)]));
 const mk=()=>({P:[],N:[],I:[]});const fin=a=>({P:new Float32Array(a.P),N:new Float32Array(a.N),I:new Uint32Array(a.I)});
 const lathe=(a,pr,seg)=>{ // [x,r] profile, normals per segment
  for(let k=0;k<pr.length-1;k++){const[x0,r0]=pr[k],[x1,r1]=pr[k+1];const dx=x1-x0,dr=r1-r0,l=Math.hypot(dx,dr)||1;let nx=dr/l,nr=-dx/l;if(nx<0){nx=-nx;nr=-nr;}const b=a.P.length/3;for(let s=0;s<=seg;s++){const c=Math.cos(s/seg*Math.PI*2),q=Math.sin(s/seg*Math.PI*2);a.P.push(x0,r0*c,r0*q,x1,r1*c,r1*q);a.N.push(nx,nr*c,nr*q,nx,nr*c,nr*q);if(s<seg){const o=b+s*2;a.I.push(o,o+1,o+2,o+1,o+3,o+2);}}}};
 const spoke=(a,th,r0,r1,w0,w1,x0,x1,t,skew=0)=>{const c=Math.cos(th),s=Math.sin(th);const pt=(r,w,x)=>[x,r*c-w*s,r*s+w*c];const n=5,rows=[];for(let i=0;i<=n;i++){const f=i/n,r=r0+(r1-r0)*f,w=w0+(w1-w0)*f,x=x0+(x1-x0)*Math.sin(f*1.57),o=skew*f;rows.push([pt(r,o-w,x-t),pt(r,o-w*.75,x),pt(r,o+w*.75,x),pt(r,o+w,x-t)]);}
  for(let i=0;i<n;i++)for(let k=0;k<3;k++){const A=rows[i][k],B=rows[i][k+1],C=rows[i+1][k],D=rows[i+1][k+1];const u=B.map((v,j)=>v-A[j]),v=C.map((v,j)=>v-A[j]);let q=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const l=Math.hypot(...q)||1;let sg=q[0]<0?-1:1;q=q.map(z=>z/l*sg);const b=a.P.length/3;for(const p of[A,B,C,D]){a.P.push(...p);a.N.push(...q);}a.I.push(b,b+1,b+2,b+1,b+3,b+2);}};
 const RIM='WHEEL_RIM',HUB='WHEEL_HUB',DISC='WHEEL_DISC';
 let X=-9;for(let i=0;i<g[RIM].P.length;i+=3)X=Math.max(X,g[RIM].P[i]);let tx=-9;for(let i=0;i<g.WHEEL_TYRE.P.length;i+=3)tx=Math.max(tx,g.WHEEL_TYRE.P[i]);console.log('rim face',X,'tyre face',tx);
 const barrel=(a,xf)=>lathe(a,[[xf,.268],[xf,.252],[xf-.05,.244],[-.08,.24]],40);const back=(a)=>lathe(a,[[-.02,.244],[-.02,.03]],24);
 const xf=X-.004;const sets=[];
 const own=(n,e)=>({[RIM]:simp(g[RIM],n,e*3,.02),[HUB]:simp(g[HUB],n*.25,e*3,.01),[DISC]:simp(g[DISC],n*.08,e*3,.01)});
 const styles=[null,
  r=>{barrel(r,xf);for(let i=0;i<10;i++)spoke(r,i/10*6.2832,.04,.255,.016,.012,xf-.025,xf-.006,.03);lathe(r,[[xf-.018,.001],[xf-.022,.045],[xf-.05,.055]].reverse(),20);},
  r=>{barrel(r,xf);for(let i=0;i<5;i++)spoke(r,i/5*6.2832,.03,.256,.034,.05,xf-.03,xf-.006,.035);lathe(r,[[xf-.05,.065],[xf-.022,.05],[xf-.018,.001]],20);},
  r=>{barrel(r,xf);for(let i=0;i<7;i++)for(const k of[-1,1])spoke(r,i/7*6.2832,.05,.256,.012,.009,xf-.04,xf-.005,.03,k*.055);lathe(r,[[xf-.05,.06],[xf-.03,.05],[xf-.026,.001]],20);},
  r=>{barrel(r,xf-.01);lathe(r,[[xf-.02,.25],[xf-.045,.225],[xf-.03,.17],[xf-.02,.12],[xf-.05,.1],[xf-.05,.075],[xf-.015,.06],[xf-.01,.001]],32);}];
 const T='WHEEL_TYRE';
 for(let s=0;s<5;s++){const W={lods:[]};let G;if(s===0)G={[RIM]:g[RIM],[HUB]:g[HUB],[DISC]:g[DISC]};else{const r=mk(),b=mk();styles[s](r);back(b);if(s===4)for(let i=0;i<10;i++){const a=i/10*6.2832,o=b.P.length/3;for(let k=0;k<6;k++){const q=k/6*6.2832;b.P.push(xf-.0315,.197*Math.cos(a)+.018*Math.cos(q),.197*Math.sin(a)+.018*Math.sin(q));b.N.push(1,0,0);}for(let k=1;k<5;k++)b.I.push(o,o+k,o+k+1);}G={[RIM]:fin(r),[HUB]:fin(mk()),[DISC]:fin(b)};}
  for(const [i,[t,rm,hb,ds,e]] of [[400,1500,350,90,.003],[130,320,40,24,.012],[44,40,0,16,.05]].entries()){const L=[];const add=(p,gg,n)=>{if(!n||!gg.I.length)return;const idx=simp(gg,n,e*3,.02);if(idx.length)L.push({g:gg,idx,part:id(p)});};
   add(T,g[T],t);if(i===2){const a=mk();lathe(a,[[xf-.01,.262],[xf-.03,.001]],12);L.push({g:fin(a),idx:fin(a).I,part:id(RIM)});}else{add(RIM,G[RIM],rm);add(HUB,G[HUB],hb);add(DISC,G[DISC],ds);}
   const o=join(L);W.lods.push(o);if(log)console.log('wheel',s,i,o.ni/3,o.nv);}
  H.wheels.push(W);}}
const h=Buffer.from(JSON.stringify(H));const pad=(4-(h.length%4))%4;const head=Buffer.alloc(8);head.write('PBC1');head.writeUInt32LE(h.length+pad,4);
fs.writeFileSync(out,Buffer.concat([head,h,Buffer.alloc(pad,32),...chunks]));console.log('turned',FLIP);console.log(out,(fs.statSync(out).size/1e6).toFixed(2)+' MB');
