import { clamp } from '../core/math';
import type { GameMode, GamePhase, GameSettings, Weather } from '../core/state';
import { buildCustomStage, STAGES, type StageConfig } from '../config/stages';
import { VEHICLES, type VehicleConfig } from '../config/vehicles';
import {
  FINISH_DEFS,
  LAMP_COST,
  LIVERY_DEFS,
  NUMBER_COST,
  PAINT_COST,
  PAINT_SWATCHES,
  RIM_COST,
  RIM_SWATCHES,
  type PaintFinish,
  type VehicleLook,
} from '../config/customization';
import type { CareerSave } from '../persistence/Storage';
import { generateRoadData } from '../procedural/roadGenerator';
import { extractPacenotes } from '../pacenotes/generator';
import type { RoadData } from '../procedural/roadQuery';

export function roadRecordKey(stage: StageConfig, carId: string): string {
  return `v2/${stage.id}/${stage.seed}/${stage.weather}/${stage.reverse ? 'rev' : 'fwd'}/${carId}`;
}

export function drawStageThumbnail(canvas: HTMLCanvasElement, road: RoadData): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const W = canvas.width;
  const H = canvas.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#0c100f';
  g.fillRect(0, 0, W, H);

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < road.N; i += 2) {
    if (road.xs[i] < minX) minX = road.xs[i];
    if (road.xs[i] > maxX) maxX = road.xs[i];
    if (road.zs[i] < minZ) minZ = road.zs[i];
    if (road.zs[i] > maxZ) maxZ = road.zs[i];
  }
  const span = Math.max(20, maxX - minX, maxZ - minZ);
  const pad = 18;
  const sc = Math.min((W - pad * 2) / Math.max(10, maxX - minX), (H - pad * 2) / Math.max(10, maxZ - minZ));
  const ox = (W - (maxX - minX) * sc) * 0.5;
  const oy = (H - (maxZ - minZ) * sc) * 0.5;
  void span;

  g.strokeStyle = '#e8ecee';
  g.lineWidth = Math.max(2, W > 200 ? 3.5 : 2);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < road.N; i += 2) {
    const px = ox + (road.xs[i] - minX) * sc;
    const py = oy + (road.zs[i] - minZ) * sc;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();

  const si = Math.min(road.N - 1, Math.round(road.startS / road.ds));
  const fi = Math.min(road.N - 1, Math.round(road.finishS / road.ds));
  g.fillStyle = '#2ecc71';
  g.beginPath();
  g.arc(ox + (road.xs[si] - minX) * sc, oy + (road.zs[si] - minZ) * sc, W > 200 ? 5 : 3.5, 0, Math.PI * 2);
  g.fill();

  g.fillStyle = '#ff6b1a';
  g.beginPath();
  g.arc(ox + (road.xs[fi] - minX) * sc, oy + (road.zs[fi] - minZ) * sc, W > 200 ? 5 : 3.5, 0, Math.PI * 2);
  g.fill();
}

export class ScreenController {
  selectedMode: GameMode = 'solo';
  selectedStage: StageConfig = STAGES[0];
  isCustomMode = false;
  conditionOverride: 'default' | Weather = 'default';
  heavyRain = false;

  garageIndex = 0;
  custTab: 'paint' | 'finish' | 'livery' | 'number' | 'rims' | 'lamps' | 'interior' = 'paint';
  settingsTab: 'camera' | 'controls' | 'graphics' | 'audio' | 'codriver' = 'camera';

  private thumbCache = new Map<string, string>();
  private pauseReturnPhase: GamePhase = 'menu';
  private toastTimer: number | null = null;

  constructor(
    private readonly save: CareerSave,
    private readonly callbacks: {
      onLaunchStage: (stage: StageConfig, mode: GameMode, testCar?: VehicleConfig | null) => void;
      onSave: () => void;
      onEnterGarage: (car: VehicleConfig, look: VehicleLook) => void;
      onPreviewGarageLook: (car: VehicleConfig, look: VehicleLook) => void;
      onGarageCameraMode: (mode: 'outside' | 'inside') => void;
      onGarageRev: (car: VehicleConfig) => void;
      onPhaseChange: (phase: GamePhase) => void;
      onResume: () => void;
      onQuitStage: () => void;
      onReplayAction: (act: 'start' | 'toggle' | 'cam' | 'export' | 'exit') => void;
      onSettingsUpdated: () => void;
      onCoCall: (repeat: boolean) => void;
      onSwitchCamera: () => void;
    },
  ) {
    this.garageIndex = Math.max(0, VEHICLES.findIndex((c) => c.id === save.picked));
    this.bindGlobalActions();
    this.bindLobbyInputs();
    this.bindGarageButtons();
  }

  get activeCar(): VehicleConfig {
    return VEHICLES.find((v) => v.id === this.save.picked) ?? VEHICLES[0];
  }

