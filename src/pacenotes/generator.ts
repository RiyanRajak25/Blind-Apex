import type { RoadData } from '../procedural/roadQuery';
import { DS } from '../procedural/roadGenerator';

export type CornerDirection = -1 | 1 | 0; // -1 = left, +1 = right, 0 = none
export type NoteKind = 'corner' | 'crest' | 'jump' | 'finish';

export interface Pacenote {
  id: number;
  s: number;
  e: number;
  kind: NoteKind;
  dir: CornerDirection;
  /** 0 = hairpin .. 6 = flat-out slight bend */
  grade: number;
  minRadius: number;
  tightens?: boolean;
  opens?: boolean;
  long?: boolean;
  overCrest?: boolean;
  caution?: boolean;
  /** Distance from end of this event to start of next event (meters) */
  gap: number;
  /** Linked directly via 'into' (< ~14 m gap) */
  into?: boolean;
}

export function gradeFromRadius(radius: number): number {
  if (radius <= 13) return 0; // hairpin
  if (radius <= 20) return 1;
  if (radius <= 29) return 2;
  if (radius <= 44) return 3;
  if (radius <= 66) return 4;
  if (radius <= 102) return 5;
  return 6;
}

export function extractPacenotes(road: RoadData): Pacenote[] {
  const N = road.N;
  const K_THRESH = 0.0062; // ~161 m radius threshold
  const raw: Omit<Pacenote, 'id' | 'gap'>[] = [];

  let i = Math.max(0, Math.round((road.startS + 10) / DS));
  const endLimit = Math.min(N - 2, Math.round((road.finishS - 8) / DS));

  while (i < endLimit) {
    const k = road.ks[i];
    if (Math.abs(k) < K_THRESH) {
      i++;
      continue;
    }
    const dir: CornerDirection = k > 0 ? 1 : -1;
    const startIdx = i;
    let peakK = Math.abs(k);
    let entryPeak = Math.abs(k);
    let exitPeak = 0;

    while (i < endLimit && road.ks[i] * dir >= K_THRESH * 0.72) {
      const ak = Math.abs(road.ks[i]);
      if (ak > peakK) peakK = ak;
      i++;
    }
    const endIdx = i - 1;
    const s = startIdx * DS;
    const e = endIdx * DS;
    if (e - s < 8) continue;

    // Inspect first 40% vs last 40% to tag tightens / opens
    const span = Math.max(1, endIdx - startIdx);
    const fEnd = startIdx + Math.max(1, Math.floor(span * 0.38));
    const sStart = endIdx - Math.max(1, Math.floor(span * 0.38));
    entryPeak = 0;
    for (let j = startIdx; j <= fEnd; j++) entryPeak = Math.max(entryPeak, Math.abs(road.ks[j]));
    for (let j = sStart; j <= endIdx; j++) exitPeak = Math.max(exitPeak, Math.abs(road.ks[j]));

    const minR = 1 / Math.max(peakK, 1e-4);
    const grade = gradeFromRadius(minR);
    const overCrest = road.crests.some((cr) => cr.e >= s - 10 && cr.s <= e + 8);
    const tightens = exitPeak > entryPeak * 1.28 && grade <= 4;
    const opens = entryPeak > exitPeak * 1.28 && grade <= 4;
    const long = e - s > (grade <= 2 ? 55 : 85);

    raw.push({
      s,
      e,
      kind: 'corner',
      dir,
      grade,
      minRadius: minR,
      tightens,
      opens,
      long,
      overCrest,
      caution: grade <= 1 && (overCrest || tightens),
    });
  }

  // Merge standalone jumps and crests that sit outside corners
  for (const j of road.jumps) {
    const overlap = raw.some((c) => j.e >= c.s - 8 && j.s <= c.e + 8);
    if (!overlap) {
      raw.push({
        s: j.s,
        e: j.e,
        kind: 'jump',
        dir: 0,
        grade: 4,
        minRadius: 999,
        caution: true,
      });
    }
  }

  for (const cr of road.crests) {
    const overlap = raw.some((c) => cr.e >= c.s - 12 && cr.s <= c.e + 12);
    if (!overlap) {
      raw.push({
        s: cr.s,
        e: cr.e,
        kind: 'crest',
        dir: 0,
        grade: 5,
        minRadius: 999,
      });
    }
  }

  raw.sort((a, b) => a.s - b.s);
  raw.push({
    s: road.finishS,
    e: road.finishS,
    kind: 'finish',
    dir: 0,
    grade: 6,
    minRadius: 999,
  });

  return raw.map((item, idx) => {
    const next = raw[idx + 1];
    const gap = next ? Math.max(0, Math.round((next.s - item.e) / 10) * 10) : 0;
    const into = !!next && next.kind === 'corner' && item.kind === 'corner' && next.s - item.e < 16;
    return {
      ...item,
      id: idx,
      gap,
      into,
    };
  });
}
