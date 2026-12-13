import type { EngineAudioProfile } from '../config/vehicles';

const WORKLET_CODE = `
class EngineDSPProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.noiseSeed = 123456;
    this.combBuf = new Float32Array(2048);
    this.combIdx = 0;
    this.comb2Buf = new Float32Array(2048);
    this.comb2Idx = 0;
    this.lpVal = 0;
    this.whinePhase = 0;
    this.turboSpool = 0;
    this.popEnv = 0;
    this.prevThr = 0;
    this.params = {
      rpm: 1150, thr: 0, gear: 1, spd: 0, ck: 1, on: 0,
      cylinders: 4, pitchScale: 1, headerSpread: 0.0025,
      combFreq: 145, turboBoost: 0.35, gearWhine: 0.35, antilag: 0
    };
    this.port.onmessage = (e) => {
      if (e.data) Object.assign(this.params, e.data);
    };
  }
  rand() {
    this.noiseSeed = (this.noiseSeed * 1664525 + 1013904223) | 0;
    return ((this.noiseSeed >>> 0) / 4294967296) * 2 - 1;
  }
  process(_inputs, outputs) {
    const out = outputs[0][0];
    if (!out) return true;
    const P = this.params;
    if (!P.on) {
      out.fill(0);
      return true;
    }
    const sr = sampleRate;
    const fund = Math.max(18, (P.rpm / 60) * 0.5 * P.pitchScale);
    const cyls = Math.max(2, P.cylinders | 0);
    const delaySamples = Math.max(4, Math.min(2000, Math.round(sr / Math.max(40, P.combFreq))));
    const delay2 = Math.max(4, Math.min(2000, Math.round(delaySamples * 0.63)));

    const thr = P.thr;
    if (this.prevThr > 0.45 && thr < 0.12) {
      this.popEnv = Math.min(1, P.turboBoost + (P.antilag ? 0.55 : 0.1));
    }
    this.prevThr = thr;

    const targetSpool = Math.min(1, (P.rpm / 7500) * (0.25 + thr * 0.85)) * P.turboBoost;

    for (let i = 0; i < out.length; i++) {
      this.phase += fund / sr;
      if (this.phase >= 1) this.phase -= 1;

      this.turboSpool += (targetSpool - this.turboSpool) * 0.0004;
      this.popEnv *= 0.9994;

      // Multi-cylinder uneven firing train
      let fireSum = 0;
      for (let c = 0; c < cyls; c++) {
        const offset = c / cyls + (c % 2 === 1 ? P.headerSpread * 12 : 0);
        const ph = (this.phase + offset) % 1;
        const pulse = Math.exp(-ph * 9.5) * Math.sin(ph * 18.0);
        fireSum += pulse;
      }
      fireSum /= cyls * 0.48;

      // Exhaust sub-growl + comb resonators
      const sub = Math.sin(this.phase * Math.PI * 2) * 0.35 + Math.sin(this.phase * Math.PI * 4) * 0.22;
      const raw = (fireSum * (0.65 + thr * 0.55) + sub) * 0.72;

      const rdIdx = (this.combIdx - delaySamples + 2048) & 2047;
      const combOut = raw + this.combBuf[rdIdx] * 0.46;
      this.combBuf[this.combIdx] = Math.tanh(combOut * 0.9);
      this.combIdx = (this.combIdx + 1) & 2047;

      const rd2 = (this.comb2Idx - delay2 + 2048) & 2047;
      const c2 = combOut * 0.75 + this.comb2Buf[rd2] * 0.34;
      this.comb2Buf[this.comb2Idx] = c2;
      this.comb2Idx = (this.comb2Idx + 1) & 2047;

      // Straight-cut rally dogbox transmission whine
      this.whinePhase += (Math.abs(P.spd) * 42 + P.rpm * 0.08) / sr;
      if (this.whinePhase >= 1) this.whinePhase -= 1;
      const whine = Math.sin(this.whinePhase * Math.PI * 2) * P.gearWhine * Math.min(1, Math.abs(P.spd) / 35) * (P.ck ? 0.14 : 0.03);

      // Turbo compressor whistle + antilag overrun crackles
      const turbo = Math.sin(this.phase * 140) * this.turboSpool * 0.055;
      const crackle = (this.popEnv > 0.08 && Math.abs(this.rand()) > 0.965) ? this.rand() * this.popEnv * 0.65 : 0;

      let sample = (c2 * 0.55 + this.rand() * (0.04 + thr * 0.05) + whine + turbo + crackle);
      // Cabin interior muffles highs realistically while boosting mid growl & gear whine
      const cut = P.ck ? (0.14 + thr * 0.18) : (0.38 + thr * 0.28);
      this.lpVal += (sample - this.lpVal) * cut;
      out[i] = Math.tanh(this.lpVal * 1.15) * 0.36;
    }
    return true;
  }
}
registerProcessor('engine-dsp', EngineDSPProcessor);
`;

