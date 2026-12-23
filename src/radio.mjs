import { SERVICE, NOTIFY, decode, DEMO, delta } from '../shared/telemetry.mjs';
import { simulatedFrame } from './demo.mjs';
export function capability() {
  if (!window.isSecureContext) return 'insecure';
  return navigator.bluetooth?.requestDevice ? '' : 'unsupported';
}
export class Radio {
  constructor(onState, onFrame) {
    this.onState = onState;
    this.onFrame = onFrame;
    this.serial = 0;
    this.state = { phase: 'off', source: null };
    this.rows = 0;
  }
  status(phase, error = null) {
    this.state = { phase, source: this.source || null, name: this.device?.name || '', error };
    this.onState(this.state);
  }
  receive(view) {
    let row;
    try {
      row = decode(view);
    } catch (e) {
      this.disconnect(e.message);
      return;
    }
    if (!!(row[4] & DEMO) !== (this.source === 'demo')) return this.disconnect('source');
    if (this.last && !delta(this.last, row)) return;
    this.last = row;
    this.lastAt = performance.now();
    this.rows++;
    if (this.state.phase !== 'on') this.status('on');
    if (this.state.phase === 'on') this.onFrame(row);
  }
  demo() {
    this.disconnect();
    this.source = 'demo';
    this.rows = 0;
    let n = 0;
    this.receive(simulatedFrame(n++));
    this.timer = setInterval(() => {
      if (!this.demoPaused) this.receive(simulatedFrame(n++));
    }, 40);
  }
  async connect() {
    this.disconnect();
    this.rows = 0;
    const id = this.serial,
      disabled = capability();
    if (disabled) return this.disconnect(disabled);
    this.source = 'ble';
    this.status('choosing');
    let stage = 'choose';
    const valid = () => this.serial === id;
    try {
      // Called directly from a click handler. No awaits before the chooser.
      const d = await navigator.bluetooth.requestDevice({
        filters: [{ services: [SERVICE] }, { namePrefix: 'AnkleScope' }, { namePrefix: 'AS-R4' }],
        optionalServices: [SERVICE],
      });
      if (!valid()) return;
      this.device = d;
      this.status('connecting');
      this.drop = () => {
        if (valid()) this.disconnect('dropped');
      };
      d.addEventListener('gattserverdisconnected', this.drop);
      this.timeout = setTimeout(() => valid() && this.disconnect('timeout'), 14000);
      stage = 'connect';
      const server = await d.gatt.connect();
      if (!valid()) {
        if (this.device !== d && server.connected) server.disconnect();
        return;
      }
      stage = 'service';
      const service = await server.getPrimaryService(SERVICE);
      if (!valid()) return;
      const c = await service.getCharacteristic(NOTIFY);
      if (!valid()) return;
      if (!(c.properties.notify || c.properties.indicate)) throw Error('notify');
      this.chr = c;
      this.notify = (e) => {
        if (valid()) this.receive(e.target.value);
      };
      c.addEventListener('characteristicvaluechanged', this.notify);
      stage = 'subscribe';
      this.status('waiting');
      await c.startNotifications();
      if (!valid()) return;
      clearTimeout(this.timeout);
      this.lastAt ??= performance.now();
      this.timer = setInterval(() => {
        if (valid() && performance.now() - this.lastAt > (this.rows ? 2200 : 5500))
          this.disconnect(this.rows ? 'stale' : 'empty');
      }, 250);
    } catch (e) {
      if (valid())
        this.disconnect(
          e.name === 'NotFoundError' && stage === 'choose'
            ? 'cancel'
            : ['SecurityError', 'NotAllowedError'].includes(e.name)
              ? 'denied'
              : stage,
        );
    }
  }
  disconnect(error = null) {
    this.serial++;
    this.demoPaused = false;
    clearInterval(this.timer);
    clearTimeout(this.timeout);
    if (this.chr && this.notify) this.chr.removeEventListener('characteristicvaluechanged', this.notify);
    if (this.device && this.drop) this.device.removeEventListener('gattserverdisconnected', this.drop);
    try {
      if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    } catch {}
    this.chr = this.device = this.source = this.lastAt = this.last = null;
    this.status('off', error);
  }
}
