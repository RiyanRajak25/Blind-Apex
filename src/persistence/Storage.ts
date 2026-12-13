import { defaultSettings, type GameSettings } from '../core/state';
import { VEHICLES } from '../config/vehicles';
import { STAGES } from '../config/stages';
import { defaultLookForVehicle, type VehicleLook } from '../config/customization';
import type { Medal } from '../config/progression';
import type { CompactGhostFrame } from '../replay/Recorder';

export const CAREER_STORAGE_KEY = 'blind-apex/career-v1';

export interface StageRecord {
  time: number;
  medal: Medal;
  ghost: CompactGhostFrame[];
}

export interface CareerSave {
  version: 2;
  credits: number;
  finishes: number;
  clean: number;
  owned: string[];
  picked: string;
  looks: Record<string, VehicleLook>;
  unlockedItems: Record<string, string[]>;
  achievements: string[];
  settings: GameSettings;
  records: Record<string, StageRecord>;
}

const VALID_MEDALS = new Set<Medal>(['Gold', 'Silver', 'Bronze', 'None']);
const STAGE_IDS = new Set(STAGES.map((s) => s.id));
const CAR_IDS = new Set(VEHICLES.map((c) => c.id));

export function emptyCareer(): CareerSave {
  const looks: Record<string, VehicleLook> = {};
  for (const v of VEHICLES) looks[v.id] = defaultLookForVehicle(v);
  return {
    version: 2,
    credits: 0,
    finishes: 0,
    clean: 0,
    owned: [VEHICLES[0].id],
    picked: VEHICLES[0].id,
    looks,
    unlockedItems: {},
    achievements: [],
    settings: defaultSettings(),
    records: {},
  };
}

export function compactGhost(frames: CompactGhostFrame[], maxLen = 2048): CompactGhostFrame[] {
  if (!Array.isArray(frames) || !frames.length) return [];
  const step = frames.length > maxLen ? (frames.length - 1) / (maxLen - 1) : 1;
  const out: CompactGhostFrame[] = [];
  const len = frames.length > maxLen ? maxLen : frames.length;
  for (let i = 0; i < len; i++) {
    const idx = i === len - 1 ? frames.length - 1 : Math.round(i * step);
    const f = frames[idx];
    out.push([
      Math.round(f[0] * 100) / 100,
      Math.round(f[1] * 10) / 10,
      Math.round(f[2] * 10) / 10,
      Math.round(f[3] * 10) / 10,
      Math.round(f[4] * 10) / 10,
      Math.round(f[5] * 100) / 100,
    ]);
  }
  return out;
}

export function loadCareer(raw: unknown): CareerSave {
  const base = emptyCareer();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 && obj.version !== 2) return base;

  const credits = typeof obj.credits === 'number' && Number.isFinite(obj.credits) && obj.credits >= 0 ? Math.floor(obj.credits) : 0;
  const finishes = typeof obj.finishes === 'number' && Number.isFinite(obj.finishes) && obj.finishes >= 0 ? Math.floor(obj.finishes) : 0;
  const clean = typeof obj.clean === 'number' && Number.isFinite(obj.clean) && obj.clean >= 0 ? Math.min(finishes, Math.floor(obj.clean)) : 0;

  // Owned cars (support legacy numeric indices from v1 or string ids from v2!)
  const ownedSet = new Set<string>([VEHICLES[0].id]);
  if (Array.isArray(obj.owned)) {
    for (const item of obj.owned) {
      if (typeof item === 'number' && VEHICLES[item]) ownedSet.add(VEHICLES[item].id);
      else if (typeof item === 'string' && CAR_IDS.has(item)) ownedSet.add(item);
    }
  }
  const owned = Array.from(ownedSet);

  let picked = VEHICLES[0].id;
  if (typeof obj.picked === 'number' && VEHICLES[obj.picked] && ownedSet.has(VEHICLES[obj.picked].id)) {
    picked = VEHICLES[obj.picked].id;
  } else if (typeof obj.picked === 'string' && ownedSet.has(obj.picked)) {
    picked = obj.picked;
  }

  const looks = { ...base.looks };
  if (obj.looks && typeof obj.looks === 'object') {
    for (const [k, v] of Object.entries(obj.looks as Record<string, Partial<VehicleLook>>)) {
      if (!CAR_IDS.has(k) || !v || typeof v !== 'object') continue;
      looks[k] = { ...looks[k], ...v };
    }
  }

  const unlockedItems: Record<string, string[]> = {};
  if (obj.unlockedItems && typeof obj.unlockedItems === 'object') {
    for (const [k, v] of Object.entries(obj.unlockedItems as Record<string, unknown>)) {
      if (CAR_IDS.has(k) && Array.isArray(v)) {
        unlockedItems[k] = v.filter((x): x is string => typeof x === 'string');
      }
    }
  }

  const achievements = Array.isArray(obj.achievements)
    ? Array.from(new Set(obj.achievements.filter((a): a is string => typeof a === 'string')))
    : [];

  const settings: GameSettings = {
    ...base.settings,
    ...(obj.settings && typeof obj.settings === 'object' ? (obj.settings as Partial<GameSettings>) : {}),
  };

  const records: Record<string, StageRecord> = {};
  if (obj.records && typeof obj.records === 'object') {
    for (const [k, rec] of Object.entries(obj.records as Record<string, unknown>)) {
      if (!rec || typeof rec !== 'object') continue;
      const r = rec as Record<string, unknown>;
      if (typeof r.time !== 'number' || !Number.isFinite(r.time) || r.time <= 0) continue;
      if (!Array.isArray(r.ghost)) continue;
      const medal = VALID_MEDALS.has(r.medal as Medal) ? (r.medal as Medal) : 'None';
      const validGhost: CompactGhostFrame[] = [];
      for (const frame of r.ghost) {
        if (Array.isArray(frame) && frame.length >= 6 && frame.every((x) => typeof x === 'number' && Number.isFinite(x))) {
          validGhost.push([frame[0], frame[1], frame[2], frame[3], frame[4], frame[5]]);
        }
      }
      if (validGhost.length) {
        records[k] = { time: r.time, medal, ghost: validGhost };
      }
    }
  }

  return {
    version: 2,
    credits,
    finishes,
    clean,
    owned,
    picked,
    looks,
    unlockedItems,
    achievements,
    settings,
    records,
  };
}

export function writeStageRecord(save: CareerSave, key: string, record: StageRecord): void {
  save.records[key] = {
    time: Math.round(record.time * 100) / 100,
    medal: record.medal,
    ghost: compactGhost(record.ghost),
  };

  // Prune excess custom-stage records while always keeping all curated stage records
  const entries = Object.entries(save.records);
  if (entries.length > 1025) {
    const curated = entries.filter(([k]) => {
      const seg = k.split('/')[1] ?? '';
      return STAGE_IDS.has(seg);
    });
    const custom = entries.filter(([k]) => !curated.some(([ck]) => ck === k));
    const trimmedCustom = custom.slice(-(1025 - curated.length));
    save.records = Object.fromEntries([...curated, ...trimmedCustom]);
  }
}

export function encodeCareer(save: CareerSave): string {
  return JSON.stringify(save);
}