export class EngineDSP {
  private node: AudioWorkletNode | null = null;
  private fbOsc1: OscillatorNode | null = null;
  private fbOsc2: OscillatorNode | null = null;
  private fbFilter: BiquadFilterNode | null = null;
  private fbGain: GainNode | null = null;
  readonly outputGain: GainNode;
  private workletReady = false;

  constructor(private readonly ctx: AudioContext, destination: AudioNode) {
    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = 1.0;
    this.outputGain.connect(destination);

    this.initFallback();
    void this.initWorklet();
  }

  private initFallback(): void {
    this.fbOsc1 = this.ctx.createOscillator();
    this.fbOsc2 = this.ctx.createOscillator();
    this.fbOsc1.type = 'sawtooth';
    this.fbOsc2.type = 'triangle';
    this.fbFilter = this.ctx.createBiquadFilter();
    this.fbFilter.type = 'lowpass';
    this.fbFilter.frequency.value = 360;
    this.fbGain = this.ctx.createGain();
    this.fbGain.gain.value = 0;

    this.fbOsc1.connect(this.fbFilter);
    this.fbOsc2.connect(this.fbFilter);
    this.fbFilter.connect(this.fbGain);
    this.fbGain.connect(this.outputGain);
    this.fbOsc1.start();
    this.fbOsc2.start();
  }

  private async initWorklet(): Promise<void> {
    if (!this.ctx.audioWorklet || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
    try {
      const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      await this.ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      this.node = new AudioWorkletNode(this.ctx, 'engine-dsp');
      this.node.connect(this.outputGain);
      this.workletReady = true;
      if (this.fbGain) this.fbGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    } catch {
      this.workletReady = false;
    }
  }

  update(opts: {
    active: boolean;
    rpm: number;
    throttle: number;
    gear: number;
    speed: number;
    cockpit: boolean;
    profile: EngineAudioProfile;
    engineVolume: number;
  }): void {
    const t = this.ctx.currentTime;
    this.outputGain.gain.setTargetAtTime(opts.active ? opts.engineVolume : 0, t, 0.04);

    if (this.workletReady && this.node) {
      this.node.port.postMessage({
        on: opts.active ? 1 : 0,
        rpm: opts.rpm,
        thr: opts.throttle,
        gear: opts.gear,
        spd: opts.speed,
        ck: opts.cockpit ? 1 : 0,
        cylinders: opts.profile.cylinders,
        pitchScale: opts.profile.pitchScale,
        headerSpread: opts.profile.headerSpread,
        combFreq: opts.profile.combFreq,
        turboBoost: opts.profile.turboBoost,
        gearWhine: opts.profile.gearWhine,
        antilag: opts.profile.antilag ? 1 : 0,
      });
    } else if (this.fbOsc1 && this.fbOsc2 && this.fbFilter && this.fbGain) {
      const f = Math.max(24, (opts.rpm / 30) * opts.profile.pitchScale);
      this.fbOsc1.frequency.setTargetAtTime(f, t, 0.03);
      this.fbOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
      this.fbFilter.frequency.setTargetAtTime(
        (opts.cockpit ? 240 : 420) + opts.rpm * 0.16 + opts.throttle * 700,
        t,
        0.04,
      );
      this.fbGain.gain.setTargetAtTime(opts.active ? 0.09 + opts.throttle * 0.12 : 0, t, 0.05);
    }
  }

  dispose(): void {
    try {
      this.node?.disconnect();
      this.fbOsc1?.stop();
      this.fbOsc2?.stop();
      this.outputGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  }
}
