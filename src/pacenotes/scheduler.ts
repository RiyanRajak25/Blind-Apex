import type { PacenoteTiming, Surface } from '../core/state';
import type { VehicleConfig } from '../config/vehicles';
import type { Pacenote } from './generator';
import { formatPacenote, type FormattedNote } from './formatter';
import type { PacenoteStyle } from '../core/state';

/** Safe corner target speed (m/s) given corner radius, grip, surface & downforce */
export function callCapSpeed(
  note: Pacenote,
  car: VehicleConfig,
  surface: Surface,
  isWet: boolean,
): number {
  if (note.kind === 'finish') return 999;
  if (note.kind === 'jump') return 36;
  if (note.kind === 'crest') return 42;
  const surfGrip = surface === 'tarmac' ? 1.18 : surface === 'gravel' ? 0.96 : 0.9;
  const wetMul = isWet ? (surface === 'tarmac' ? 0.84 : 0.88) : 1.0;
  const latAccel = 10.6 * car.grip * surfGrip * wetMul * (1 + car.downforce * 0.25);
  return Math.min(car.topSpeedKmh / 3.6, Math.sqrt(latAccel * Math.max(8, note.minRadius)));
}

/** Lead time in seconds ahead of braking point / entry */
function leadSecondsFor(timing: PacenoteTiming): { lead: number; brakeShare: number } {
  if (timing === 'earlier') return { lead: 4.0, brakeShare: 1.0 };
  if (timing === 'later') return { lead: 0.85, brakeShare: 0.4 };
  return { lead: 2.5, brakeShare: 1.0 };
}

export interface CalloutEvent {
  note: Pacenote;
  formatted: FormattedNote;
  urgency: 0 | 1 | 2; // 0 calm, 1 urgent, 2 alarmed warning
}

export class PacenoteScheduler {
  private nextIdx = 0;
  private lastWarnAt = -10;

  constructor(private readonly notes: Pacenote[]) {}

  resetAt(s: number): void {
    this.nextIdx = 0;
    while (this.nextIdx < this.notes.length - 1 && this.notes[this.nextIdx].s < s + 6) {
      this.nextIdx++;
    }
    this.lastWarnAt = -10;
  }

  get currentIndex(): number {
    return this.nextIdx;
  }

  peekNext(): Pacenote | null {
    return this.notes[this.nextIdx] ?? null;
  }

  update(opts: {
    s: number;
    speed: number;
    time: number;
    car: VehicleConfig;
    surface: Surface;
    isWet: boolean;
    style: PacenoteStyle;
    timing: PacenoteTiming;
  }): CalloutEvent | null {
    const n = this.notes[this.nextIdx];
    if (!n) return null;

    const { lead, brakeShare } = leadSecondsFor(opts.timing);
    const v = Math.max(8, opts.speed);
    const cap = callCapSpeed(n, opts.car, opts.surface, opts.isWet);
    const brakeDecel = 9.5 * opts.car.brakes * (opts.isWet ? 0.82 : 1.0);
    const brakeDist =
      v > cap ? ((v * v - cap * cap) / (2 * 0.85 * brakeDecel)) * brakeShare : 0;
    const triggerDist = v * lead + brakeDist;

    // Alarmed urgent alert if approaching sharp corner dramatically above cap
    if (
      n.kind === 'corner' &&
      n.grade <= 2 &&
      n.s - opts.s > 8 &&
      n.s - opts.s < brakeDist * 1.05 &&
      opts.speed > cap * 1.42 &&
      opts.time - this.lastWarnAt > 2.4
    ) {
      this.lastWarnAt = opts.time;
      return {
        note: n,
        formatted: {
          badge: 'BRAKE!',
          display: 'BRAKE! Tight ahead',
          spoken: 'brake, brake!',
          color: '#ff2b2b',
        },
        urgency: 2,
      };
    }

    if (opts.s + triggerDist >= n.s) {
      const next = this.notes[this.nextIdx + 1] ?? null;
      const urgency: 0 | 1 | 2 =
        n.grade <= 1 && opts.speed > cap * 1.15 ? 1 : 0;

      // Chain next corner into casual or into calls if tight gap & not Later mode
      let chained = false;
      if (opts.timing !== 'later' && next && n.into) {
        chained = true;
      }

      const formatted = formatPacenote(n, opts.style, {
        includeGap: opts.timing !== 'later' && !chained,
        next,
        isChained: false,
      });

      this.nextIdx++;
      if (chained && next) {
        const fmt2 = formatPacenote(next, opts.style, {
          includeGap: true,
          next: this.notes[this.nextIdx + 1] ?? null,
          isChained: opts.style === 'casual',
        });
        this.nextIdx++;
        return {
          note: n,
          formatted: {
            badge: `${formatted.badge} -> ${fmt2.badge}`,
            display: `${formatted.display} · ${fmt2.display}`,
            spoken: `${formatted.spoken}, ${fmt2.spoken}`,
            color: formatted.color,
          },
          urgency,
        };
      }

      return { note: n, formatted, urgency };
    }

    return null;
  }
}
