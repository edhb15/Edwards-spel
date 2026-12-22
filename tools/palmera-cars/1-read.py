# Reads the 3D model (.blend) and writes its corners, normals, faces, materials and separate pieces, in metres.
import sys; S=sys.argv[1]; sys.path.insert(0,S+'/bpylib') # (or an installed bpy)
import bpy,numpy as np
bpy.ops.wm.open_mainfile(filepath=sys.argv[2],use_scripts=False)
o=bpy.data.objects['Mercedes Benz GLS 580'];me=o.data
me.calc_loop_triangles();n=len(me.vertices)
V=np.empty(n*3,'f');me.vertices.foreach_get('co',V);V=V.reshape(-1,3)*.0254
L=len(me.loops);N=np.empty(L*3,'f');me.corner_normals.foreach_get('vector',N);N=N.reshape(-1,3)
lv=np.empty(L,'i');me.loops.foreach_get('vertex_index',lv)
t=len(me.loop_triangles);T=np.empty(t*3,'i');me.loop_triangles.foreach_get('loops',T);T=T.reshape(-1,3)
mi=np.empty(t,'i');me.loop_triangles.foreach_get('material_index',mi)
P=V[lv];s=.368
P=np.stack([P[:,0],P[:,2],-P[:,1]],1);P[:,1]+=.4612;N=np.stack([N[:,0],N[:,2],-N[:,1]],1)
names=np.array([m.material.name if m.material else '-' for m in o.material_slots])
ty=P[T[mi==list(names).index('Tyres')].ravel()]
f=ty[ty[:,2]>0];r=ty[ty[:,2]<0]
zf=(f[:,2].min()+f[:,2].max())/2;zr=(r[:,2].min()+r[:,2].max())/2
print('wheels',zf,zr,ty[:,1].min(),ty[:,1].max())
P[:,1]-=ty[:,1].min();P[:,2]-=(zf+zr)/2;P*=s
print('wb',(zf-zr)*s,'R',(ty[:,1].max()-ty[:,1].min())*s/2,'x',f[:,0].min()*s,f[:,0].max()*s, P.min(0),P.max(0))
# unique by position+normal
from numpy.lib.stride_tricks import as_strided
K=np.round(np.concatenate([P*1e4,N*40],1)).astype('i4');K=np.ascontiguousarray(K)
_,ix,inv=np.unique(K.view([('',K.dtype)]*6).ravel(),return_index=True,return_inverse=True)
P=P[ix];N=N[ix];T=inv.ravel()[T]
# components (weld by position)
Q=np.round(P*2e4).astype('i4');_,w=np.unique(Q.view([('',Q.dtype)]*3).ravel(),return_inverse=True);w=w.ravel()
lab=np.arange(w.max()+1);E=np.concatenate([w[T[:,[0,1]]],w[T[:,[1,2]]]])
while 1:
    m=np.minimum(lab[E[:,0]],lab[E[:,1]]);l2=lab.copy();np.minimum.at(l2,E[:,0],m);np.minimum.at(l2,E[:,1],m);l2=l2[l2]
    if (l2==lab).all():break
    lab=l2
c=lab[w[T[:,0]]];_,c=np.unique(c,return_inverse=True)
np.savez(S+'/n.npz',P=P,N=N,T=T,mi=mi,names=names,comp=c.ravel())
print(P.shape,T.shape,c.max()+1)
