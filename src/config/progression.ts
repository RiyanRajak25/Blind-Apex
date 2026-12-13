import type { StageConfig } from './stages';

export type Medal = 'Gold' | 'Silver' | 'Bronze' | 'None';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCredits: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: 'first-finish',
    title: 'Crossed the Flying Finish',
    description: 'Complete any rally stage.',
    rewardCredits: 350,
  },
  {
    id: 'clean-sweep',
    title: 'Not a Scratch',
    description: 'Finish a stage with under 5% vehicle damage and zero resets.',
    rewardCredits: 600,
  },
  {
    id: 'gold-rush',
    title: 'Works Pace',
    description: 'Earn your first Gold stage medal.',
    rewardCredits: 900,
  },
  {
    id: 'night-owl',
    title: 'Blind into the Dark',
    description: 'Finish a Night stage with high beams active.',
    rewardCredits: 650,
  },
  {
    id: 'coop-sync',
    title: 'Two in the Cabin',
    description: 'Complete a Local Same-Screen Co-op stage.',
    rewardCredits: 700,
  },
  {
    id: 'collector-3',
    title: 'Privateer Paddock',
    description: 'Own 3 or more rally machines in your garage.',
    rewardCredits: 1200,
  },
];

export function medalForTime(stage: StageConfig, totalSec: number): Medal {
  if (totalSec <= stage.goldTime) return 'Gold';
  if (totalSec <= stage.silverTime) return 'Silver';
  if (totalSec <= stage.bronzeTime) return 'Bronze';
  return 'None';
}

export function computeStageCredits(opts: {
  stageLengthM: number;
  penaltySec: number;
  damageFrac: number;
  isPb: boolean;
  isCustom: boolean;
  dnf: boolean;
  medal: Medal;
}): number {
  if (opts.dnf) return 150;
  const distBase = Math.round(300 + (opts.stageLengthM / 1000) * 260);
  const medalBonus =
    opts.medal === 'Gold'
      ? 550
      : opts.medal === 'Silver'
        ? 300
        : opts.medal === 'Bronze'
          ? 140
          : 0;
  const pbBonus = opts.isPb && !opts.isCustom ? 350 : 0;
  const penaltyDeduction = Math.round(opts.penaltySec * 25 + opts.damageFrac * 350);
  return Math.max(180, distBase + medalBonus + pbBonus - penaltyDeduction);
}
