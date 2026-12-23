"""Optional build step from the project's own Fusion tessellation. No network access."""
import numpy as np, csv, gzip, struct
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[1]
cad=root.parent/'tmp'/'omni'
raw=np.load(cad/'triO4.npz')
with open(cad/'data/BOM_O4.csv',encoding='utf-8-sig') as f:
    parts=list(csv.DictReader(f))
groups={}
colors={'Graphite':'363c47','Basalt':'555e6e','Satin':'c1c8d6','Grip':'171b21','Signal':'e61927','Brass':'b68a40','Calibrate':'227e71','PCB':'214632','Textile':'222630'}
for part in parts:
    k=part['body'][:5]
    if k[:2] not in '01 02 03 04 06 07 08 09 17 18 19 20 21'.split(): continue
    v,n,f=(raw[k+m] for m in 'vnf')
    # Vertex clustering, in mm, split normals at creases.
    grid=np.column_stack((np.rint(v/.49),np.rint(n*5))).astype('i2')
    idx,first,inv=np.unique(grid,axis=0,return_index=True,return_inverse=True)
    f=inv.flatten()[f].reshape((-1,3))
    f=f[(f[:,0]!=f[:,1])&(f[:,0]!=f[:,2])&(f[:,1]!=f[:,2])]
    ids,faces=np.unique(f,return_inverse=True)
    rgb=colors[part['appearance'].split()[1]]
    if k=='09-03':rgb='20232a'
    if k=='03-01':rgb='383d45'
    role=['ground','cross','moving','elastic','bumper'].index(part['role'])
    positions=np.round(v[first[ids]]*240).astype('<i2')
    normals=np.clip(np.rint(n[first[ids]]*127),-127,127).astype('i1')
    packed=np.column_stack((positions.view('u1').reshape((-1,6)),normals.view('u1'),np.tile(list(bytes.fromhex(rgb)),(len(ids),1))))
    vs,fs=groups.setdefault(role,([],[]))
    offset=sum(map(len,vs))
    assert offset+len(ids)<65536
    vs.append(packed.astype("u1"));fs.append((offset+faces).reshape(-1).astype('<u2'))
payload=bytearray()
for role,(vs,fs) in groups.items():
    v=np.vstack(vs); f=np.concatenate(fs)
    print(role,len(v),len(f)//3)
    payload.extend(struct.pack('<III',role,len(v),len(f)))
    payload.extend(v.tobytes());payload.extend(f.tobytes())
    while len(payload)%4:payload.append(0)
(root/'public'/'heel.bin').write_bytes(gzip.compress(bytes(payload),mtime=0))
for name,src in [('heel','appside'),('wearable','whole')]:
    img=Image.open(cad/'renders'/(src+'.png'))
    img.thumbnail((710,720),Image.Resampling.LANCZOS)
    img.save(root/'public'/(name+'.webp'),quality=94,method=6)
print('bytes',len(payload))