  get effectiveStage(): StageConfig {
    let st = this.isCustomMode ? this.readCustomStage() : { ...this.selectedStage };
    if (this.conditionOverride !== 'default') {
      st = { ...st, weather: this.conditionOverride };
    }
    if (this.heavyRain) {
      st = st.weather === 'night'
        ? { ...st, weather: 'night', rainForce: true }
        : { ...st, weather: 'heavy rain', rainForce: true };
    }
    return st;
  }

  showPhase(phase: GamePhase, previousPhase?: GamePhase): void {
    document.body.dataset.state = phase;
    if (phase === 'settings' || phase === 'howto') {
      if (previousPhase && previousPhase !== 'settings' && previousPhase !== 'howto') {
        this.pauseReturnPhase = previousPhase;
      }
    }

    const show = (id: string, visible: boolean) => {
      const el = document.getElementById(id);
      if (el) el.hidden = !visible;
    };

    const inMenus = ['menu', 'mode', 'lobby', 'garage', 'settings', 'howto'].includes(phase);
    show('topBar', inMenus);
    show('menuScreen', phase === 'menu');
    show('modeScreen', phase === 'mode');
    show('lobbyScreen', phase === 'lobby');
    show('garageScreen', phase === 'garage');
    show('settingsScreen', phase === 'settings');
    show('howtoScreen', phase === 'howto');
    show('pauseScreen', phase === 'paused');
    show('resultsScreen', phase === 'results');
    show('replayBar', phase === 'replay');
    show('loadingOverlay', phase === 'loading' || phase === 'boot');
    show('hud', phase === 'countdown' || phase === 'racing');
    if (phase !== 'countdown' && phase !== 'racing' && phase !== 'replay') {
      show('cockpit', false);
    }

    document.body.classList.toggle(
      'coop-active',
      (phase === 'countdown' || phase === 'racing') && this.selectedMode === 'coop',
    );

    if (phase === 'menu') this.refreshMenu();
    if (phase === 'lobby') this.refreshLobby();
    if (phase === 'garage') this.refreshGarage();
    if (phase === 'settings') this.refreshSettings();
  }

