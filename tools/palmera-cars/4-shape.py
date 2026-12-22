# Bends the car into every body type in types_.py, builds the grilles and a dark core behind the gaps.
import sys,json,os;S=sys.argv[1];sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import numpy as np
from types_ import *
d=np.load(S+'/c.npz');P,N,T,part=d['P'].astype(float),d['N'].astype(float),d['T'],d['part'];PARTS=[str(x) for x in d['PARTS']];I={n:i for i,n in enumerate(PARTS)}
vt=np.frombuffer(open(S+'/vis.txt','rb').read(),'u1')-48;vis=vt>0
T=T.copy();print('seen from behind',(vt==2).sum(),'of',vis.sum())
gn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]);bw_=(vt==2)|((vt==0)&((gn*N[T].sum(1)).sum(1)<0));T[bw_]=T[bw_][:,[0,2,1]]
gn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]])
# every corner gets its own normal, turned to the visible side; welding happens again when simplifying
CN=N[T];fl=(CN*gn[:,None]).sum(2)<0;CN=np.where(fl[...,None],-CN,CN)
P=P[T].reshape(-1,3);N=CN.reshape(-1,3);T=np.arange(len(P)).reshape(-1,3)
lens=(part==I['FLENS'])|(part==I['RLENS'])
Q=np.round(P*2e4).astype('i4');_,w=np.unique(np.ascontiguousarray(Q).view([('',Q.dtype)]*3).ravel(),return_inverse=True);w=w.ravel()
vv=np.zeros(w.max()+1,bool);vv[w[T[vis]].ravel()]=1
ar=np.linalg.norm(np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]),axis=1)/2
keep=(vis|((vv[w[T]].sum(1)>=2)&(ar<2.5e-5))|lens)
wh=part>=I['WHEEL_TYRE'];os.makedirs(S+'/hi',exist_ok=True)
k=wh&(vis|(vv[w[T]].sum(1)>=2)&(ar<2.5e-5))&(P[T].mean(1)[:,0]>0)&(P[T].mean(1)[:,2]>0);u,ti=np.unique(T[k],return_inverse=True)
wp=P[u]-[.8,WR,WZ];wp.astype('f4').tofile(S+'/hi/wheel.p');N[u].astype('f4').tofile(S+'/hi/wheel.n');ti.reshape(-1,3).astype('u4').tofile(S+'/hi/wheel.t');part[k].astype('u1').tofile(S+'/hi/wheel.m');print('wheel',k.sum(),wp.min(0),wp.max(0))
for q in range(20,24): print(PARTS[q],(part[k]==q).sum(),wp[np.unique(ti.reshape(-1,3)[part[k]==q])].min(0).round(3),wp[np.unique(ti.reshape(-1,3)[part[k]==q])].max(0).round(3))
json.dump(dict(parts=PARTS),open(S+'/hi/wheel.json','w'))
keep&=~wh
print('keep',keep.sum())
T0,p0=T[keep],part[keep]
# grille: slats in front of the dark panel, made in source space so that they are reshaped with the car
gp=P[T[part==I['GRILLE']].ravel()];gp=gp[(gp[:,1]>.6)&(gp[:,2]>2.25)&(np.abs(gp[:,0])<.55)]
gc=P[T[d['comp']==121].ravel()]
q2=lambda x,y:np.stack([x*0+1,x*x,x**4,y,y*y],-1)
gk,*_=np.linalg.lstsq(q2(gc[:,0],gc[:,1]),gc[:,2],rcond=None);print('panel fit',np.abs(q2(gc[:,0],gc[:,1])@gk-gc[:,2]).max())
def panelz(x,y): return float(q2(np.array(x,float),np.array(y,float))@gk)+.012
T_=T
def core():
    vs,ts=[],[]
    def prism(poly,h):
        b=len(vs);n=len(poly)
        for s in(-1,1):
            for z,y in poly: vs.append((s*h,y,z))
        for i in range(n):
            j=(i+1)%n;ts.extend([(b+i,b+j,b+n+i),(b+j,b+n+j,b+n+i)])
        for i in range(1,n-1): ts.extend([(b,b+i,b+i+1),(b+n,b+n+i,b+n+i+1)])
    prism([(2.2,.36),(2.2,.98),(1.15,1.14),(-2.35,1.12),(-2.35,.36)],.60)
    prism([(.98,.36),(.9,1.1),(-.9,1.12),(-.98,.36)],.80)
    prism([(1.0,1.1),(.2,1.58),(-.6,1.62),(-2.0,1.58),(-2.35,1.12)],.52)
    return np.array(vs,float),np.array(ts)
