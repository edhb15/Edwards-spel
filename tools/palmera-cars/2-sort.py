# Sorts the pieces by what they are (paint, glass, chrome, lamps ...) and takes away the badges, grille bars, plates and interior.
import sys;S=sys.argv[1]
import numpy as np
d=np.load(S+'/n.npz');P,N,T,mi,nm,c=[d[k] for k in('P','N','T','mi','names','comp')]
P=P.copy();N=N.copy()
nm=[str(x) for x in nm];M=lambda n:mi==nm.index(n)
PARTS=['PAINT','GLASS','ROOFGLASS','CHROME','RAIL','EXHAUST','GLOSS','PLASTIC','SILL','GRILLE','LAMPDARK','LAMPCHROME','DRL','PROJ','REDA','REDB','FLENS','RLENS','REFL','AMBER','WHEEL_TYRE','WHEEL_RIM','WHEEL_HUB','WHEEL_DISC']
I={n:i for i,n in enumerate(PARTS)}
C=(P[T].min(1)+P[T].max(1))/2
nc=c.max()+1;lo=np.full((nc,3),9.);hi=-lo;np.minimum.at(lo,c,P[T].min(1));np.maximum.at(hi,c,P[T].max(1))
cl,ch=lo[c],hi[c];cc=(cl+ch)/2
part=np.full(len(T),-1)
wheel=(ch[:,1]<.78)&(np.abs(cc[:,0])>.6)&(np.abs(np.abs(cc[:,2])-1.562)<.12)&(cl[:,1]<.45)&(ch[:,2]-cl[:,2]<.8)
part[M('Polar_White')]=I['PAINT'];part[M('WindowsTint')]=I['GLASS']
part[M('WindowsTint')&(cl[:,1]>1.68)]=I['ROOFGLASS']
m2=M('Color_M02');part[m2]=I['CHROME'];part[m2&(ch[:,1]>1.74)]=I['RAIL'];part[m2&(C[:,2]<-2.38)&(C[:,1]<.6)]=I['EXHAUST']
part[M('Color_M08')]=I['GLOSS'];part[M('ChromeBlack_Windows')]=I['GLOSS']
u=M('UnderCarriage');part[u]=I['PLASTIC'];part[u&(c==2)]=I['SILL']
part[M('Grille')]=I['GRILLE']
fl=(cc[:,2]>1.7)&(cl[:,1]>.8);rl=(cc[:,2]<-2.1)&(cl[:,1]>1.0)&(ch[:,1]<1.2)
part[fl&M('Color_M08')]=I['LAMPDARK'];part[M('Color_M03')]=I['LAMPCHROME']
part[M('Color_M04')]=I['PROJ'];part[M('Color_M01')&fl]=I['DRL'];part[M('Color_M01')&~fl]=I['LAMPCHROME']
part[M('Color_A07')]=I['REDA'];part[M('Color_A08')]=I['REDB'];part[M('Color_A07')&(C[:,1]<.7)]=I['REFL']
L=M('Lights_Glass');part[L&fl]=I['FLENS'];part[L&rl]=I['RLENS'];part[L&~fl&~rl]=I['GLOSS']
w=M('_2020_Mercedes_Benz_GLS450_wire_088144225');part[w]=I['GLOSS'];part[w&rl]=I['LAMPCHROME'];part[w&(c==306)|w&(np.abs(cc[:,0])>.9)&(cc[:,2]>-1.25)&(cc[:,2]<-.95)&(cl[:,1]>1.0)]=I['PAINT']
# mirrored handles
# badges, grille bars, plates, stray planes
mid=np.abs(cc[:,0])<.02
drop=M('Interior')|M('material')
drop|=(cl[:,2]>2.2)&m2&(cl[:,1]>.65)&(ch[:,1]<1.0)            # grille bars, star and ring
drop|=(cl[:,2]>2.4)&(cl[:,1]>.7)&(ch[:,1]<.97)
drop|=mid&(cl[:,2]>2.3)&(cl[:,1]>1.05)&(ch[:,1]<1.12)        # hood badge
drop|=(M('Grille')&(cl[:,1]>.33)&(ch[:,1]<.37))
L2=M('Lights_Glass');drop|=L2&(np.abs(C[:,0])<.12)&(C[:,2]>2.3)
rs=(np.hypot(C[:,0],C[:,1]-1.243)<.07)&(C[:,2]<-2.4)&~M('Polar_White')&~M('WindowsTint');drop|=rs&(np.hypot(ch[:,0]-cl[:,0],ch[:,1]-cl[:,1])<.2);print('rear star',rs.sum(),[ (nm[k],int((rs&(mi==k)).sum())) for k in np.unique(mi[rs])])
part[drop]=-1
part[wheel&M('Tyres')]=I['WHEEL_TYRE'];part[wheel&M('Color_M08')]=I['WHEEL_RIM'];part[wheel&M('Color_M03')]=I['WHEEL_HUB'];part[wheel&M('Color_M02')]=I['WHEEL_DISC']
part[wheel&~(M('Tyres')|M('Color_M08')|M('Color_M03')|M('Color_M02'))]=-1
part[M('Tyres')&~wheel]=-1
# the relief of the badge on the tailgate: flatten it to the surface around it
bz=(np.hypot(P[:,0],P[:,1]-1.243)<.1)&(P[:,2]<-2.4)
r=np.hypot(P[:,0],P[:,1]-1.243)
print('rear badge verts',(bz&(r<.05)).sum())
for a in np.arange(0,.1,.01): print(round(a,2),(bz&(r>=a)&(r<a+.01)).sum(),end=' ')
used=np.zeros(len(P),bool);used[T[part==0].ravel()]=1
rg=bz&(r>.044)&(r<.052)&used;A=np.c_[P[rg,:2],np.ones(rg.sum())];k,*_=np.linalg.lstsq(A,P[rg,2],rcond=None);print('fit',np.abs(A@k-P[rg,2]).max())
rel=(part==0)&np.isin(c,[85,87])&(C[:,2]<-2.4)&(r[T].max(1)<.0525);part[rel]=-1
tt=T[(part==0)&np.isin(c,[85,87])]
def ray(x,y):
    a,b_,d_=P[tt[:,0]],P[tt[:,1]],P[tt[:,2]];v0,v1=b_-a,d_-a;D=v0[:,0]*v1[:,1]-v1[:,0]*v0[:,1];D=np.where(np.abs(D)<1e-12,1e-12,D)
    px,py=x-a[:,0],y-a[:,1];u=(px*v1[:,1]-v1[:,0]*py)/D;v=(v0[:,0]*py-px*v0[:,1])/D;k=(u>=0)&(v>=0)&(u+v<=1);z=a[:,2]+u*v0[:,2]+v*v1[:,2]
    return z[k].min() if k.any() else np.nan
