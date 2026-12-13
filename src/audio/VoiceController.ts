import callsUrl from '../voice-assets/calls.wav?url';
import { cues } from '../voice-assets/cues';
import type { FoleyAudio } from './FoleyAudio';

export class VoiceController {
  private buffer: AudioBuffer | null = null;
  private loading = false;
  private compressor: DynamicsCompressorNode | null = null;
  private voiceGain: GainNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private speechQueue: { tokens: string[]; raw: string }[] = [];
  private isSpeaking = false;

  load(foley: FoleyAudio): void {
    const ctx = foley.ctx;
    if (!ctx || this.buffer || this.loading) return;
    this.loading = true;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 120;
    const cp = ctx.createDynamicsCompressor();
    cp.threshold.value = -18;
    cp.ratio.value = 3.5;
    cp.attack.value = 0.004;
    cp.release.value = 0.14;
    const g = ctx.createGain();
    g.gain.value = 1.45;
    hp.connect(cp);
    cp.connect(g);
    if (foley.voiceTarget) g.connect(foley.voiceTarget);
    this.compressor = cp;
    this.voiceGain = g;

    fetch(callsUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((ab) => ctx.decodeAudioData(ab))
      .then((decoded) => {
        this.buffer = decoded;
        this.loading = false;
      })
      .catch(() => {
        this.loading = false;
      });
  }

  say(spoken: string, foley: FoleyAudio, enabled: boolean, urgent = false): void {
    if (!enabled || !spoken) return;
    this.load(foley);

    if (this.buffer && foley.ctx && this.voiceGain) {
      const tokens = this.tokenize(spoken);
      if (tokens.length) {
        if (urgent || this.speechQueue.length >= 2) {
          this.stop();
        }
        this.speechQueue.push({ tokens, raw: spoken });
        if (!this.isSpeaking) {
          this.playNext(foley.ctx);
        }
        return;
      }
    }

    // Fallback Web Speech API if offline decoded atlas not ready
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (urgent) window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(spoken);
        u.rate = urgent ? 1.38 : 1.26;
        window.speechSynthesis.speak(u);
      } catch {
        // Ignore blocked speech synthesis
      }
    }
  }

  private playNext(ctx: AudioContext): void {
    const next = this.speechQueue.shift();
    if (!next || !this.buffer || !this.voiceGain) {
      this.isSpeaking = false;
      return;
    }
    this.isSpeaking = true;
    let t = ctx.currentTime + 0.015;
    const srcs: AudioBufferSourceNode[] = [];
    for (const tok of next.tokens) {
      const range = cues[tok];
      if (!range) continue;
      const [start, dur] = range;
      const src = ctx.createBufferSource();
      src.buffer = this.buffer;
      src.connect(this.voiceGain);
      src.start(t, start, dur);
      srcs.push(src);
      t += Math.max(0.18, dur - 0.035);
    }
    if (!srcs.length) {
      this.isSpeaking = false;
      return;
    }
    this.activeSources = srcs;
    srcs[srcs.length - 1].onended = () => {
      if (this.activeSources !== srcs) return;
      this.activeSources = [];
      if (this.speechQueue.length) {
        setTimeout(() => this.playNext(ctx), 90);
      } else {
        this.isSpeaking = false;
      }
    };
  }

  private tokenize(spoken: string): string[] {
    const numMap: Record<string, string> = {
      '1': 'one',
      '2': 'two',
      '3': 'three',
      '4': 'four',
      '5': 'five',
      '6': 'six',
      '20': 'twenty',
      '30': 'thirty',
      '40': 'forty',
      '50': 'fifty',
      '60': 'sixty',
      '70': 'seventy',
      '80': 'eighty',
      '90': 'ninety',
      '100': 'hundred',
      '120': 'one twenty',
      '150': 'one fifty',
      '180': 'one eighty',
      '200': 'two hundred',
      '250': 'two fifty',
      '300': 'three hundred',
      '350': 'three fifty',
      '400': 'four hundred',
      '500': 'five hundred',
    };
    const out: string[] = [];
    const cleaned = spoken
      .toLowerCase()
      .replace(/brake,?\s*brake!*/g, 'brake brake')
      .replace(/brake!*/g, 'brake')
      .replace(/to finish/g, 'to finish');

    for (const part of cleaned.split(',').map((s) => s.trim())) {
      if (!part) continue;
      if (cues[part]) {
        out.push(part);
        continue;
      }
      for (const word of part.split(/\s+/)) {
        const mapped = numMap[word] ?? word;
        if (cues[mapped]) out.push(mapped);
      }
    }
    return out;
  }

  stop(): void {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // Ignore
      }
    }
    this.activeSources = [];
    this.speechQueue = [];
    this.isSpeaking = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    void this.compressor;
  }
}
