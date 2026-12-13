import type { EngineAudioProfile } from '../config/vehicles';
import { EngineDSP } from './EngineDSP';

export class FoleyAudio {
  ctx: AudioContext | null = null;
  masterBus: GainNode | null = null;
  voiceTarget: GainNode | null = null;
  private engine: EngineDSP | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private gravelGain: GainNode | null = null;
  private gravelFilt: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainOutGain: GainNode | null = null;
  private rainInGain: GainNode | null = null;
  private sprayGain: GainNode | null = null;
  private wiperGain: GainNode | null = null;
  private wiperOsc: OscillatorNode | null = null;

  private userMuted = false;
  private platformMuted = false;
  private masterVol = 1.0;
  private engineVol = 1.0;

  private revDemo: { start: number; profile: EngineAudioProfile } | null = null;

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    const ctx = new AC();
    this.ctx = ctx;

    const bus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 3;
    bus.connect(comp);
    comp.connect(ctx.destination);
    this.masterBus = bus;
    this.voiceTarget = bus;

    // Shared procedural noise & pebble scatter buffer
    const sr = ctx.sampleRate;
    const len = sr * 3;
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * 0.45 + (Math.random() > 0.992 ? (Math.random() * 2 - 1) * 0.85 : 0);
      }
    }
    this.noiseBuf = buf;

    const makeLoop = (type: BiquadFilterType, freq: number, q: number) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = freq;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(fl);
      fl.connect(g);
      g.connect(bus);
      src.start(0, Math.random() * 2);
      return { fl, g };
    };

    const gravel = makeLoop('bandpass', 720, 0.7);
    this.gravelFilt = gravel.fl;
    this.gravelGain = gravel.g;

    const skid = makeLoop('bandpass', 1480, 5.2);
    this.skidGain = skid.g;

    const wind = makeLoop('lowpass', 480, 0.5);
    this.windGain = wind.g;

    const rainOut = makeLoop('bandpass', 2200, 0.45);
    this.rainOutGain = rainOut.g;

    const rainIn = makeLoop('lowpass', 920, 0.8);
    this.rainInGain = rainIn.g;

    const spray = makeLoop('bandpass', 1150, 0.65);
    this.sprayGain = spray.g;

    // Wiper servo motor tone
    this.wiperOsc = ctx.createOscillator();
    this.wiperOsc.type = 'sawtooth';
    this.wiperOsc.frequency.value = 58;
    const wFl = ctx.createBiquadFilter();
    wFl.type = 'lowpass';
    wFl.frequency.value = 220;
    this.wiperGain = ctx.createGain();
    this.wiperGain.gain.value = 0;
    this.wiperOsc.connect(wFl);
    wFl.connect(this.wiperGain);
    this.wiperGain.connect(bus);
    this.wiperOsc.start();

    this.engine = new EngineDSP(ctx, bus);
    this.applyVolume();
  }

  setMute(userMuted: boolean, platformMuted: boolean): void {
    this.userMuted = userMuted;
    this.platformMuted = platformMuted;
    this.applyVolume();
  }

  setLevels(master: number, engine: number): void {
    this.masterVol = master;
    this.engineVol = engine;
    this.applyVolume();
  }

  private applyVolume(): void {
    if (!this.ctx || !this.masterBus) return;
    const muted = this.userMuted || this.platformMuted;
    this.masterBus.gain.setTargetAtTime(muted ? 0 : this.masterVol, this.ctx.currentTime, 0.04);
  }

  triggerRevDemo(profile: EngineAudioProfile): void {
    this.init();
    if (!this.ctx) return;
    this.revDemo = { start: this.ctx.currentTime, profile };
  }

  update(opts: {
    active: boolean;
    paused: boolean;
    rpm: number;
    throttle: number;
    gear: number;
    speed: number;
    slip: number;
    air: boolean;
    offroad: boolean;
    rainAmt: number;
    cockpit: boolean;
    profile: EngineAudioProfile;
    wiperEvent: 0 | 1 | 2;
    wiperDelta: number;
    isTarmac: boolean;
  }): void {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;

    if (this.revDemo && (opts.active || t - this.revDemo.start > 5.2)) {
      if (opts.active) this.revDemo = null;
    }

    if (this.revDemo) {
      const elapsed = t - this.revDemo.start;
      const revBurst =
        (elapsed > 0.25 && elapsed < 0.7) || (elapsed > 1.0 && elapsed < 1.6) || (elapsed > 2.1 && elapsed < 3.4)
          ? 1
          : 0;
      const fakeRpm =
        this.revDemo.profile.idleRpm +
        (this.revDemo.profile.redlineRpm - this.revDemo.profile.idleRpm) *
          (revBurst ? Math.min(1, 0.55 + Math.sin(elapsed * 9) * 0.45) : 0.12);
      this.engine.update({
        active: true,
        rpm: fakeRpm,
        throttle: revBurst,
        gear: 0,
        speed: 0,
        cockpit: opts.cockpit,
        profile: this.revDemo.profile,
        engineVolume: this.engineVol,
      });
      if (elapsed > 5.0) this.revDemo = null;
      return;
    }

    const playEng = opts.active && !opts.paused;
    this.engine.update({
      active: playEng,
      rpm: opts.rpm,
      throttle: opts.throttle,
      gear: opts.gear,
      speed: opts.speed,
      cockpit: opts.cockpit,
      profile: opts.profile,
      engineVolume: this.engineVol,
    });

    const rolling = playEng && !opts.air;
    if (this.gravelGain && this.gravelFilt) {
      const gv = rolling && !opts.isTarmac ? Math.min(0.28, opts.speed * 0.011) * (opts.offroad ? 1.35 : 1) : 0;
      this.gravelGain.gain.setTargetAtTime(gv, t, 0.06);
      this.gravelFilt.frequency.setTargetAtTime(opts.offroad ? 430 : 760, t, 0.08);
    }
    if (this.skidGain) {
      const sk = rolling ? Math.min(0.24, Math.max(0, opts.slip - 1.4) * 0.032) * (opts.isTarmac ? 1.2 : 0.45) : 0;
      this.skidGain.gain.setTargetAtTime(sk, t, 0.05);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(playEng ? Math.min(0.18, opts.speed * opts.speed * 0.00009) : 0, t, 0.08);
    }
    if (this.rainOutGain && this.rainInGain && this.sprayGain) {
      const wet = playEng && opts.rainAmt > 0.05;
      this.rainOutGain.gain.setTargetAtTime(wet ? (opts.cockpit ? 0.08 : 0.34) * opts.rainAmt : 0, t, 0.2);
      this.rainInGain.gain.setTargetAtTime(wet && opts.cockpit ? (0.38 + Math.min(0.22, opts.speed * 0.008)) * opts.rainAmt : 0, t, 0.2);
      this.sprayGain.gain.setTargetAtTime(wet && rolling ? Math.min(0.24, opts.speed * opts.speed * 0.0004) : 0, t, 0.1);
    }
    if (this.wiperGain && this.wiperOsc) {
      const wOn = playEng && Math.abs(opts.wiperDelta) > 0.001;
      this.wiperGain.gain.setTargetAtTime(wOn && opts.cockpit ? 0.03 : 0, t, 0.05);
      if (opts.wiperEvent) this.playKnock(opts.cockpit ? 0.09 : 0.02);
    }
  }

  playKnock(vol = 0.08): void {
    if (!this.ctx || !this.masterBus) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(68, t + 0.06);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g);
    g.connect(this.masterBus);
    o.start(t);
    o.stop(t + 0.09);
  }

  playImpact(strength: number): void {
    if (!this.ctx || !this.masterBus || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const fl = this.ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 260;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(1.1, 0.22 + strength * 0.07), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    src.connect(fl);
    fl.connect(g);
    g.connect(this.masterBus);
    src.start(t, Math.random());
    src.stop(t + 0.36);
  }

  playBeep(freq: number, dur: number): void {
    if (!this.ctx || !this.masterBus) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.masterBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  playClick(): void {
    this.playBeep(1750, 0.025);
  }

  dispose(): void {
    this.engine?.dispose();
    try {
      this.wiperOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}