ys=np.linspace(1.186,1.292,12);pl=np.array([[ray(x,y) for y in ys] for x in(-.17,.17)]);print('patch',pl.round(3))
ok=~np.isnan(pl).any(0);ys=ys[ok];pl=pl[:,ok];xs=np.linspace(-.16,.16,7);G=np.array([[(x,y,np.interp(x,[-.17,.17],pl[:,j])-.0012) for j,y in enumerate(ys)] for x in xs])
gx=np.gradient(G,axis=0);gy=np.gradient(G,axis=1);gn=np.cross(gx,gy);gn/=np.linalg.norm(gn,axis=2)[...,None];gn*=np.where(gn[...,2:]>0,-1,1)
b0=len(P);P=np.r_[P,G.reshape(-1,3)];N=np.r_[N,gn.reshape(-1,3)];m=len(ys);f=[]
for i in range(6):
    for j in range(m-1): q=b0+i*m+j;f+=[(q,q+1,q+m),(q+1,q+m+1,q+m)]
T=np.r_[T,np.array(f)];part=np.r_[part,np.zeros(len(f),int)];c=np.r_[c,np.full(len(f),9999)]
print([ (PARTS[i],int((part==i).sum())) for i in range(len(PARTS))])
keep=part>=0;np.savez(S+'/c.npz',P=P,N=N,T=T[keep],part=part[keep],comp=c[keep],PARTS=PARTS)
o=T[keep].astype('u4');o.tofile(S+'/w/vt.bin');P.astype('f4').tofile(S+'/w/p.bin')
np.where((part[keep]==I['FLENS'])|(part[keep]==I['RLENS']),1,np.where(part[keep]>=I['WHEEL_TYRE'],2,0)).astype('u1').tofile(S+'/w/vm.bin')
