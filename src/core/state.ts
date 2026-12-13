export type GamePhase =
  | 'boot'
  | 'menu'
  | 'mode'
  | 'lobby'
  | 'garage'
  | 'settings'
  | 'howto'
  | 'loading'
  | 'countdown'
  | 'racing'
  | 'paused'
  | 'results'
  | 'replay';

export type GameMode = 'solo' | 'coop';
export type QualityTier = 'performance' | 'enhanced';
export type CameraMode = 'cockpit' | 'hood' | 'bumper' | 'chase';
export type ReplayCameraMode = 'chase' | 'cockpit' | 'roadside' | 'helicopter';
export type HandbrakeStyle = 'classic' | 'fullspin';
export type PacenoteStyle = 'casual' | 'realistic';
export type PacenoteTiming = 'earlier' | 'normal' | 'later';

export type Surface = 'gravel' | 'tarmac' | 'dirt';
export type Weather =
  | 'clear'
  | 'overcast'
  | 'fog'
  | 'rain'
  | 'heavy rain'
  | 'sunset'
  | 'night';
export type Biome =
  | 'forest'
  | 'country'
  | 'woodland'
  | 'mountain'
  | 'redwood'
  | 'alpine';
export type CornerMix = 'flowing' | 'mixed' | 'technical' | 'hairpins';

export interface GameSettings {
  // Camera
  camMode: CameraMode;
  accelPushBack: number;
  brakePushForward: number;
  camShake: boolean;
  fov: number;
  speedWiden: boolean;
  lookIntoCorners: boolean;
  recordReplays: boolean;
  // Controls
  steerSensitivity: number;
  handbrakeStyle: HandbrakeStyle;
  manualShifting: boolean;
  steeringAssist: boolean;
  // Graphics & Optimization
  qualityTier: QualityTier;
  qualityLevel: number; // 0..4 (Very Low .. Ultra)
  autoQuality: boolean;
  targetFps: number;
  alwaysFullRes: boolean;
  enhanceColors: boolean;
  showFps: boolean;
  shadows: boolean;
  grassDensity: number; // 0..2
  puddles: boolean;
  wipers: boolean;
  // Audio
  soundEnabled: boolean;
  masterVolume: number;
  engineVolume: number;
  // Co-driver
  spokenCallouts: boolean;
  noteStyle: PacenoteStyle;
  noteTiming: PacenoteTiming;
  calloutSlips: boolean;
  practiceMap: boolean;
  ghostEnabled: boolean;
}

export function defaultSettings(): GameSettings {
  return {
    camMode: 'cockpit',
    accelPushBack: 1.0,
    brakePushForward: 1.0,
    camShake: true,
    fov: 76,
    speedWiden: true,
    lookIntoCorners: true,
    recordReplays: true,

    steerSensitivity: 1.0,
    handbrakeStyle: 'classic',
    manualShifting: false,
    steeringAssist: false,

    qualityTier: 'enhanced',
    qualityLevel: 2,
    autoQuality: true,
    targetFps: 45,
    alwaysFullRes: false,
    enhanceColors: true,
    showFps: false,
    shadows: true,
    grassDensity: 1.0,
    puddles: true,
    wipers: true,

    soundEnabled: true,
    masterVolume: 1.0,
    engineVolume: 1.0,

    spokenCallouts: true,
    noteStyle: 'casual',
    noteTiming: 'normal',
    calloutSlips: true,
    practiceMap: false,
    ghostEnabled: true,
  };
}