CV,CT=core()
def halfw(y): return np.interp(y,[.68,.72,.80,.95,.99,1.02],[.40,.455,.50,.515,.49,.45])
def bars(style):
    vs,ts=[],[]
    def tube(pts,ry,rx,dz):  # box-section strip along pts
        b=len(vs)
        for (x,y,z) in pts:
            for (ox,oy,oz) in((-rx,ry,0),(-rx*.7,ry*.7,dz),(rx*.7,-ry*.7,dz),(rx,-ry,0)): vs.append((x+ox,y+oy,z+oz))
        for i in range(len(pts)-1):
            for k in range(3): a=b+i*4+k;ts.extend([(a,a+1,a+4),(a+1,a+5,a+4)])
    if style=='h': ys=[.74,.80,.86,.92,.98]
    if style=='h2': ys=[.80,.92]
    if style=='mesh': ys=np.linspace(.71,1.0,9)
    if style in('h','h2','mesh'):
        for y in ys:
            h=halfw(y);xs=np.linspace(-h,h,13);r={'h':.009,'h2':.02,'mesh':.004}[style]
            tube([(x,y,panelz(x,y)-.004) for x in xs],r,0,.028 if style!='mesh' else .014)
    if style in('v','mesh'):
        for x in np.linspace(-.48,.48,17 if style=='v' else 25):
            ys2=[y for y in np.linspace(.69,1.015,6) if halfw(y)>=abs(x)]
            if len(ys2)>1: tube([(x,y,panelz(x,y)-.004) for y in ys2],0,-.007 if style=='v' else -.004,.028 if style=='v' else .012)
    # surround
    ring=[(s*halfw(y),y) for s in(1,) for y in(.68,.72,.80,.95,.99,1.02)];ring=ring+[(-x,y) for x,y in ring[::-1]];ring.append(ring[0])
    if style!='mesh': 
        rr=[]
        for i in range(len(ring)-1):
            a,b=np.array(ring[i]),np.array(ring[i+1]);n=max(2,int(np.hypot(*(b-a))/.08))
            rr+= [tuple(a+(b-a)*k/n) for k in range(n)]
        rr.append(ring[0]);tube([(x*1.02,(y-.85)*1.02+.85,panelz(x,y)-.004) for x,y in rr],.01,.01,.03)
    return np.array(vs),np.array(ts)
