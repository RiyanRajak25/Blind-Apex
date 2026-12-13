import type { PacenoteStyle } from '../core/state';
import type { Pacenote } from './generator';

export const GRADE_COLORS = [
  '#d62839', // 0: hairpin (danger crimson)
  '#e85d2a', // 1: acute / sharp
  '#f08c2e', // 2: tight
  '#d9a92e', // 3: medium
  '#6fa65a', // 4: fast
  '#2f9688', // 5: easy
  '#3c78b5', // 6: slight
] as const;

export const CASUAL_GRADES = [
  'hairpin',
  'sharp',
  'tight',
  'medium',
  'fast',
  'easy',
  'slight',
] as const;

export function noteColor(n: Pacenote): string {
  return n.kind === 'corner' ? GRADE_COLORS[n.grade] ?? '#3c78b5' : '#8b6ce8';
}

export interface FormattedNote {
  /** Compact HUD badge text, e.g. "L3" or "HP R" */
  badge: string;
  /** Screen subtitle text */
  display: string;
  /** Spoken phrase tokens aligned to audio atlas & TTS */
  spoken: string;
  /** Hazard accent color */
  color: string;
}

const BUCKETS = [20, 30, 40, 50, 60, 70, 80, 100, 120, 150, 180, 200, 250, 300, 350, 400, 500];

export function snapDistance(meters: number): number {
  if (meters < 20) return 20;
  let best = BUCKETS[0];
  let bestD = Infinity;
  for (const b of BUCKETS) {
    const d = Math.abs(meters - b);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function formatPacenote(
  note: Pacenote,
  style: PacenoteStyle,
  opts: { includeGap?: boolean; next?: Pacenote | null; isChained?: boolean } = {},
): FormattedNote {
  if (note.kind === 'finish') {
    return {
      badge: 'FIN',
      display: 'Flying finish ahead',
      spoken: 'finish',
      color: '#ff6b1a',
    };
  }
  if (note.kind === 'jump') {
    return {
      badge: 'JMP',
      display: 'Caution, jump',
      spoken: note.caution ? 'caution, jump' : 'jump',
      color: '#8b6ce8',
    };
  }
  if (note.kind === 'crest') {
    return {
      badge: 'CRS',
      display: 'Over crest',
      spoken: 'over crest',
      color: '#8b6ce8',
    };
  }

  const sideWord = note.dir < 0 ? 'left' : 'right';
  const sideLetter = note.dir < 0 ? 'L' : 'R';

  if (style === 'casual') {
    const sev = CASUAL_GRADES[note.grade] ?? 'medium';
    const prefix = opts.isChained ? 'then ' : '';
    const parts: string[] = [`${prefix}${sev} ${sideWord}`];
    if (note.long) parts.push('long one');
    if (note.tightens) parts.push('gets tighter');
    else if (note.opens) parts.push('opens up');
    if (note.overCrest) parts.push('over the crest');
    const spoken = parts.join(', ');
    return {
      badge: `${sideLetter}${note.grade === 0 ? 'HP' : note.grade}`,
      display: parts.map((p, idx) => (idx === 0 ? cap(p) : p)).join(' · '),
      spoken,
      color: noteColor(note),
    };
  }

  // Realistic pace note style
  const gradeLabel = note.grade === 0 ? 'hairpin' : String(note.grade);
  const badge = note.grade === 0 ? `HP ${sideLetter}` : `${sideLetter}${note.grade}`;
  const parts: string[] = [`${sideWord} ${gradeLabel}`];
  if (note.long) parts.push('long');
  if (note.tightens) parts.push('tightens');
  else if (note.opens) parts.push('opens');
  if (note.overCrest) parts.push('over crest');

  let tailSpoken = '';
  let tailDisplay = '';
  if (opts.includeGap && opts.next) {
    if (note.into) {
      tailSpoken = ', into';
      tailDisplay = ' -> into';
    } else if (note.gap >= 25) {
      const snapped = snapDistance(note.gap);
      tailSpoken = opts.next.kind === 'finish' ? `, ${snapped} to finish` : `, ${snapped}`;
      tailDisplay = opts.next.kind === 'finish' ? ` · ${snapped}m to finish` : ` · ${snapped}m`;
    }
  }

  const display = cap(parts.join(', ')) + tailDisplay;
  return {
    badge,
    display,
    spoken: (note.caution ? 'caution, ' : '') + parts.join(', ') + tailSpoken,
    color: noteColor(note),
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
