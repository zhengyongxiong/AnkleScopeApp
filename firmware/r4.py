"""AnkleScope R4 bench firmware. No demo values and no hardware imports in the codec."""
import math
import struct

SERVICE = 'a6f40001-6af8-4a53-9a4a-616e6b6c6501'
NOTIFY = 'a6f40002-6af8-4a53-9a4a-616e6b6c6501'
NAME = b'AS-R4'
RAD = math.pi / 180.0

def packet(seq, elapsed, right, forward, switch=None, battery=None, ready=True):
    if abs(right)>90 or abs(forward)>90:
        ready = False
    flags = (2 if ready else 0) | (4 if switch is not None else 0) | (1 if switch else 0)
    if battery is None or battery<0 or battery>100:
        battery = 255
    return struct.pack('<BBHIhhBB', 1, flags, seq & 65535, elapsed & 0xffffffff,
                       round(100*right) if ready else 0, round(100*forward) if ready else 0,
                       int(battery), 0)

def norm(a):
    return math.sqrt(sum(v*v for v in a))

def normal(a):
    d = norm(a)
    if not d: raise ValueError('Invalid vector')
    return [v/d for v in a]

def angles(g):
    # Rx(p) Ry(r) yields gravity axis [-cos(p)sin(r), sin(p), cos(p)cos(r)].
    right = math.atan2(-g[0],g[2])/RAD
    forward = -math.asin(max(-1.,min(1.,g[1])))/RAD
    return right,forward

class Tilt:
    def __init__(self, samples):
        # Bench zero only, neutral, stationary, with the base level.
        if len(samples)<50: raise ValueError('Need stationary samples')
        means = [sum(row[i] for row in samples)/len(samples) for i in range(6)]
        g = means[:3]
        if not .92<norm(g)<1.08 or g[2]<.9: raise ValueError('Gravity or orientation')
        for row in samples:
            if max(abs(row[i]-g[i]) for i in range(3))>.03 or norm(row[3:])>5.0:
                raise ValueError('Moving during zero')
        self.g = normal(g)
        self.zero = angles(self.g)
        if max(abs(a) for a in self.zero)>3.: raise ValueError('Not neutral')
        self.bias = means[3:]
        self.untrusted = 0.

    def update(self, sample, dt):
        if not 0.<dt<=.15: raise ValueError('Stale IMU sample')
        ax = sample[:3]
        d = norm(ax)
        if min(abs(a) for a in ax)>2.0 or d<.08 or d>2.05 or max(abs(a) for a in sample[3:])>=249.:
            raise ValueError('IMU range')
        wx,wy,wz=[(sample[i+3]-self.bias[i])*RAD for i in range(3)]
        x,y,z=self.g
        predicted = normal((x+dt*(wz*y-wy*z), y+dt*(wx*z-wz*x), z+dt*(wy*x-wx*y)))
        # Down-weight accelerometer during translation. Bench constants require tuning.
        if abs(1.-d)<.08:
            k=dt/(.32+dt)
            self.g=normal([(1-k)*predicted[i]+k*ax[i]/d for i in range(3)])
            self.untrusted=0.
        else:
            self.g=predicted
            self.untrusted+=dt
            if self.untrusted>.5: raise ValueError('Gravity reference unreliable')
        a,b=angles(self.g)
        return a-self.zero[0],b-self.zero[1]
