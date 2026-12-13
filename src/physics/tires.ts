import type { Surface, Weather } from '../core/state';
import { clamp, lerp } from '../core/math';

export function computeOffroadBlend(absOffset: number, roadHalfWidth: number): number {
  const t = clamp((absOffset - (roadHalfWidth - 0.15)) / 1.0, 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeSurfaceGrip(
  surface: Surface,
  weather: Weather,
  offroadAmount: number,
  inPuddle: boolean,
): { grip: number; rollDrag: number; looseRough: number } {
  let base = surface === 'tarmac' ? 1.18 : surface === 'gravel' ? 0.88 : 0.83;
  let rollDrag = surface === 'tarmac' ? 0.015 : surface === 'gravel' ? 0.032 : 0.038;
  let looseRough = surface === 'tarmac' ? 0.08 : surface === 'gravel' ? 0.45 : 0.55;
  const edgeBlend = clamp(offroadAmount, 0, 1);

  if (weather === 'rain') {
    base *= surface === 'tarmac' ? 0.86 : 0.89;
    rollDrag += 0.006;
  } else if (weather === 'heavy rain') {
    base *= surface === 'tarmac' ? 0.77 : 0.82;
    rollDrag += 0.014;
  } else if (weather === 'fog' || weather === 'night') {
    base *= 0.96; // slightly cool/damp grip
  }

  base = lerp(base, base * 0.66, edgeBlend);
  rollDrag = lerp(rollDrag, 0.085, edgeBlend);
  looseRough = lerp(looseRough, 0.92, edgeBlend);

  if (inPuddle) {
    base *= 0.78;
    rollDrag += 0.035;
  }

  return { grip: base, rollDrag, looseRough };
}

/** Smooth Pacejka Magic-Formula-inspired normalized lateral force (-1..1) */
export function pacejkaNormalized(slipRad: number, stiffnessB: number): number {
  const peakShapeC = 1.38;
  return Math.sin(peakShapeC * Math.atan(stiffnessB * slipRad));
}
