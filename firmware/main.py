"""ESP32-WROOM-32 / MicroPython BLE + MPU-6050. Bench use only. See docs/BLE.md."""
from machine import Pin, I2C
from time import ticks_ms, ticks_diff, ticks_add, sleep_ms
import struct
import bluetooth
from r4 import SERVICE, NOTIFY, NAME, Tilt, packet

SDA, SCL = 21, 22
ADDRESS = 0x68
# If the hardware has no dry-contact input, leave this unset. Set to 27 only
# after verifying a conditioned active-low digital limit switch is present.
LIMIT_PIN = None
PERIOD_MS = 40
bus = I2C(0, scl=Pin(SCL), sda=Pin(SDA), freq=400000)
limit = Pin(LIMIT_PIN, Pin.IN, Pin.PULL_UP) if LIMIT_PIN is not None else None

def configure():
    if bus.readfrom_mem(ADDRESS, 0x75, 1)[0]!=0x68: raise ValueError('MPU-6050 WHO_AM_I')
    for reg,value in ((0x6b,1),(0x1a,3),(0x19,9),(0x1b,0),(0x1c,0)):
        bus.writeto_mem(ADDRESS, reg, bytes([value]))
    sleep_ms(180)

def sample():
    x,y,z,_,gx,gy,gz=struct.unpack('>hhhhhhh',bus.readfrom_mem(ADDRESS,0x3b,14))
    return x/16384.,y/16384.,z/16384.,gx/131.,gy/131.,gz/131.

def calibrate():
    configure()
    neutral=[]
    for i in range(110):
        neutral.append(sample())
        sleep_ms(11)
    return Tilt(neutral)

class Broadcaster:
    def __init__(self):
        self.peer=None
        self.restart=False
        self.bt=bluetooth.BLE()
        self.bt.active(True)
        self.bt.config(gap_name='AnkleScope R4')
        svc=bluetooth.UUID(SERVICE)
        c=(bluetooth.UUID(NOTIFY), bluetooth.FLAG_READ|bluetooth.FLAG_NOTIFY)
        ((self.tx,),)=self.bt.gatts_register_services(((svc,(c,)),))
        self.bt.irq(self.irq)
        # Standard flags + complete 128-bit UUID + shortened local name, 28 bytes.
        self.adv=bytes((2,1,6,17,7))+bytes(svc)+bytes((len(NAME)+1,8))+NAME
        full=b'AnkleScope R4'
        self.resp=bytes((len(full)+1,9))+full
        self.advertise()
    def irq(self,event,data):
        if event==1:
            self.peer=data[0]
        elif event==2 and data[0]==self.peer:
            self.peer=None
            self.restart=True
    def advertise(self):
        self.bt.gap_advertise(100000,adv_data=self.adv,resp_data=self.resp)
        self.restart=False
    def send(self,raw):
        if self.restart and self.peer is None: self.advertise()
        self.bt.gatts_write(self.tx,raw)
        if self.peer is not None:
            try: self.bt.gatts_notify(self.peer,self.tx,raw)
            except OSError: pass  # dropped packet visible from the sequence gap

def main():
    print('R4: keep the tray neutral on a level base and switch open during startup.')
    try:
        if limit is not None and not limit.value(): raise ValueError('Limit closed at neutral')
        imu=calibrate()
    except (ValueError,OSError) as e:
        print('R4: calibration failed. Check mount and power-cycle.',e)
        imu=None
    radio=Broadcaster()
    seq=elapsed=0
    previous=ticks_ms()
    target=ticks_add(previous,PERIOD_MS)
    while True:
        wait=ticks_diff(target,ticks_ms())
        if wait>0: sleep_ms(wait)
        now=ticks_ms()
        dt=ticks_diff(now,previous)
        previous=now
        elapsed=(elapsed+dt)&0xffffffff
        target=ticks_add(target,PERIOD_MS)
        if ticks_diff(target,now)<=0: target=ticks_add(now,PERIOD_MS)
        r=f=0.
        switch=(not limit.value()) if limit is not None else None
        if imu:
            try: r,f=imu.update(sample(),dt*.001)
            except (ValueError,OSError) as e:
                print('R4: fault, re-zero on restart.',e)
                imu=None
        radio.send(packet(seq,elapsed,r,f,switch,ready=imu is not None))
        seq=(seq+1)&65535

if __name__=='__main__':
    main()
