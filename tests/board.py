"""Run the unmodified ESP32 firmware against deterministic register and radio doubles.
No device is contacted. Only used by tests/gatt.mjs and never bundled with the PWA.
"""
from pathlib import Path
from types import SimpleNamespace
from contextlib import redirect_stdout
import importlib.util
import io
import json
import math
import struct
import sys
import uuid

root = Path(__file__).resolve().parents[1] / "firmware"
sys.path.insert(0, str(root))
from r4 import SERVICE, NOTIFY, NAME

class Complete(Exception):
    pass

class Clock:
    # Calibration takes 1,390 ms. Cross a synthetic MicroPython ticks boundary
    # within the motion, independently of the protocol's uint32 elapsed field.
    period = 1 << 30
    now = period - 1720

    def ticks_ms(self):
        return self.now

    def ticks_add(self, x, y):
        return (x+y) % self.period

    def ticks_diff(self, x, y):
        return (x-y+self.period//2) % self.period - self.period//2

    def sleep_ms(self, dt):
        assert dt >= 0
        self.now = self.ticks_add(self.now, dt)

def run(with_switch, fault=False, exercise_rejoin=False):
    clock = Clock()
    messages, writes, adverts = [], [], []
    # A slow bench roll to six degrees, one contact and controlled return.
    def tilt(n):
        return max(0, min(n-4, 6, 19-n))

    class Pin:
        IN, PULL_UP = 0, 1
        def __init__(self, gpio, *options):
            self.gpio = gpio
            if gpio == 27:
                assert options == (self.IN, self.PULL_UP)
        def value(self):
            return 0 if 10 <= len(messages) < 14 else 1

    class Bus:
        def __init__(self, n, *, scl, sda, freq):
            assert (n, scl.gpio, sda.gpio, freq) == (0, 22, 21, 400000)
            self.i = -110
        def writeto_mem(self, address, reg, value):
            assert address == 0x68
            writes.append((reg, value[0]))
        def readfrom_mem(self, address, reg, n):
            assert address == 0x68
            if reg == 0x75 and n == 1:
                return b'\x68'
            assert (reg, n) == (0x3b, 14)
            i, self.i = self.i, self.i+1
            if fault and i == 2:
                raise OSError("sensor detached")
            a = math.radians(tilt(i))
            gyro = round((tilt(i)-tilt(i-1)) / 0.04 * 131)
            return struct.pack('>hhhhhhh', round(-16384*math.sin(a)), 0,
                               round(16384*math.cos(a)), 0, 0, gyro, 0)

    class Peripheral:
        def active(self, enabled):
            assert enabled
        def config(self, gap_name):
            assert gap_name == 'AnkleScope R4'
        def gatts_register_services(self, services):
            assert services == ((uuid.UUID(SERVICE).bytes_le, ((uuid.UUID(NOTIFY).bytes_le, 18),)),)
            return ((77,),)
        def irq(self, handler):
            self.handler = handler
        def gap_advertise(self, us, *, adv_data, resp_data):
            assert us == 100000 and len(adv_data) <= 31 and len(resp_data) <= 31
            assert adv_data == bytes((2,1,6,17,7)) + uuid.UUID(SERVICE).bytes_le + bytes((6,8)) + NAME
            assert resp_data == bytes((14,9)) + b'AnkleScope R4'
            adverts.append(adv_data)
            self.handler(1, (len(adverts), 0, b'\0'*6))
        def gatts_write(self, handle, raw):
            assert handle == 77 and len(raw) == 14
            self.last = raw
        def gatts_notify(self, peer, handle, raw):
            assert peer == len(adverts) and handle == 77 and self.last == raw
            messages.append(raw)
            if exercise_rejoin and len(messages) == 15:
                self.handler(2, (peer, 0, b'\0'*6))
            if len(messages) == 30:
                raise Complete()

    sys.modules['machine'] = SimpleNamespace(Pin=Pin, I2C=Bus)
    sys.modules['bluetooth'] = SimpleNamespace(BLE=Peripheral, FLAG_READ=2, FLAG_NOTIFY=16,
                                               UUID=lambda s: uuid.UUID(s).bytes_le)
    spec = importlib.util.spec_from_file_location('esp32_main', root / 'main.py')
    board = importlib.util.module_from_spec(spec)
    old_time = sys.modules['time']
    try:
        sys.modules['time'] = clock
        spec.loader.exec_module(board)
    finally:
        sys.modules['time'] = old_time
    assert board.limit is None
    if with_switch:
        board.limit = Pin(27, Pin.IN, Pin.PULL_UP)
    with redirect_stdout(io.StringIO()):
        try:
            board.main()
        except Complete:
            pass
    assert writes == [(0x6b,1),(0x1a,3),(0x19,9),(0x1b,0),(0x1c,0)]
    assert len(adverts) == 1 + int(exercise_rejoin)
    assert len(messages) == 30
    for i, raw in enumerate(messages):
        version, flags, number, ms, right, forward, battery, reserved = struct.unpack('<BBHIhhBB', raw)
        assert (version, number, ms, battery, reserved) == (1, i, (i+1)*40, 255, 0)
        failed = fault and i >= 2
        assert bool(flags & 2) == (not failed)
        assert bool(flags & 4) == with_switch
        assert bool(flags & 1) == (with_switch and 10 <= i < 14)
        assert flags & 8 == 0
        assert abs(right - (0 if failed else 100*tilt(i))) <= 1 and forward == 0
    return [m.hex() for m in messages]

if __name__ == '__main__':
    run(False, exercise_rejoin=True)
    run(False, fault=True)
    print(json.dumps(run(True)))
