from pathlib import Path
import sys, math, json, ast
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'firmware'))
from r4 import angles, packet, SERVICE, NOTIFY, Tilt
from struct import unpack
root=Path(__file__).resolve().parents[1]
ast.parse((root/'firmware/main.py').read_text())
imu=Tilt([[0.,0.,1.,.1,.1,.1]]*110)
def pose(r,f):
    r,p=math.radians(r),-math.radians(f)
    return [-math.cos(p)*math.sin(r),math.sin(p),math.cos(p)*math.cos(r)]
assert all(abs(i)<1e-7 for i in imu.update((0,0,1,.1,.1,.1),.04))
assert all(abs(i-j)<1e-6 for i,j in zip(angles(pose(4,-3)),[4,-3]))
for n in range(120): actual=imu.update(pose(4,-3)+[.1,.1,.1],.04)
assert abs(actual[0]-4)<.001 and abs(actual[1]+3)<.001
for bad in [(0,0,0,0,0,0), (0,0,-1,0,0,0),(.5,.5,.5,0,0,0),(0,0,1,6,0,0)]:
    try:
        Tilt([bad]*100)
        assert False,'invalid calibration accepted'
    except ValueError: pass
frames=[]
for n in range(30):
    v=packet(n+65530,4294967216+n*40, 5.8 if 6<=n<12 else 2.3 if 12<=n<17 else 0.,
        -1.34 if 6<=n<12 else 0., 6<=n<12, 86)
    assert len(v)==14
    frames.append(v.hex())
print(json.dumps({'service':SERVICE,'notify':NOTIFY,'frames':frames,'no_switch':packet(1,40,-2.72,2.11).hex(),
    'fault':packet(2,80,0.,0.,ready=False).hex()}))