  showToast(msg: string, ms = 2600): void {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.hidden = true;
    }, ms);
  }

  refreshWallet(): void {
    const el = document.getElementById('wallet');
    if (el) el.textContent = `${this.save.credits} CR`;
  }

  private refreshMenu(): void {
    this.refreshWallet();
    const car = this.activeCar;
    const mc = document.getElementById('menuCarLabel');
    if (mc) mc.textContent = `Your car: ${car.name} · ${car.drive} · ${car.powerKw} kW`;
    const qs = document.getElementById('quickSub');
    if (qs) qs.textContent = `Immediate launch · ${this.selectedStage.name} · ${car.name}`;
  }

  private bindGlobalActions(): void {
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (!act) return;

      switch (act) {
        case 'quick':
          this.selectedMode = 'solo';
          this.isCustomMode = false;
          this.callbacks.onLaunchStage(this.selectedStage, 'solo', null);
          break;
        case 'play':
          this.callbacks.onPhaseChange('mode');
          break;
        case 'stages':
          this.callbacks.onPhaseChange('lobby');
          break;
        case 'mode-solo':
          this.selectedMode = 'solo';
          (document.getElementById('mode') as HTMLSelectElement).value = 'solo';
          this.callbacks.onPhaseChange('lobby');
          break;
        case 'mode-coop':
          this.selectedMode = 'coop';
          (document.getElementById('mode') as HTMLSelectElement).value = 'coop';
          this.callbacks.onPhaseChange('lobby');
          break;
        case 'back-mode':
          this.callbacks.onPhaseChange('mode');
          break;
        case 'home':
          this.callbacks.onPhaseChange('menu');
          break;
        case 'garage': {
          this.garageIndex = Math.max(0, VEHICLES.findIndex((c) => c.id === this.save.picked));
          this.callbacks.onPhaseChange('garage');
          const c = VEHICLES[this.garageIndex];
          this.callbacks.onEnterGarage(c, this.save.looks[c.id]);
          break;
        }
        case 'settings':
          this.callbacks.onPhaseChange('settings');
          break;
        case 'howto':
          this.callbacks.onPhaseChange('howto');
          break;
        case 'drive': {
          const gCar = document.body.dataset.state === 'garage' ? VEHICLES[this.garageIndex] : null;
          const owned = gCar ? this.save.owned.includes(gCar.id) : true;
          this.callbacks.onLaunchStage(this.effectiveStage, this.selectedMode, owned ? null : gCar);
          break;
        }
        case 'resume':
          this.callbacks.onResume();
          break;
        case 'quit-stage':
          this.callbacks.onQuitStage();
          break;
        case 'call':
          this.callbacks.onCoCall(false);
          break;
        case 'repeat':
          this.callbacks.onCoCall(true);
          break;
        case 'replay':
          this.callbacks.onReplayAction('start');
          break;
        case 'playback':
          this.callbacks.onReplayAction('toggle');
          break;
        case 'repcam':
          this.callbacks.onReplayAction('cam');
          break;
        case 'results':
          this.callbacks.onReplayAction('exit');
          break;
      }
    });

    document.getElementById('brandBtn')?.addEventListener('click', () => {
      this.callbacks.onPhaseChange('menu');
    });
    document.getElementById('setBackBtn')?.addEventListener('click', () => {
      this.callbacks.onPhaseChange(this.pauseReturnPhase === 'paused' ? 'paused' : 'menu');
    });
    document.getElementById('howtoBackBtn')?.addEventListener('click', () => {
      this.callbacks.onPhaseChange(this.pauseReturnPhase === 'paused' ? 'paused' : 'menu');
    });
    document.getElementById('pause')?.addEventListener('click', () => {
      this.callbacks.onPhaseChange('paused');
    });
    document.getElementById('camBtn')?.addEventListener('click', () => {
      this.callbacks.onSwitchCamera();
    });
    document.getElementById('rpExportBtn')?.addEventListener('click', () => {
      this.callbacks.onReplayAction('export');
    });
  }

  private bindLobbyInputs(): void {
    document.getElementById('tabCurated')?.addEventListener('click', () => {
      this.isCustomMode = false;
      this.refreshLobby();
    });
    document.getElementById('tabCustom')?.addEventListener('click', () => {
      this.isCustomMode = true;
      this.refreshLobby();
    });
    document.getElementById('mode')?.addEventListener('change', (e) => {
      this.selectedMode = (e.target as HTMLSelectElement).value === 'coop' ? 'coop' : 'solo';
      this.refreshLobby();
    });

    ['seed', 'custLen', 'custMix', 'custSurf', 'custBiome', 'custRev'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        if (id === 'seed') this.isCustomMode = true;
        this.refreshLobby();
      });
      document.getElementById(id)?.addEventListener('input', () => {
        const lenEl = document.getElementById('custLenVal');
        const inp = document.getElementById('custLen') as HTMLInputElement | null;
        if (lenEl && inp) lenEl.textContent = `${(Number(inp.value) / 1000).toFixed(1)} km`;
      });
    });

    document.getElementById('heavyRainChk')?.addEventListener('change', (e) => {
      this.heavyRain = (e.target as HTMLInputElement).checked;
      this.refreshStageDetails();
    });
  }

  private readCustomStage(): StageConfig {
    const seed = (document.getElementById('seed') as HTMLInputElement)?.value || '777';
    const length = Number((document.getElementById('custLen') as HTMLInputElement)?.value || 3200);
    const mix = (document.getElementById('custMix') as HTMLSelectElement)?.value as StageConfig['mix'];
    const surface = (document.getElementById('custSurf') as HTMLSelectElement)?.value as StageConfig['surface'];
    const biome = (document.getElementById('custBiome') as HTMLSelectElement)?.value as StageConfig['biome'];
    const reverse = !!(document.getElementById('custRev') as HTMLInputElement)?.checked;
    return buildCustomStage({
      seed,
      length,
      surface,
      weather: this.conditionOverride === 'default' ? 'clear' : this.conditionOverride,
      mix,
      biome,
      reverse,
    });
  }

  refreshLobby(): void {
    document.getElementById('tabCurated')?.classList.toggle('active', !this.isCustomMode);
    document.getElementById('tabCustom')?.classList.toggle('active', this.isCustomMode);
    (document.getElementById('stageList') as HTMLElement).hidden = this.isCustomMode;
    (document.getElementById('customPanel') as HTMLElement).hidden = !this.isCustomMode;

    const badge = document.getElementById('lobbyModeBadge');
    if (badge) badge.textContent = this.selectedMode === 'coop' ? 'SAME-SCREEN CO-OP' : 'SOLO RALLY';

    const listEl = document.getElementById('stageList');
    if (listEl && !this.isCustomMode) {
      listEl.innerHTML = '';
      for (const st of STAGES) {
        const unlocked = this.save.finishes >= st.unlockFinishes;
        const btn = document.createElement('button');
        btn.className = 'stage-item' + (this.selectedStage.id === st.id ? ' active' : '') + (!unlocked ? ' locked' : '');
        const thumbSrc = this.getThumb(st);
        const rec = this.save.records[roadRecordKey(st, this.save.picked)];
        btn.innerHTML = `
          <img src="${thumbSrc}" width="76" height="44" alt="" style="border-radius:3px;border:1px solid rgba(255,255,255,0.12);" />
          <div>
            <strong>${st.name.toUpperCase()}</strong>
            <small>${(st.length / 1000).toFixed(1)} KM · ${st.surface.toUpperCase()} · ${st.weather.toUpperCase()}</small>
          </div>
          ${!unlocked ? `<span class="lock-tag">${st.unlockFinishes} FINISHES</span>` : rec ? `<span class="lock-tag">${rec.medal}</span>` : ''}
        `;
        btn.addEventListener('click', () => {
          if (!unlocked) {
            this.showToast(`Complete ${st.unlockFinishes} stage(s) to unlock ${st.name}, or drive via Custom Seed!`);
            return;
          }
          this.selectedStage = st;
          this.refreshLobby();
        });
        listEl.appendChild(btn);
      }
    }

    // Condition override chips
    const condRow = document.getElementById('condChips');
    if (condRow) {
      condRow.innerHTML = '';
      const opts: ['default' | Weather, string][] = [
        ['default', 'Default'],
        ['clear', 'Day'],
        ['fog', 'Foggy'],
        ['sunset', 'Dusk'],
        ['night', 'Night'],
        ['overcast', 'Cloudy'],
      ];
      for (const [k, lbl] of opts) {
        const c = document.createElement('button');
        c.className = 'chip' + (this.conditionOverride === k ? ' active' : '');
        c.textContent = lbl;
        c.addEventListener('click', () => {
          this.conditionOverride = k;
          this.refreshLobby();
        });
        condRow.appendChild(c);
      }
    }

    this.refreshStageDetails();
  }

  private getThumb(st: StageConfig): string {
    const key = `${st.id}:${st.seed}:${st.reverse}`;
    const cached = this.thumbCache.get(key);
    if (cached) return cached;
    const cv = document.createElement('canvas');
    cv.width = 96;
    cv.height = 56;
    const road = generateRoadData(st);
    drawStageThumbnail(cv, road);
    const url = cv.toDataURL();
    this.thumbCache.set(key, url);
    return url;
  }

  private refreshStageDetails(): void {
    const st = this.effectiveStage;
    const road = generateRoadData(st);
    const notes = extractPacenotes(road);
    const hairpins = notes.filter((n) => n.kind === 'corner' && n.grade === 0).length;

    const preview = document.getElementById('stagePreviewCanvas') as HTMLCanvasElement | null;
    if (preview) drawStageThumbnail(preview, road);

    const setText = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setText('detName', st.name.toUpperCase());
    setText('detSub', st.subtitle);
    setText('detLen', `${(st.length / 1000).toFixed(1)} km`);
    setText('detNotes', String(notes.length));
    setText('detHairpins', String(hairpins));
    setText('detSurface', st.surface.toUpperCase());
    setText('detCond', st.weather.toUpperCase());
    const best = this.save.records[roadRecordKey(st, this.save.picked)];
    setText('detBest', best ? `${best.time.toFixed(1)}s (${best.medal})` : '—');
    setText('lobCarName', this.activeCar.name);
    setText('lobCarSpec', `${this.activeCar.drive} · ${this.activeCar.powerKw} kW`);
  }

  // -------------------- 3D GARAGE & CUSTOMIZER --------------------
  private bindGarageButtons(): void {
    document.getElementById('garNextBtn')?.addEventListener('click', () => {
      this.garageIndex = (this.garageIndex + 1) % VEHICLES.length;
      const car = VEHICLES[this.garageIndex];
      this.callbacks.onEnterGarage(car, this.save.looks[car.id]);
      this.refreshGarage();
    });

    document.getElementById('garBuyBtn')?.addEventListener('click', () => {
      const car = VEHICLES[this.garageIndex];
      const owned = this.save.owned.includes(car.id);
      if (owned) {
        this.save.picked = car.id;
        this.callbacks.onSave();
        this.refreshGarage();
        return;
      }
      if (this.save.credits < car.price) {
        this.showToast(`Need ${car.price - this.save.credits} more CR to buy ${car.name}!`);
        return;
      }
      this.save.credits -= car.price;
      this.save.owned.push(car.id);
      this.save.picked = car.id;
      this.callbacks.onSave();
      this.refreshWallet();
      this.refreshGarage();
      this.showToast(`Purchased ${car.name}!`);
    });

    document.getElementById('garCustBtn')?.addEventListener('click', () => {
      const car = VEHICLES[this.garageIndex];
      if (!this.save.owned.includes(car.id)) {
        this.showToast('Purchase this car first to save custom paint & liveries!');
      }
      (document.getElementById('carInfoView') as HTMLElement).hidden = true;
      (document.getElementById('custView') as HTMLElement).hidden = false;
      this.renderCustomizeTabs();
    });

    document.getElementById('custDoneBtn')?.addEventListener('click', () => {
      (document.getElementById('custView') as HTMLElement).hidden = true;
      (document.getElementById('carInfoView') as HTMLElement).hidden = false;
    });

    document.getElementById('garOutBtn')?.addEventListener('click', () => {
      document.getElementById('garOutBtn')?.classList.add('active');
      document.getElementById('garInBtn')?.classList.remove('active');
      this.callbacks.onGarageCameraMode('outside');
    });
    document.getElementById('garInBtn')?.addEventListener('click', () => {
      document.getElementById('garInBtn')?.classList.add('active');
      document.getElementById('garOutBtn')?.classList.remove('active');
      this.callbacks.onGarageCameraMode('inside');
    });
    document.getElementById('garRevBtn')?.addEventListener('click', () => {
      this.callbacks.onGarageRev(VEHICLES[this.garageIndex]);
    });
  }

  refreshGarage(): void {
    this.refreshWallet();
    const car = VEHICLES[this.garageIndex];
    const owned = this.save.owned.includes(car.id);
    const inUse = this.save.picked === car.id;

    const setT = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setT('garCarName', car.name.toUpperCase());
    setT('garCarDrive', `${car.drive} · ${car.body.toUpperCase()}`);
    setT('garCarDesc', car.tagline);
    setT('garKw', `${car.powerKw} kW`);
    setT('garKg', `${car.massKg} kg`);
    setT('garTop', `${car.topSpeedKmh} km/h`);
    setT('garZero', `${car.zeroTo100Sec.toFixed(1)} s`);

    const barsEl = document.getElementById('garBars');
    if (barsEl) {
      const rows: [string, number][] = [
        ['Grip', clamp((car.grip - 0.9) / 0.35, 0.15, 1)],
        ['High-speed grip', clamp((car.highSpeedGrip - 0.9) / 0.42, 0.15, 1)],
        ['Steering', clamp((car.steering - 0.85) / 0.35, 0.2, 1)],
        ['Brakes', clamp((car.brakes - 0.9) / 0.35, 0.2, 1)],
        ['Stability', clamp((car.stability - 0.85) / 0.38, 0.2, 1)],
        ['Drift', clamp((car.driftFactor - 0.85) / 0.4, 0.2, 1)],
        ['Toughness', clamp((car.toughness - 0.85) / 0.65, 0.2, 1)],
      ];
      barsEl.innerHTML = rows
        .map(
          ([lbl, v]) =>
            `<div class="bar-row"><span>${lbl}</span><div class="bar-track"><i style="width:${Math.round(v * 100)}%"></i></div></div>`,
        )
        .join('');
    }

    const buyBtn = document.getElementById('garBuyBtn');
    if (buyBtn) {
      buyBtn.textContent = inUse
        ? 'IN USE'
        : owned
          ? 'USE THIS CAR'
          : `BUY FOR ${car.price} CR`;
    }

    const strip = document.getElementById('carFilmstrip');
    if (strip) {
      strip.innerHTML = '';
      VEHICLES.forEach((v, idx) => {
        const isOwned = this.save.owned.includes(v.id);
        const btn = document.createElement('button');
        btn.className = 'car-thumb' + (idx === this.garageIndex ? ' active' : '');
        btn.innerHTML = `
          <strong>${v.name.toUpperCase()}</strong>
          <small>${this.save.picked === v.id ? 'In use' : isOwned ? 'Owned' : `${v.price} CR`} · ${v.drive}</small>
        `;
        btn.addEventListener('click', () => {
          this.garageIndex = idx;
          this.callbacks.onEnterGarage(v, this.save.looks[v.id]);
          this.refreshGarage();
        });
        strip.appendChild(btn);
      });
    }
  }

  private renderCustomizeTabs(): void {
    const car = VEHICLES[this.garageIndex];
    const look = this.save.looks[car.id];
    const tabsEl = document.getElementById('custTabs');
    const bodyEl = document.getElementById('custBody');
    if (!tabsEl || !bodyEl) return;

    const tabs: [typeof this.custTab, string][] = [
      ['paint', 'Paint'],
      ['finish', 'Finish'],
      ['livery', 'Livery'],
      ['number', 'Number'],
      ['rims', 'Rims'],
      ['lamps', 'Lamps'],
      ['interior', 'Cabin'],
    ];
    tabsEl.innerHTML = '';
    for (const [id, lbl] of tabs) {
      const b = document.createElement('button');
      b.className = 'chip' + (this.custTab === id ? ' active' : '');
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.custTab = id;
        this.renderCustomizeTabs();
      });
      tabsEl.appendChild(b);
    }

    bodyEl.innerHTML = '';
    const applyChange = (cost: number, itemKey: string, mutate: () => void) => {
      const unlocked = (this.save.unlockedItems[car.id] ??= []);
      const free = cost === 0 || unlocked.includes(itemKey);
      if (!free && this.save.credits < cost) {
        this.showToast(`Need ${cost} CR for this item.`);
        return;
      }
      if (!free) {
        this.save.credits -= cost;
        unlocked.push(itemKey);
      }
      mutate();
      this.callbacks.onSave();
      this.refreshWallet();
      this.callbacks.onPreviewGarageLook(car, look);
      this.renderCustomizeTabs();
    };

    if (this.custTab === 'paint') {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = `Paint swatch (${PAINT_COST} CR unlock once per color)`;
      const grid = document.createElement('div');
      grid.className = 'swatch-grid';
      for (const hex of PAINT_SWATCHES) {
        const s = document.createElement('button');
        s.className = 'swatch' + (look.paint.toLowerCase() === hex.toLowerCase() ? ' active' : '');
        s.style.background = hex;
        s.addEventListener('click', () =>
          applyChange(hex === car.defaultPaint ? 0 : PAINT_COST, `paint:${hex}`, () => {
            look.paint = hex;
          }),
        );
        grid.appendChild(s);
      }
      bodyEl.append(p, grid);
    } else if (this.custTab === 'finish') {
      for (const [k, def] of Object.entries(FINISH_DEFS) as [PaintFinish, typeof FINISH_DEFS[PaintFinish]][]) {
        const b = document.createElement('button');
        b.className = 'chip' + (look.finish === k ? ' active' : '');
        b.style.margin = '4px';
        b.textContent = `${def.label}${def.cost ? ` (${def.cost} CR)` : ''}`;
        b.addEventListener('click', () =>
          applyChange(def.cost, `fin:${k}`, () => {
            look.finish = k;
          }),
        );
        bodyEl.appendChild(b);
      }
    } else if (this.custTab === 'livery') {
      for (const l of LIVERY_DEFS) {
        const b = document.createElement('button');
        b.className = 'chip' + (look.livery === l.id ? ' active' : '');
        b.style.margin = '4px';
        b.textContent = `${l.label}${l.cost ? ` (${l.cost} CR)` : ''}`;
        b.addEventListener('click', () =>
          applyChange(l.cost, `liv:${l.id}`, () => {
            look.livery = l.id;
          }),
        );
        bodyEl.appendChild(b);
      }
    } else if (this.custTab === 'number') {
      const lbl = document.createElement('label');
      lbl.innerHTML = `Door Race Number (${NUMBER_COST} CR)<input id="number" type="text" maxlength="3" value="${look.number}" />`;
      const inp = lbl.querySelector('#number') as HTMLInputElement;
      inp.addEventListener('change', () => {
        const val = inp.value.trim().slice(0, 3) || '1';
        look.number = val;
        this.callbacks.onSave();
        this.callbacks.onPreviewGarageLook(car, look);
      });
      bodyEl.appendChild(lbl);
    } else if (this.custTab === 'rims') {
      const grid = document.createElement('div');
      grid.className = 'chip-row';
      const cycleBtn = document.createElement('button');
      cycleBtn.className = 'chip active';
      cycleBtn.dataset.act = 'wheels';
      cycleBtn.textContent = 'Cycle Wheel Color';
      cycleBtn.addEventListener('click', () => {
        const i = RIM_SWATCHES.findIndex((r) => r.hex.toLowerCase() === look.rimColor.toLowerCase());
        const next = RIM_SWATCHES[(i + 1) % RIM_SWATCHES.length];
        look.rimColor = next.hex;
        this.callbacks.onSave();
        this.callbacks.onPreviewGarageLook(car, look);
        this.renderCustomizeTabs();
      });
      grid.appendChild(cycleBtn);
      for (const r of RIM_SWATCHES) {
        const b = document.createElement('button');
        b.className = 'chip' + (look.rimColor.toLowerCase() === r.hex.toLowerCase() ? ' active' : '');
        b.textContent = `${r.name} (${RIM_COST} CR)`;
        b.addEventListener('click', () =>
          applyChange(r.hex === car.defaultRim ? 0 : RIM_COST, `rim:${r.id}`, () => {
            look.rimColor = r.hex;
          }),
        );
        grid.appendChild(b);
      }
      bodyEl.appendChild(grid);
    } else if (this.custTab === 'lamps') {
      for (const kind of ['white', 'yellow'] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (look.lamps === kind ? ' active' : '');
        b.style.margin = '4px';
        b.textContent = `${kind === 'yellow' ? 'Rally Yellow Pods' : 'White Xenon Pods'} (${LAMP_COST} CR)`;
        b.addEventListener('click', () =>
          applyChange(LAMP_COST, `lamp:${kind}`, () => {
            look.lamps = kind;
          }),
        );
        bodyEl.appendChild(b);
      }
    } else {
      const lbl = document.createElement('p');
      lbl.className = 'muted';
      lbl.textContent = 'Steering wheel style:';
      bodyEl.appendChild(lbl);
      for (const w of ['leather', 'wood', 'suede', 'flat'] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (look.wheelRim === w ? ' active' : '');
        b.style.margin = '4px';
        b.textContent = w.toUpperCase();
        b.addEventListener('click', () => {
          look.wheelRim = w;
          this.callbacks.onSave();
          this.callbacks.onEnterGarage(car, look);
          this.renderCustomizeTabs();
        });
        bodyEl.appendChild(b);
      }
    }
  }

  // -------------------- SETTINGS --------------------
  refreshSettings(): void {
    const sidebar = document.getElementById('setSidebar');
    const content = document.getElementById('setContent');
    if (!sidebar || !content) return;
    const S: GameSettings = this.save.settings;

    const tabs: [typeof this.settingsTab, string][] = [
      ['camera', 'CAMERA'],
      ['controls', 'CONTROLS'],
      ['graphics', 'GRAPHICS'],
      ['audio', 'AUDIO'],
      ['codriver', 'CO-DRIVER'],
    ];
    sidebar.innerHTML = '';
    for (const [id, lbl] of tabs) {
      const b = document.createElement('button');
      b.className = this.settingsTab === id ? 'active' : '';
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.settingsTab = id;
        this.refreshSettings();
      });
      sidebar.appendChild(b);
    }

    content.innerHTML = '';
    const saveUpdate = () => {
      this.callbacks.onSettingsUpdated();
      this.callbacks.onSave();
    };

    const addSlider = (label: string, id: string, val: number, min: number, max: number, step: number, unit: string, onSet: (v: number) => void) => {
      const wrap = document.createElement('label');
      wrap.innerHTML = `<div style="display:flex;justify-content:space-between;"><span>${label}</span><b>${val}${unit}</b></div><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}" />`;
      const inp = wrap.querySelector('input') as HTMLInputElement;
      const bEl = wrap.querySelector('b')!;
      inp.addEventListener('input', () => {
        const n = Number(inp.value);
        bEl.textContent = `${n}${unit}`;
        onSet(n);
        saveUpdate();
      });
      inp.addEventListener('change', () => {
        const n = Number(inp.value);
        bEl.textContent = `${n}${unit}`;
        onSet(n);
        saveUpdate();
      });
      content.appendChild(wrap);
    };

    const addCheck = (label: string, desc: string, checked: boolean, onSet: (v: boolean) => void) => {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<label class="chk"><input type="checkbox" ${checked ? 'checked' : ''} /> <strong>${label}</strong></label><p class="muted">${desc}</p>`;
      wrap.querySelector('input')!.addEventListener('change', (e) => {
        onSet((e.target as HTMLInputElement).checked);
        saveUpdate();
      });
      content.appendChild(wrap);
    };

    if (this.settingsTab === 'camera') {
      const camLbl = document.createElement('div');
      camLbl.innerHTML = '<strong>Default Camera</strong><div class="chip-row" id="camModeRow"></div>';
      content.appendChild(camLbl);
      const row = camLbl.querySelector('#camModeRow')!;
      for (const m of ['cockpit', 'hood', 'bumper', 'chase'] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (S.camMode === m ? ' active' : '');
        b.textContent = m.toUpperCase();
        b.addEventListener('click', () => {
          S.camMode = m;
          saveUpdate();
          this.refreshSettings();
        });
        row.appendChild(b);
      }

      addSlider('Field of view', 'fov', S.fov, 60, 95, 1, '°', (v) => (S.fov = v));
      addSlider('Push back when accelerating', 'accelPush', Math.round(S.accelPushBack * 100), 0, 200, 10, '%', (v) => (S.accelPushBack = v / 100));
      addSlider('Push forward when braking', 'brakePush', Math.round(S.brakePushForward * 100), 0, 200, 10, '%', (v) => (S.brakePushForward = v / 100));
      addCheck('Camera shake', 'Rumble over rough gravel, bumps off the road and landings', S.camShake, (v) => (S.camShake = v));
      addCheck('Speed widens the view', 'Dynamically expands FOV as speed climbs', S.speedWiden, (v) => (S.speedWiden = v));
      addCheck('Look into corners', 'Turns driver head slightly toward corner apex', S.lookIntoCorners, (v) => (S.lookIntoCorners = v));
      addCheck('Record replays', 'Saves stage trajectory in RAM for replay & video capture', S.recordReplays, (v) => (S.recordReplays = v));
    } else if (this.settingsTab === 'controls') {
      addSlider('Steering sensitivity', 'steerSens', Math.round(S.steerSensitivity * 100), 40, 200, 5, '%', (v) => (S.steerSensitivity = v / 100));
      const hb = document.createElement('div');
      hb.innerHTML = '<strong>Handbrake Style</strong><div class="chip-row" id="hbRow"></div><p class="muted">Classic drift caps tail swing around ~90 deg. Full spin keeps rotating while held up to 180 deg.</p>';
      content.appendChild(hb);
      for (const [k, l] of [['classic', 'CLASSIC DRIFT'], ['fullspin', 'FULL SPIN']] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (S.handbrakeStyle === k ? ' active' : '');
        b.textContent = l;
        b.addEventListener('click', () => {
          S.handbrakeStyle = k;
          saveUpdate();
          this.refreshSettings();
        });
        hb.querySelector('#hbRow')!.appendChild(b);
      }
      addCheck('Manual gearbox (Shift / Z)', 'Shift manually instead of auto sequential box', S.manualShifting, (v) => (S.manualShifting = v));
    } else if (this.settingsTab === 'graphics') {
      const qBtn = document.createElement('button');
      qBtn.className = 'chip active';
      qBtn.dataset.act = 'quality';
      qBtn.textContent = `Visual Tier: ${S.qualityTier === 'enhanced' ? 'Enhanced' : 'Performance'}`;
      qBtn.addEventListener('click', () => {
        S.qualityTier = S.qualityTier === 'enhanced' ? 'performance' : 'enhanced';
        saveUpdate();
        this.refreshSettings();
      });
      content.appendChild(qBtn);

      addSlider('Target frame rate', 'targetFps', S.targetFps, 30, 120, 5, ' fps', (v) => (S.targetFps = v));
      addSlider('Quality level', 'qLevel', S.qualityLevel, 0, 4, 1, '', (v) => (S.qualityLevel = v));
      addCheck('Auto quality & resolution', 'Steps down resolution or shaders smoothly to hit target FPS', S.autoQuality, (v) => (S.autoQuality = v));
      addCheck('Always full resolution', 'Disable dynamic downscaling even on heavy scenes', S.alwaysFullRes, (v) => (S.alwaysFullRes = v));
      addCheck('Enhance colors', 'Rich contrast & ACES saturation grading', S.enhanceColors, (v) => (S.enhanceColors = v));
      addCheck('Dynamic shadows', 'Sun shadow casting from conifers, arches & car body', S.shadows, (v) => (S.shadows = v));
      addCheck('Standing puddles', 'Glossy road puddles & wet surface reflections', S.puddles, (v) => (S.puddles = v));
      addCheck('Show FPS counter', 'Display live frame rate bottom-left while driving', S.showFps, (v) => (S.showFps = v));
    } else if (this.settingsTab === 'audio') {
      addCheck('Sound', 'M toggles mute while driving', S.soundEnabled, (v) => (S.soundEnabled = v));
      addSlider('Master volume', 'masterVol', Math.round(S.masterVolume * 100), 0, 100, 5, '%', (v) => (S.masterVolume = v / 100));
      addSlider('Engine volume', 'engineVol', Math.round(S.engineVolume * 100), 0, 150, 5, '%', (v) => (S.engineVolume = v / 100));
    } else {
      addCheck('Spoken callouts', 'Co-driver reads upcoming pacenotes aloud', S.spokenCallouts, (v) => (S.spokenCallouts = v));
      const stDiv = document.createElement('div');
      stDiv.innerHTML = '<strong>Call style</strong><div class="chip-row" id="noteStyleRow"></div>';
      content.appendChild(stDiv);
      for (const [k, l] of [['realistic', 'REALISTIC'], ['casual', 'CASUAL']] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (S.noteStyle === k ? ' active' : '');
        b.textContent = l;
        b.addEventListener('click', () => {
          S.noteStyle = k;
          saveUpdate();
          this.refreshSettings();
        });
        stDiv.querySelector('#noteStyleRow')!.appendChild(b);
      }

      const tmDiv = document.createElement('div');
      tmDiv.innerHTML = '<strong>Call timing</strong><div class="chip-row" id="noteTimeRow"></div>';
      content.appendChild(tmDiv);
      for (const [k, l] of [['earlier', 'EARLIER'], ['normal', 'NORMAL'], ['later', 'LATER']] as const) {
        const b = document.createElement('button');
        b.className = 'chip' + (S.noteTiming === k ? ' active' : '');
        b.textContent = l;
        b.addEventListener('click', () => {
          S.noteTiming = k;
          saveUpdate();
          this.refreshSettings();
        });
        tmDiv.querySelector('#noteTimeRow')!.appendChild(b);
      }

      addCheck('Callout slips', 'Show visual corner cards above windscreen', S.calloutSlips, (v) => (S.calloutSlips = v));
      addCheck('Practice map', 'Display top-right corner route map in Solo practice', S.practiceMap, (v) => (S.practiceMap = v));
      addCheck('Personal best ghost', 'Show translucent ghost car chasing your fastest stage record', S.ghostEnabled, (v) => (S.ghostEnabled = v));
    }
  }
}
