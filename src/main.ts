import './style.css';
import * as THREE from 'three';
import { clamp } from './core/math';
import type { CameraMode, GameMode, GamePhase, ReplayCameraMode } from './core/state';
import { STAGES, type StageConfig } from './config/stages';
import { VEHICLES, type VehicleConfig } from './config/vehicles';
import { defaultLookForVehicle, type VehicleLook } from './config/customization';
import { ACHIEVEMENTS, computeStageCredits, medalForTime } from './config/progression';
import { generateRoadData } from './procedural/roadGenerator';
import { RoadQuery, roadCenterAt, type RoadData } from './procedural/roadQuery';
import { createTerrainField, type TerrainField } from './procedural/terrain';
import { buildSceneryLayout, type SceneryLayout } from './procedural/sceneryLayout';
import { extractPacenotes, type Pacenote } from './pacenotes/generator';
import { formatPacenote } from './pacenotes/formatter';
import { PacenoteScheduler } from './pacenotes/scheduler';
import {
  cloneCarSim,
  createCarSim,
  DEFAULT_TUNING,
  FIXED_DT,
  interpolateCarSim,
  recoverCarSim,
  stepCarSim,
  type CarSimState,
} from './physics/vehiclePhysics';
import { buildVehicleRig, type VehicleRig } from './vehicles/VehicleMesh';
import { WorldRenderer } from './rendering/WorldRenderer';
import { CameraRig } from './camera/CameraRig';
import { InputManager } from './input/InputManager';
import { FoleyAudio } from './audio/FoleyAudio';
import { VoiceController } from './audio/VoiceController';
import { TabletMapRenderer } from './codriver/TabletMap';
import { RunRecorder } from './replay/Recorder';
import { GhostCarVisual } from './replay/GhostCar';
import { VideoExporter } from './replay/VideoExporter';
import { CAREER_STORAGE_KEY, encodeCareer, loadCareer, writeStageRecord } from './persistence/Storage';
import { CrazyGamesAdapter } from './platform/CrazyGamesAdapter';
import { roadRecordKey, ScreenController } from './ui/Screens';
import { mountDevTuningPanel } from './dev/TuningPanel';

const CAMERA_ORDER: readonly CameraMode[] = ['cockpit', 'hood', 'bumper', 'chase'];
const REPLAY_CAMERA_ORDER: readonly { mode: ReplayCameraMode; label: string }[] = [
  { mode: 'chase', label: 'Chase' },
  { mode: 'roadside', label: 'Roadside' },
  { mode: 'helicopter', label: 'Elevated' },
  { mode: 'cockpit', label: 'Cockpit' },
];

class BlindApexGame {
  private readonly platform = new CrazyGamesAdapter();
  private readonly foley = new FoleyAudio();
  private readonly voice = new VoiceController();
  private readonly input = new InputManager();
  private readonly camRig = new CameraRig();
  private readonly recorder = new RunRecorder();
  private readonly ghostVisual = new GhostCarVisual();
  private readonly exporter = new VideoExporter();
  private readonly tuning = { ...DEFAULT_TUNING };

  private save = loadCareer(null);
  private renderer: WorldRenderer;
  private screens: ScreenController;

  private phase: GamePhase = 'boot';
  private activeStage: StageConfig = STAGES[0];
  private activeCar: VehicleConfig = VEHICLES[0];
  private activeLook: VehicleLook = defaultLookForVehicle(VEHICLES[0]);
  private testCar: VehicleConfig | null = null;
  private activeMode: GameMode = 'solo';

  private road: RoadData | null = null;
  private roadQuery: RoadQuery | null = null;
  private terrain: TerrainField | null = null;
  private layout: SceneryLayout | null = null;
  private notes: Pacenote[] = [];
  private scheduler: PacenoteScheduler | null = null;

  private carRig: VehicleRig | null = null;
  private prevSim: CarSimState | null = null;
  private currSim: CarSimState | null = null;
  private accumTime = 0;

  private liveCamMode: CameraMode = 'cockpit';
  private highBeam = true;
  private countdownSec = 0;
  private countdownLightStep = -1;
  private flashClearAt = 0;
  private slipClearAt = 0;
  private runAwarded = false;

  // Replay state
  private repTime = 0;
  private repPaused = false;
  private repCamIdx = 0;

  private tabletMap: TabletMapRenderer | null = null;
  private practiceMapRenderer: TabletMapRenderer | null = null;
  private attractAngle = 0;
  private lastRafMs = performance.now();

  private readonly _vPos = new THREE.Vector3();
  private readonly _vVel = new THREE.Vector3();
  private readonly _vLampPos = new THREE.Vector3();
  private readonly _vLampDir = new THREE.Vector3();
  private readonly _vSize = new THREE.Vector2();

