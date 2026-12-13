import { clamp, lerp, wrapAngle } from '../core/math';

export interface ReplaySample {
  t: number;
  s: number;
  x: number;
  y: number;
  z: number;
  h: number;
  u: number;
  steer: number;
  pitch: number;
  roll: number;
  rpm: number;
  gear: number;
  thr: number;
  brk: number;
  hb: number;
}

/** Compact 6-tuple frame saved to localStorage ghosts matching career tests */
export type CompactGhostFrame = [number, number, number, number, number, number];

export class RunRecorder {
  private samples: ReplaySample[] = [];
  private lastSampleAt = -1;
  private readonly interval = 1 / 60;

  clear(): void {
    this.samples.length = 0;
    this.lastSampleAt = -1;
  }

  get count(): number {
    return this.samples.length;
  }

  get duration(): number {
    return this.samples.length ? this.samples[this.samples.length - 1].t : 0;
  }

  record(sample: ReplaySample): void {
    if (sample.t - this.lastSampleAt < this.interval && this.samples.length > 0) return;
    if (this.samples.length >= 60 * 60 * 15) return; // Cap 15 min max
    this.lastSampleAt = sample.t;
    this.samples.push(sample);
  }

  sampleAt(timeSec: number): ReplaySample | null {
    const n = this.samples.length;
    if (!n) return null;
    if (timeSec <= this.samples[0].t) return this.samples[0];
    if (timeSec >= this.samples[n - 1].t) return this.samples[n - 1];

    // Binary search for bracketing frames
    let lo = 0;
    let hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].t <= timeSec) lo = mid;
      else hi = mid;
    }
    const a = this.samples[lo];
    const b = this.samples[hi];
    const span = b.t - a.t;
    const f = span > 1e-5 ? clamp((timeSec - a.t) / span, 0, 1) : 0;
    const dh = wrapAngle(b.h - a.h);
    return {
      t: timeSec,
      s: lerp(a.s, b.s, f),
      x: lerp(a.x, b.x, f),
      y: lerp(a.y, b.y, f),
      z: lerp(a.z, b.z, f),
      h: a.h + dh * f,
      u: lerp(a.u, b.u, f),
      steer: lerp(a.steer, b.steer, f),
      pitch: lerp(a.pitch, b.pitch, f),
      roll: lerp(a.roll, b.roll, f),
      rpm: lerp(a.rpm, b.rpm, f),
      gear: f < 0.5 ? a.gear : b.gear,
      thr: lerp(a.thr, b.thr, f),
      brk: lerp(a.brk, b.brk, f),
      hb: f < 0.5 ? a.hb : b.hb,
    };
  }

  toGhostFrames(): CompactGhostFrame[] {
    return this.samples.map((p) => [
      p.t,
      p.s,
      p.x,
      p.y,
      p.z,
      p.h,
    ]);
  }
}