STY=dict(sedan='v',hatch='mesh',suv='h',sport='mesh',van='h2',estate='h',crossover='v')
os.makedirs(S+'/hi',exist_ok=True)
only=sys.argv[2:] 
for t in TYPES:
    if only and t['name'] not in only: continue
    W=make(t);T1,p1=T0.copy(),p0.copy()
    c=(P[T1].min(1)+P[T1].max(1))/2
    if not t['rails']: 
        k=(p1!=I['RAIL']);T1,p1,c=T1[k],p1[k],c[k]
    if t['name'] in('sedan','estate','hatch','van','sport'): p1[(p1==I['ROOFGLASS'])]=I['PAINT'] if t['name']!='sport' else I['ROOFGLASS']
    if t['sill']=='paint': p1[(p1==I['SILL'])]=I['PAINT']
    if t['name'] in('sport','van','hatch'): p1[p1==I['CHROME']]=I['GLOSS']
    side=(np.abs(c[:,0])>.6)&(c[:,1]>1.2)&(c[:,2]<-.23)&(c[:,2]>-2.3)
    if t['name'] in('sedan','sport'):
        k=~((p1==I['GLOSS'])&(np.abs(c[:,0])<.55)&(c[:,2]<-2.4)&(c[:,1]>1.12)&(c[:,1]<1.45));T1,p1,c,side=T1[k],p1[k],c[k],side[k]
    if t.get('cargo'):
        p1[side&np.isin(p1,[I['GLASS'],I['CHROME'],I['GLOSS']])]=I['PAINT']
        p1[(np.abs(c[:,0])<.55)&(c[:,1]>1.64)&(c[:,2]<.25)&(c[:,2]>-2.2)]=I['PAINT']
    else:
        if t['name'] in('sedan','estate','hatch','van'): p1[(np.abs(c[:,0])<.62)&(c[:,1]>1.63)&(c[:,2]<.18)&(c[:,2]>-2.2)&(p1==I['GLOSS'])]=I['PAINT']
    e=2e-3;V=W(P);J=np.stack([(W(P+e*np.eye(3)[k])-W(P-e*np.eye(3)[k]))/(2*e) for k in range(3)],2)
    det=np.linalg.det(J);uu=np.unique(T1);print(t['name'],'min det',det[uu].min().round(3),'folded',(det[uu]<=0).sum(),V[uu].min(0).round(2),V[uu].max(0).round(2))
    n=np.cross(J[:,:,1],J[:,:,2]),np.cross(J[:,:,2],J[:,:,0]),np.cross(J[:,:,0],J[:,:,1])
    NN=np.stack([(n[0]*0)[:,0]]*3,1)
    NN=n[0]*N[:,:1]+n[1]*N[:,1:2]+n[2]*N[:,2:3];NN/=np.linalg.norm(NN,axis=1)[:,None]+1e-12
    # plates: where the car's own plates sat
    ff=uu[det[uu]<=0]
    if len(ff): h,e1,e2=np.histogram2d(P[ff,2],P[ff,1],bins=8);print('  folds near',[(round((e1[i]+e1[i+1])/2,2),round((e2[j]+e2[j+1])/2,2),int(h[i,j])) for i,j in zip(*np.where(h>60))])
    bv,bt=bars(STY[t['name']]);bw=W(bv)
    fn=np.cross(bw[bt[:,1]]-bw[bt[:,0]],bw[bt[:,2]]-bw[bt[:,0]]);fn/=np.linalg.norm(fn,axis=1)[:,None]+1e-9;fn*=np.where(fn[:,2:]<-.2,-1,1)
    bp=bw[bt].reshape(-1,3);bn=np.repeat(fn,3,0)
    cw=W(CV);cf=np.cross(cw[CT[:,1]]-cw[CT[:,0]],cw[CT[:,2]]-cw[CT[:,0]]);cf/=np.linalg.norm(cf,axis=1)[:,None]+1e-9
    out=cw[CT].mean(1)-cw.mean(0);cf*=np.where((cf*out).sum(1)<0,-1,1)[:,None]
    nb=len(bt);bp=np.r_[bp,cw[CT].reshape(-1,3)];bn=np.r_[bn,np.repeat(cf,3,0)]
    A=np.r_[V[uu],bp];B=np.r_[NN[uu],bn];rm=np.zeros(len(P),'i');rm[uu]=np.arange(len(uu))
    TT=np.r_[rm[T1],np.arange(len(bp)).reshape(-1,3)+len(uu)];pp=np.r_[p1,np.full(nb,I['GLOSS'] if t['name'] in('sport','hatch','van') else I['CHROME']),np.full(len(CT),I['GRILLE'])]
    pl=W(np.array([[0,.535,2.49],[0,.535+.05,2.49],[0,1.05,-2.63],[0,1.10,-2.63]]))
    A.astype('f4').tofile(S+f"/hi/{t['name']}.p");B.astype('f4').tofile(S+f"/hi/{t['name']}.n");TT.astype('u4').tofile(S+f"/hi/{t['name']}.t");pp.astype('u1').tofile(S+f"/hi/{t['name']}.m")
    json.dump(dict(name=t['name'],R=t['R'],zA=t['zA'],zB=t['zB'],x=t['x'],rim=t['rim'],plate=pl.tolist(),lo=A.min(0).tolist(),hi=A.max(0).tolist(),parts=PARTS),open(S+f"/hi/{t['name']}.json",'w'))