  constructor() {
    const rawStr = this.platform.read(CAREER_STORAGE_KEY);
    if (rawStr) {
      try {
        this.save = loadCareer(JSON.parse(rawStr));
      } catch {
        this.save = loadCareer(null);
      }
    }

    const canvas = document.getElementById('world') as HTMLCanvasElement;
    this.renderer = new WorldRenderer(canvas, this.save.settings);
    this.renderer.scene.add(this.ghostVisual.mesh);
    this.renderer.onPerfNotice = (msg) => {
      const el = document.getElementById('autoNotice');
      if (el) {
        el.textContent = msg;
        el.hidden = false;
      }
    };

    const touchEl = document.getElementById('touchControls');
    if (touchEl) this.input.bindTouchContainer(touchEl);

    const tabCanvas = document.getElementById('map') as HTMLCanvasElement | null;
    if (tabCanvas) this.tabletMap = new TabletMapRenderer(tabCanvas);
    const pMap = document.getElementById('practiceMap') as HTMLCanvasElement | null;
    if (pMap) this.practiceMapRenderer = new TabletMapRenderer(pMap);

    this.screens = new ScreenController(this.save, {
      onLaunchStage: (st, mode, testC) => void this.startStage(st, mode, testC ?? null),
      onSave: () => this.persistSave(),
      onEnterGarage: (car, look) => this.mountGarageVehicle(car, look),
      onPreviewGarageLook: (_car, look) => {
        this.activeLook = look;
        this.carRig?.updateLook(look);
      },
      onGarageCameraMode: (m) => {
        this.camRig.garageMode = m;
      },
      onGarageRev: (car) => this.foley.triggerRevDemo(car.audio),
      onPhaseChange: (p) => this.transitionPhase(p),
      onResume: () => this.resumeStage(),
      onQuitStage: () => {
        this.voice.stop();
        this.platform.playing(false);
        document.body.classList.remove('coop-active');
        this.transitionPhase('lobby');
        this.mountAttractWorld();
      },
      onReplayAction: (a) => this.handleReplayAction(a),
      onSettingsUpdated: () => this.applySettings(),
      onCoCall: (rep) => this.triggerManualCoDriverCall(rep),
      onSwitchCamera: () => this.cycleLiveCamera(),
    });

    this.platform.onMuteChange = (muted) => {
      this.foley.setMute(!this.save.settings.soundEnabled, muted);
    };

    window.addEventListener('resize', () => this.renderer.resize(this.save.settings));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.phase === 'racing' || this.phase === 'countdown')) {
        this.transitionPhase('paused');
      }
    });

    this.bindGaragePointerOrbit(canvas);
    mountDevTuningPanel(this.tuning, () => {});
    void this.boot();
  }

  private async boot(): Promise<void> {
    this.platform.loading(true);
    await this.platform.init();
    this.applySettings();
    this.mountAttractWorld();
    this.platform.loading(false);
    this.transitionPhase('menu');
    requestAnimationFrame(this.loop);
  }

  private persistSave(): void {
    this.platform.write(CAREER_STORAGE_KEY, encodeCareer(this.save));
  }

  private applySettings(): void {
    const S = this.save.settings;
    this.liveCamMode = S.camMode;
    this.foley.setMute(!S.soundEnabled, this.platform.muted);
    this.foley.setLevels(S.masterVolume, S.engineVolume);
    this.renderer.applyEnvironment(this.activeStage, S);
    this.renderer.resize(S);
    const fpsEl = document.getElementById('fpsCounter');
    if (fpsEl) fpsEl.hidden = !S.showFps;
    const pMap = document.getElementById('practiceMap');
    if (pMap) pMap.hidden = !S.practiceMap || this.activeMode === 'coop';
  }

  private mountVehicle(car: VehicleConfig, look: VehicleLook): void {
    if (this.carRig) {
      this.renderer.scene.remove(this.carRig.root);
      this.carRig.dispose();
    }
    this.activeCar = car;
    this.activeLook = look;
    this.carRig = buildVehicleRig(car, look);
    this.renderer.scene.add(this.carRig.root);
  }

  private mountAttractWorld(): void {
    const attractStage = { ...STAGES[15], weather: 'sunset' as const }; // Golden Sunset conifer corridor
    this.activeStage = attractStage;
    const car = VEHICLES.find((v) => v.id === this.save.picked) ?? VEHICLES[0];
    const look = this.save.looks[car.id] ?? defaultLookForVehicle(car);
    this.road = generateRoadData(attractStage);
    this.roadQuery = new RoadQuery(this.road);
    this.terrain = createTerrainField(this.road, this.roadQuery, attractStage);
    this.notes = extractPacenotes(this.road);
    this.layout = buildSceneryLayout(this.road, this.roadQuery, this.terrain, this.notes, attractStage);
    this.renderer.loadStageWorld({
      stage: attractStage,
      road: this.road,
      roadQuery: this.roadQuery,
      terrain: this.terrain,
      layout: this.layout,
      settings: this.save.settings,
    });
    this.mountVehicle(car, look);
    const stPt = roadCenterAt(this.road, this.road.startS + 140);
    this.carRig!.root.position.set(stPt.x, stPt.y, stPt.z);
    this.carRig!.chassis.rotation.y = -stPt.h;
    this.carRig!.root.visible = true;
    this.ghostVisual.mesh.visible = false;
  }

  private mountGarageVehicle(car: VehicleConfig, look: VehicleLook): void {
    this.mountVehicle(car, look);
    if (!this.road) this.mountAttractWorld();
    const stPt = roadCenterAt(this.road!, this.road!.startS + 140);
    this.carRig!.root.position.set(stPt.x, stPt.y, stPt.z);
    this.carRig!.chassis.rotation.y = -stPt.h;
    this.carRig!.root.visible = true;
    this.camRig.applyLayers(this.renderer.camera, this.camRig.garageMode === 'inside');
  }

  private bindGaragePointerOrbit(canvas: HTMLCanvasElement): void {
    let dragging = false;
    let lx = 0;
    let ly = 0;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'garage' || this.camRig.garageMode === 'inside') return;
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.camRig.orbitYaw -= (e.clientX - lx) * 0.008;
      this.camRig.orbitPitch = clamp(this.camRig.orbitPitch + (e.clientY - ly) * 0.005, 0.05, 1.0);
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
    });
    canvas.addEventListener('wheel', (e) => {
      if (this.phase !== 'garage' || this.camRig.garageMode === 'inside') return;
      this.camRig.orbitDist = clamp(this.camRig.orbitDist + e.deltaY * 0.004, 3.2, 8.5);
    }, { passive: true });
  }

  private async startStage(stage: StageConfig, mode: GameMode, testCar: VehicleConfig | null): Promise<void> {
    this.foley.init();
    this.voice.load(this.foley);
    this.platform.loading(true);
    this.transitionPhase('loading');
    const loadTxt = document.getElementById('loadingText');
    if (loadTxt) loadTxt.textContent = `Building ${stage.name}…`;

    await new Promise((r) => setTimeout(r, 20));

    this.activeStage = stage;
    this.activeMode = mode;
    this.testCar = testCar;
    const car = testCar ?? (VEHICLES.find((v) => v.id === this.save.picked) ?? VEHICLES[0]);
    const look = this.save.looks[car.id] ?? defaultLookForVehicle(car);

    this.road = generateRoadData(stage);
    this.roadQuery = new RoadQuery(this.road);
    this.terrain = createTerrainField(this.road, this.roadQuery, stage);
    this.notes = extractPacenotes(this.road);
    this.layout = buildSceneryLayout(this.road, this.roadQuery, this.terrain, this.notes, stage);
    this.scheduler = new PacenoteScheduler(this.notes);

    this.renderer.loadStageWorld({
      stage,
      road: this.road,
      roadQuery: this.roadQuery,
      terrain: this.terrain,
      layout: this.layout,
      settings: this.save.settings,
    });
    this.mountVehicle(car, look);
    this.currSim = createCarSim(this.roadQuery, car);
    this.prevSim = cloneCarSim(this.currSim);
    this.accumTime = 0;
    this.runAwarded = false;
    this.highBeam =
      stage.weather === 'night' || stage.weather === 'fog' || stage.weather === 'heavy rain' || !!stage.rainForce;
    this.liveCamMode = this.save.settings.camMode;
    this.camRig.reset();

    // Sync ghost visual if player has a saved record
    const rec = this.save.records[roadRecordKey(stage, car.id)];
    if (this.save.settings.ghostEnabled && rec?.ghost?.length && !testCar) {
      this.ghostVisual.setFrames(rec.ghost);
    } else {
      this.ghostVisual.setFrames(null);
    }

    this.recorder.clear();
    this.scheduler.resetAt(this.road.startS);

    const coBadge = document.getElementById('coopBadge');
    if (coBadge) coBadge.hidden = mode !== 'coop';
    document.body.classList.toggle('coop-active', mode === 'coop');
    const copilotEl = document.getElementById('copilot');
    if (copilotEl) copilotEl.hidden = mode !== 'coop';
    const pMap = document.getElementById('practiceMap');
    if (pMap) pMap.hidden = !this.save.settings.practiceMap || mode === 'coop';
    const camTag = document.getElementById('camTag');
    if (camTag) camTag.textContent = capFirst(this.liveCamMode);

    this.renderer.warmUp();
    this.platform.loading(false);
    this.countdownSec = 3.2;
    this.countdownLightStep = -1;
    this.transitionPhase('countdown');
    this.flashHud('GET READY', `${stage.name} · ${stage.surface.toUpperCase()} · ${stage.weather.toUpperCase()}`, 2.6);
  }

  private transitionPhase(next: GamePhase): void {
    const prev = this.phase;
    this.phase = next;
    this.screens.showPhase(next, prev);

    if (next === 'paused') {
      this.voice.stop();
      this.platform.playing(false);
      const lbl = document.getElementById('pauseStageLabel');
      if (lbl) lbl.textContent = `${this.activeStage.name.toUpperCase()} · ${this.activeStage.weather.toUpperCase()}`;
      const padLbl = document.getElementById('controllerStatus');
      if (padLbl) {
        padLbl.textContent = this.input.connectedControllerName
          ? `Controller active: ${this.input.connectedControllerName}`
          : 'Controller: none detected. Click inside window & press any gamepad button.';
      }
    } else if (next === 'racing') {
      this.platform.playing(true);
    } else if (next === 'menu' || next === 'lobby' || next === 'results' || next === 'garage') {
      document.body.classList.remove('coop-active');
      this.platform.playing(false);
    }
  }

  private resumeStage(): void {
    if (this.countdownSec > 0) this.transitionPhase('countdown');
    else this.transitionPhase('racing');
  }

  private cycleLiveCamera(): void {
    const i = CAMERA_ORDER.indexOf(this.liveCamMode);
    this.liveCamMode = CAMERA_ORDER[(i + 1) % CAMERA_ORDER.length];
    const camTag = document.getElementById('camTag');
    if (camTag) camTag.textContent = capFirst(this.liveCamMode);
    this.screens.showToast(`Camera: ${capFirst(this.liveCamMode)}`, 1300);
  }

  private flashHud(title: string, sub: string, sec = 1.6): void {
    const box = document.getElementById('centerFlash');
    const t = document.getElementById('flashTitle');
    const s = document.getElementById('flashSub');
    if (!box || !t || !s) return;
    t.textContent = title;
    s.textContent = sub;
    box.hidden = false;
    this.flashClearAt = performance.now() + sec * 1000;
  }

  private showCallSlip(badge: string, text: string, dist: string, color: string): void {
    if (!this.save.settings.calloutSlips) return;
    const box = document.getElementById('slipCard');
    const a = document.getElementById('arrow');
    const n = document.getElementById('note');
    const d = document.getElementById('distance');
    if (!box || !a || !n || !d) return;
    a.textContent = badge;
    a.style.background = color;
    n.textContent = text;
    d.textContent = dist;
    box.hidden = false;
    this.slipClearAt = performance.now() + 2600;
  }

  private triggerManualCoDriverCall(repeat: boolean): void {
    if (!this.notes.length || !this.currSim || !this.scheduler) return;
    const idx = repeat
      ? Math.max(0, this.scheduler.currentIndex - 1)
      : this.scheduler.currentIndex;
    const n = this.notes[idx];
    if (!n) return;
    const next = this.notes[idx + 1] ?? null;
    const fmt = formatPacenote(n, this.save.settings.noteStyle, { includeGap: true, next });
    this.showCallSlip(fmt.badge, fmt.display, '', fmt.color);
    this.voice.say(fmt.spoken, this.foley, this.save.settings.spokenCallouts, false);
  }

  private completeStage(dnf: boolean): void {
    if (this.runAwarded || !this.currSim || !this.road) return;
    this.runAwarded = true;
    const sim = this.currSim;
    const totalSec = Math.round((sim.time + sim.penalty) * 100) / 100;
    const medal = dnf ? 'None' : medalForTime(this.activeStage, totalSec);
    const key = roadRecordKey(this.activeStage, this.activeCar.id);
    const prevBest = this.save.records[key];
    const isPb = !dnf && !this.testCar && (!prevBest || totalSec < prevBest.time);

    const earned = this.testCar
      ? 0
      : computeStageCredits({
          stageLengthM: this.activeStage.length,
          penaltySec: sim.penalty,
          damageFrac: sim.damage,
          isPb,
          isCustom: this.activeStage.id === 'custom',
          dnf,
          medal,
        });

    const newlyUnlocked: string[] = [];
    if (!this.testCar) {
      this.save.credits += earned;
      if (!dnf) {
        this.save.finishes += 1;
        if (sim.damage < 0.05 && sim.resets === 0) this.save.clean += 1;
      }
      if (isPb && this.recorder.count > 4) {
        writeStageRecord(this.save, key, {
          time: totalSec,
          medal,
          ghost: this.recorder.toGhostFrames(),
        });
      }

      // Check Achievements
      const grant = (id: string) => {
        if (!this.save.achievements.includes(id)) {
          this.save.achievements.push(id);
          const def = ACHIEVEMENTS.find((a) => a.id === id);
          if (def) {
            this.save.credits += def.rewardCredits;
            newlyUnlocked.push(`${def.title} (+${def.rewardCredits} CR)`);
          }
        }
      };
      if (!dnf) {
        grant('first-finish');
        if (sim.damage < 0.05 && sim.resets === 0) grant('clean-sweep');
        if (medal === 'Gold') grant('gold-rush');
        if (this.activeStage.weather === 'night' && this.highBeam) grant('night-owl');
        if (this.activeMode === 'coop') grant('coop-sync');
        if (this.save.owned.length >= 3) grant('collector-3');
      }
      this.persistSave();
    }

    this.voice.say(
      dnf ? 'caution, car finished' : 'finish',
      this.foley,
      this.save.settings.spokenCallouts,
      dnf,
    );
    if (!dnf && (isPb || medal === 'Gold')) {
      this.platform.happy();
    }

    // Populate Results Card
    const setT = (id: string, v: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setT('resStageLabel', `${this.activeStage.name.toUpperCase()} · ${this.activeStage.weather.toUpperCase()}`);
    setT('resTime', dnf ? 'DNF (RETIRED)' : fmtClockFull(totalSec));
    setT('resMedal', dnf ? 'RETIRED' : medal === 'None' ? 'FINISHED' : `${medal.toUpperCase()} MEDAL`);
    const pbEl = document.getElementById('resPb');
    if (pbEl) pbEl.hidden = !isPb;

    const rowsEl = document.getElementById('resRows');
    if (rowsEl) {
      const rows: [string, string][] = [
        ['Driving Time', fmtClockFull(sim.time)],
        ['Penalties', sim.penalty ? `+${sim.penalty} s (${sim.resets} resets)` : 'None'],
        ['Damage', `${Math.round(sim.damage * 100)}%`],
        ['Vehicle', this.activeCar.name],
        ['Credits Earned', this.testCar ? 'Test drive (0 CR)' : `+${earned} CR (Total: ${this.save.credits} CR)`],
      ];
      rowsEl.innerHTML = rows.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
    }
    const achEl = document.getElementById('resAch');
    if (achEl) {
      achEl.hidden = newlyUnlocked.length === 0;
      achEl.textContent = newlyUnlocked.length ? `Unlocked: ${newlyUnlocked.join(' · ')}` : '';
    }
    const repBtn = document.getElementById('rReplayBtn');
    if (repBtn) repBtn.hidden = this.recorder.count < 10;

    // Optional Full-Launch midgame ad between finishes if enabled
    const finalize = () => {
      this.transitionPhase('results');
    };
    if (this.platform.adsAvailable && !dnf) {
      void this.platform.requestAd(
        'midgame',
        () => this.foley.setMute(true, true),
        () => {
          this.foley.setMute(!this.save.settings.soundEnabled, this.platform.muted);
          finalize();
        },
      );
    } else {
      finalize();
    }
  }

  private handleReplayAction(act: 'start' | 'toggle' | 'cam' | 'export' | 'exit'): void {
    if (act === 'start') {
      if (this.recorder.count < 5) return;
      this.repTime = 0;
      this.repPaused = false;
      this.repCamIdx = 0;
      const btn = document.getElementById('rpCamBtn');
      if (btn) btn.textContent = `Camera · ${REPLAY_CAMERA_ORDER[this.repCamIdx].label}`;
      this.transitionPhase('replay');
    } else if (act === 'toggle') {
      this.repPaused = !this.repPaused;
      const btn = document.getElementById('rpPlayBtn');
      if (btn) btn.textContent = this.repPaused ? 'Play' : 'Pause';
    } else if (act === 'cam') {
      this.repCamIdx = (this.repCamIdx + 1) % REPLAY_CAMERA_ORDER.length;
      const btn = document.getElementById('rpCamBtn');
      if (btn) btn.textContent = `Camera · ${REPLAY_CAMERA_ORDER[this.repCamIdx].label}`;
    } else if (act === 'export') {
      if (this.exporter.recording) {
        void this.exporter.stopAndDownload(this.activeStage.name).then((ok) => {
          const btn = document.getElementById('rpExportBtn');
          if (btn) btn.textContent = 'Record Video';
          this.screens.showToast(ok ? 'Replay video saved!' : 'Export cancelled');
        });
      } else {
        const started = this.exporter.start(this.foley.ctx, this.foley.masterBus);
        const btn = document.getElementById('rpExportBtn');
        if (btn) btn.textContent = started ? 'Stop & Save' : 'Unsupported';
        if (started) this.repTime = 0;
      }
    } else if (act === 'exit') {
      if (this.exporter.recording) void this.exporter.stopAndDownload(this.activeStage.name);
      this.transitionPhase('results');
    }
  }

  private loop = (nowMs: number): void => {
    requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.1, Math.max(0.001, (nowMs - this.lastRafMs) / 1000));
    this.lastRafMs = nowMs;

    if (this.flashClearAt && nowMs > this.flashClearAt) {
      const f = document.getElementById('centerFlash');
      if (f) f.hidden = true;
      this.flashClearAt = 0;
    }
    if (this.slipClearAt && nowMs > this.slipClearAt) {
      const s = document.getElementById('slipCard');
      if (s) s.hidden = true;
      this.slipClearAt = 0;
    }

    // Menu / Attract mode gentle camera sweep along forest road
    if (
      this.phase === 'menu' ||
      this.phase === 'mode' ||
      this.phase === 'lobby' ||
      this.phase === 'settings' ||
      this.phase === 'howto'
    ) {
      this.attractAngle += rawDt * 0.14;
      if (this.road && this.carRig) {
        const pt = roadCenterAt(this.road, this.road.startS + 140);
        this.camRig.applyLayers(this.renderer.camera, false);
        const cx = pt.x + Math.cos(this.attractAngle) * 8.5;
        const cz = pt.z + Math.sin(this.attractAngle) * 8.5;
        this.renderer.camera.position.set(cx, pt.y + 2.35, cz);
        this.renderer.camera.lookAt(pt.x + pt.fx * 14, pt.y + 1.3, pt.z + pt.fz * 14);
        this.renderer.updateFrame(rawDt, this.carRig.root.position, this.save.settings);
      }
      return;
    }

    if (this.phase === 'garage') {
      if (this.carRig) {
        this.camRig.updateGarage({
          camera: this.renderer.camera,
          carPos: this.carRig.root.position,
          carHeading: -this.carRig.chassis.rotation.y,
          rideHeight: this.activeCar.rideHeight,
          dt: rawDt,
        });
        this.foley.update({
          active: false,
          paused: false,
          rpm: this.activeCar.audio.idleRpm,
          throttle: 0,
          gear: 1,
          speed: 0,
          slip: 0,
          air: false,
          offroad: false,
          rainAmt: 0,
          cockpit: this.camRig.garageMode === 'inside',
          profile: this.activeCar.audio,
          wiperEvent: 0,
          wiperDelta: 0,
          isTarmac: false,
        });
        this.renderer.updateFrame(rawDt, this.carRig.root.position, this.save.settings);
      }
      return;
    }

    if (this.phase === 'paused') {
      const { edges } = this.input.sample(this.save.settings);
      this.foley.update({
        active: false,
        paused: true,
        rpm: 900,
        throttle: 0,
        gear: 1,
        speed: 0,
        slip: 0,
        air: false,
        offroad: false,
        rainAmt: 0,
        cockpit: false,
        profile: this.activeCar.audio,
        wiperEvent: 0,
        wiperDelta: 0,
        isTarmac: false,
      });
      if (edges.pause) {
        this.resumeStage();
      }
      return;
    }

    if (this.phase === 'countdown' || this.phase === 'racing') {
      const { driver, edges } = this.input.sample(this.save.settings);

      if (edges.muteToggle) {
        this.save.settings.soundEnabled = !this.save.settings.soundEnabled;
        this.foley.setMute(!this.save.settings.soundEnabled, this.platform.muted);
        this.screens.showToast(this.save.settings.soundEnabled ? 'Sound On' : 'Muted', 1100);
      }
      if (edges.highBeam) {
        this.highBeam = !this.highBeam;
        this.foley.playClick();
      }
      if (edges.camNext) {
        this.cycleLiveCamera();
      }
      if (edges.pause) {
        this.transitionPhase('paused');
        return;
      }

      if (this.phase === 'countdown') {
        this.countdownSec -= rawDt;
        const lit = 5 - Math.floor(Math.max(0, this.countdownSec) * 1.55);
        const gantry = document.getElementById('cdGantry');
        if (gantry) {
          gantry.hidden = false;
          gantry.querySelectorAll('i').forEach((bulb, idx) => {
            bulb.classList.toggle('lit', idx < lit);
          });
        }
        if (lit > this.countdownLightStep && lit >= 1 && lit <= 5) {
          this.countdownLightStep = lit;
          this.foley.playBeep(440, 0.12);
        }
        if (this.countdownSec <= 0) {
          if (gantry) gantry.hidden = true;
          this.foley.playBeep(880, 0.28);
          this.flashHud('GO!', '', 0.9);
          this.transitionPhase('racing');
        }
      } else {
        const gantry = document.getElementById('cdGantry');
        if (gantry) gantry.hidden = true;
      }

      if (this.currSim && this.prevSim && this.roadQuery && this.road && this.carRig) {
        if (edges.recover && this.phase === 'racing') {
          recoverCarSim(this.currSim, this.roadQuery, this.activeCar);
          this.prevSim = cloneCarSim(this.currSim);
          this.scheduler?.resetAt(this.currSim.s);
          this.flashHud('BACK ON THE ROAD', '+5 s penalty', 1.6);
        }
        if (edges.coCall || edges.coRepeat) {
          this.triggerManualCoDriverCall(edges.coRepeat && !edges.coCall);
        }

        // Fixed 120 Hz physics accumulator with clean frame interpolation
        this.accumTime += rawDt;
        let maxImpactPct = 0;
        let stepCount = 0;
        while (this.accumTime >= FIXED_DT && stepCount < 16) {
          this.prevSim = cloneCarSim(this.currSim);
          stepCarSim(
            this.currSim,
            driver,
            {
              roadQuery: this.roadQuery,
              terrain: this.terrain,
              obsHash: this.layout?.obsHash ?? null,
              car: this.activeCar,
              weather: this.activeStage.rainForce ? 'heavy rain' : this.activeStage.weather,
              hbStyle: this.save.settings.handbrakeStyle,
              manualGears: this.save.settings.manualShifting,
              holdAtStart: this.phase === 'countdown',
              tuning: this.tuning,
            },
            FIXED_DT,
          );
          if (this.currSim.lastImpactPct > maxImpactPct) maxImpactPct = this.currSim.lastImpactPct;
          if (this.currSim.lastImpactPct > 0) this.foley.playImpact(this.currSim.impact * 10);
          this.accumTime -= FIXED_DT;
          stepCount++;
        }

        if (maxImpactPct > 0) {
          this.flashHud('IMPACT', `Damage ${Math.round(this.currSim.damage * 100)}%`, 1.2);
        }

        const simRender = interpolateCarSim(this.prevSim, this.currSim, this.accumTime / FIXED_DT);

        // Co-driver automatic schedule (Solo only!)
        if (this.phase === 'racing' && this.activeMode === 'solo' && this.scheduler) {
          const call = this.scheduler.update({
            s: this.currSim.s,
            speed: Math.abs(this.currSim.u),
            time: this.currSim.time,
            car: this.activeCar,
            surface: this.activeStage.surface,
            isWet: this.renderer.env.rainAmount > 0.1,
            style: this.save.settings.noteStyle,
            timing: this.save.settings.noteTiming,
          });
          if (call) {
            this.showCallSlip(
              call.formatted.badge,
              call.formatted.display,
              call.note.gap >= 30 ? `${call.note.gap}m` : '',
              call.formatted.color,
            );
            this.voice.say(
              call.formatted.spoken,
              this.foley,
              this.save.settings.spokenCallouts,
              call.urgency >= 2,
            );
          }
        }

        // Record trajectory if racing & enabled
        if (this.phase === 'racing' && this.save.settings.recordReplays) {
          this.recorder.record({
            t: this.currSim.time,
            s: this.currSim.s,
            x: this.currSim.x,
            y: this.currSim.y,
            z: this.currSim.z,
            h: this.currSim.h,
            u: this.currSim.u,
            steer: this.currSim.steer,
            pitch: this.currSim.pitch,
            roll: this.currSim.roll,
            rpm: this.currSim.rpm,
            gear: this.currSim.gear,
            thr: driver.throttle,
            brk: driver.brake,
            hb: driver.handbrake ? 1 : 0,
          });
        }

        // Update 3D car & cockpit crew + physical tablet
        const roadAheadPts: { dx: number; dz: number }[] = [];
        const fX = Math.cos(simRender.h);
        const fZ = Math.sin(simRender.h);
        const rX = -fZ;
        const rZ = fX;
        for (let k = 0; k < 24; k++) {
          const pt = roadCenterAt(this.road, simRender.s + k * 8);
          const dx = pt.x - simRender.x;
          const dz = pt.z - simRender.z;
          roadAheadPts.push({
            dx: dx * rX + dz * rZ,
            dz: dx * fX + dz * fZ,
          });
        }

        const wiperInfo = this.carRig.updateRuntime({
          x: simRender.x,
          y: simRender.y,
          z: simRender.z,
          heading: simRender.h,
          pitch: simRender.pitch,
          roll: simRender.roll,
          steer: simRender.steer,
          steerNorm: simRender.steerNorm,
          wheelSpin: simRender.wheelSpin,
          suspensionCompression: simRender.suspensionCompression,
          braking: driver.brake > 0.15,
          highBeam: this.highBeam,
          nightLights: this.renderer.env.nightLights,
          shifting: simRender.shiftingAnim,
          hbPull: simRender.hbAnim,
          throttle: driver.throttle,
          rpmFrac: simRender.rpm / this.activeCar.audio.redlineRpm,
          isCountdown: this.phase === 'countdown',
          coDriverYawTarget: simRender.steerNorm * 0.25,
          roadAheadPts,
          speedKmh: Math.abs(simRender.u) * 3.6,
          rpm: simRender.rpm,
          gear: simRender.gear,
          distKm: Math.max(0, simRender.s - this.road.startS) / 1000,
          timeSec: simRender.time,
          rainAmt: this.renderer.env.rainAmount,
          wipersOn: this.save.settings.wipers,
          dt: rawDt,
        });

        // Camera update
        this._vPos.set(simRender.x, simRender.y, simRender.z);
        this.camRig.updateLive({
          camera: this.renderer.camera,
          mode: this.liveCamMode,
          settings: this.save.settings,
          carPos: this._vPos,
          chassisQuat: this.carRig.chassis.quaternion,
          carSpeed: simRender.u,
          accel: (driver.throttle - driver.brake) * 10,
          steerNorm: simRender.steerNorm,
          carYawRate: simRender.r,
          carImpact: simRender.impact,
          offroad: simRender.offroad,
          rough: simRender.offroad ? Math.max(simRender.roadRoughness, 0.82) : simRender.roadRoughness,
          lookLeft: edges.lookLeft,
          lookRight: edges.lookRight,
          lookBack: edges.lookBack,
          groundAt: (gx, gz) => this.terrain?.heightAt(gx, gz) ?? 0,
          timeSec: simRender.time + nowMs * 0.001,
          dt: rawDt,
        });

        // Ghost & particles
        if (this.phase === 'racing') {
          this.ghostVisual.update(this.currSim.time);
        }
        this.carRig.spot.getWorldPosition(this._vLampPos);
        this.carRig.spot.target.getWorldPosition(this._vPos);
        this._vLampDir.copy(this._vPos).sub(this._vLampPos).normalize();
        this._vVel.set(
          Math.cos(simRender.h) * simRender.u - Math.sin(simRender.h) * simRender.v,
          0,
          Math.sin(simRender.h) * simRender.u + Math.cos(simRender.h) * simRender.v,
        );
        this._vPos.set(simRender.x, simRender.y, simRender.z);

        this.renderer.particles.update({
          dt: rawDt,
          camera: this.renderer.camera,
          rendererSize: this.renderer.getSizeVector(this._vSize),
          carPos: this._vPos,
          carHeading: simRender.h,
          carVelWorld: this._vVel,
          carSlip: simRender.slip,
          carSpeed: Math.abs(simRender.u),
          carAir: simRender.air,
          offroad: simRender.offroad,
          rainAmt: this.renderer.env.rainAmount,
          nightAmt: this.renderer.env.nightLights,
          lampPos: this._vLampPos,
          lampDir: this._vLampDir,
          lampPower: this.renderer.env.nightLights * (this.highBeam ? 1.8 : 0.9),
          hiBeam: this.highBeam,
          road: this.road,
          carS: simRender.s,
        });

        this.foley.update({
          active: true,
          paused: false,
          rpm: simRender.rpm,
          throttle: driver.throttle,
          gear: simRender.gear,
          speed: Math.abs(simRender.u),
          slip: simRender.slip,
          air: simRender.air > 0.08,
          offroad: simRender.offroad,
          rainAmt: this.renderer.env.rainAmount,
          cockpit: this.liveCamMode === 'cockpit',
          profile: this.activeCar.audio,
          wiperEvent: wiperInfo.wiperEvent,
          wiperDelta: wiperInfo.wiperDelta,
          isTarmac: this.activeStage.surface === 'tarmac',
        });

        // Update HUD & Tablet Map
        this.updateLiveHud(simRender);
        if (this.activeMode === 'coop' && this.tabletMap) {
          this.tabletMap.render({
            road: this.road,
            notes: this.notes,
            carS: simRender.s,
            carX: simRender.x,
            carZ: simRender.z,
            carHeading: simRender.h,
            speedKmh: Math.abs(simRender.u) * 3.6,
            title: 'LIVE MAP',
          });
        } else if (this.save.settings.practiceMap && this.practiceMapRenderer) {
          this.practiceMapRenderer.render({
            road: this.road,
            notes: this.notes,
            carS: simRender.s,
            carX: simRender.x,
            carZ: simRender.z,
            carHeading: simRender.h,
            speedKmh: Math.abs(simRender.u) * 3.6,
            title: 'STAGE',
          });
        }

        this.renderer.updateFrame(rawDt, this._vPos, this.save.settings);

        if (this.currSim.finished) {
          this.completeStage(false);
        } else if (this.currSim.dnf) {
          this.completeStage(true);
        }
      }
      return;
    }

    if (this.phase === 'replay' && this.road && this.carRig) {
      const dur = Math.max(0.1, this.recorder.duration);
      if (!this.repPaused) {
        this.repTime += rawDt;
        if (this.repTime > dur) this.repTime = 0;
      }
      const p = this.recorder.sampleAt(this.repTime);
      if (p) {
        const repCam = REPLAY_CAMERA_ORDER[this.repCamIdx].mode;
        this.carRig.updateRuntime({
          x: p.x,
          y: p.y,
          z: p.z,
          heading: p.h,
          pitch: p.pitch,
          roll: p.roll,
          steer: p.steer,
          steerNorm: p.steer / 0.56,
          wheelSpin: [p.s * 3, p.s * 3, p.s * 3, p.s * 3],
          braking: p.brk > 0.2,
          highBeam: this.highBeam,
          nightLights: this.renderer.env.nightLights,
          shifting: 0,
          hbPull: p.hb,
          throttle: p.thr,
          rpmFrac: p.rpm / this.activeCar.audio.redlineRpm,
          isCountdown: false,
          coDriverYawTarget: 0,
          speedKmh: Math.abs(p.u) * 3.6,
          rpm: p.rpm,
          gear: p.gear,
          distKm: p.s / 1000,
          timeSec: p.t,
          rainAmt: this.renderer.env.rainAmount,
          wipersOn: this.save.settings.wipers,
          dt: rawDt,
        });
        this._vPos.set(p.x, p.y, p.z);
        this.camRig.updateReplay({
          camera: this.renderer.camera,
          angle: repCam,
          carPos: this._vPos,
          chassisQuat: this.carRig.chassis.quaternion,
          carHeading: p.h,
          timeSec: p.t,
          groundAt: (gx, gz) => this.terrain?.heightAt(gx, gz) ?? 0,
          dt: rawDt,
          settings: this.save.settings,
        });
        this.renderer.updateFrame(rawDt, this._vPos, this.save.settings);
        if (this.exporter.recording) this.exporter.grabFrame(this.renderer.renderer.domElement);

        const ck = document.getElementById('cockpit');
        if (ck) ck.hidden = repCam !== 'cockpit';
        const rc = document.getElementById('rpClock');
        if (rc) rc.textContent = `${fmtSecShort(this.repTime)} / ${fmtSecShort(dur)}`;
        const sc = document.getElementById('rpScrub') as HTMLInputElement | null;
        if (sc) sc.value = String(Math.round((this.repTime / dur) * 1000));
      }
      return;
    }

    if (this.carRig) {
      this.renderer.updateFrame(rawDt, this.carRig.root.position, this.save.settings);
    }
  };

  private updateLiveHud(sim: CarSimState): void {
    const ck = document.getElementById('cockpit');
    if (ck) ck.hidden = this.liveCamMode !== 'cockpit';

    const clockEl = document.getElementById('clock');
    if (clockEl) clockEl.textContent = fmtClockFull(sim.time + sim.penalty);

    const distLeft = Math.max(0, (this.road!.finishS - sim.s) / 1000);
    const dlEl = document.getElementById('distLeft');
    if (dlEl) dlEl.textContent = this.phase === 'countdown' ? 'GET READY' : `${distLeft.toFixed(1)} KM TO GO`;

    const prog = document.getElementById('progress') as HTMLProgressElement | null;
    if (prog) {
      prog.value = clamp((sim.s - this.road!.startS) / Math.max(1, this.activeStage.length), 0, 1);
    }

    const gearEl = document.getElementById('gear');
    if (gearEl) gearEl.textContent = sim.gear === -1 ? 'R' : String(sim.gear);

    const spdEl = document.getElementById('speed');
    if (spdEl) spdEl.textContent = String(Math.round(Math.abs(sim.u) * 3.6));

    const rpmFill = document.getElementById('rpmFill');
    if (rpmFill) {
      const f = clamp((sim.rpm - 800) / Math.max(1000, this.activeCar.audio.redlineRpm - 800), 0, 1);
      rpmFill.style.width = `${Math.round(f * 100)}%`;
    }

    const dmgFill = document.getElementById('dmgFill');
    if (dmgFill) dmgFill.style.width = `${Math.round(sim.damage * 100)}%`;

    const fpsEl = document.getElementById('fpsCounter');
    if (fpsEl && !fpsEl.hidden) fpsEl.textContent = `${this.renderer.currentFps} FPS`;
  }
}

function capFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function fmtClockFull(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function fmtSecShort(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

new BlindApexGame();
