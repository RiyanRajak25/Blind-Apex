import type { VehicleConfig, WheelRimType } from './vehicles';

export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'pearl';
export type LiveryStyle =
  | 'none'
  | 'stripes'
  | 'band'
  | 'split'
  | 'slash'
  | 'swoosh'
  | 'twin'
  | 'roof'
  | 'raid'
  | 'classic';

export interface VehicleLook {
  paint: string;
  finish: PaintFinish;
  livery: LiveryStyle;
  liveryColor1: string;
  liveryColor2: string;
  number: string;
  rimColor: string;
  lamps: 'white' | 'yellow';
  cageColor: string;
  seatColor: string;
  bolsterColor: string;
  suitColor: string;
  wheelRim: WheelRimType;
}

export const PAINT_SWATCHES: readonly string[] = [
  '#f0be2a', '#ffffff', '#e8e2d0', '#b4bcc2', '#4c5258', '#17191d', '#d93829', '#7b1925',
  '#eb578e', '#f26b21', '#9c6638', '#d9b54a', '#2b9348', '#8ac926', '#165b33', '#99d5c9',
  '#1b7a78', '#7ac7e8', '#1f5ea8', '#23429c', '#182246', '#6b3fa0',
];

export const RIM_SWATCHES: readonly { id: string; name: string; hex: string }[] = [
  { id: 'silver', name: 'Alloy Silver', hex: '#d9dde2' },
  { id: 'gold', name: 'Works Gold', hex: '#d4ab48' },
  { id: 'bronze', name: 'Matte Bronze', hex: '#8b6a48' },
  { id: 'white', name: 'Tarmac White', hex: '#f2f3f5' },
  { id: 'charcoal', name: 'Satin Gunmetal', hex: '#343940' },
  { id: 'black', name: 'Rally Black', hex: '#181a1d' },
  { id: 'orange', name: 'Safety Orange', hex: '#f26b21' },
];

export const FINISH_DEFS: Record<PaintFinish, { label: string; roughness: number; metalness: number; env: number; cost: number }> = {
  gloss: { label: 'Gloss', roughness: 0.18, metalness: 0.12, env: 0.78, cost: 0 },
  metallic: { label: 'Metallic', roughness: 0.22, metalness: 0.72, env: 1.0, cost: 450 },
  matte: { label: 'Matte', roughness: 0.68, metalness: 0.08, env: 0.48, cost: 450 },
  pearl: { label: 'Satin Pearl', roughness: 0.26, metalness: 0.45, env: 0.92, cost: 650 },
};

export const LIVERY_DEFS: readonly { id: LiveryStyle; label: string; cost: number }[] = [
  { id: 'none', label: 'Clean', cost: 0 },
  { id: 'stripes', label: 'Twin Center', cost: 350 },
  { id: 'band', label: 'Works Band', cost: 450 },
  { id: 'split', label: 'Two-Tone Lower', cost: 500 },
  { id: 'slash', label: 'Factory Slash', cost: 550 },
  { id: 'swoosh', label: 'Aero Swoosh', cost: 600 },
  { id: 'twin', label: 'Pinstripe Duo', cost: 450 },
  { id: 'roof', label: 'Roof Contrast', cost: 300 },
];

export const PAINT_COST = 400;
export const NUMBER_COST = 200;
export const RIM_COST = 350;
export const LAMP_COST = 300;
export const INTERIOR_COST = 350;

export function defaultLookForVehicle(v: VehicleConfig): VehicleLook {
  return {
    paint: v.defaultPaint,
    finish: v.id === 'karst-raid' ? 'matte' : v.id === 'mica-x' ? 'metallic' : 'gloss',
    livery: (v.defaultLivery as LiveryStyle) || 'none',
    liveryColor1: v.defaultAccent,
    liveryColor2: '#ffffff',
    number: v.defaultNumber,
    rimColor: v.defaultRim,
    lamps: v.pods >= 2 && (v.body === 'retro' || v.body === 'coupe') ? 'yellow' : 'white',
    cageColor: v.defaultCageColor,
    seatColor: v.defaultSeatColor,
    bolsterColor: v.defaultBolsterColor,
    suitColor: v.defaultSuitColor,
    wheelRim: v.wheelRim,
  };
}
