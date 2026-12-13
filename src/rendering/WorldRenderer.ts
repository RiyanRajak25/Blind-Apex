import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { GameSettings } from '../core/state';
import type { StageConfig } from '../config/stages';
import type { RoadData, RoadQuery } from '../procedural/roadQuery';
import type { TerrainField } from '../procedural/terrain';
import type { SceneryLayout } from '../procedural/sceneryLayout';
import { resolveEnvLighting, SkyDome, type EnvLighting } from './SkyDome';
import { buildWorldGeometry, type ScenerySceneObjects } from './SceneryRenderer';
import { ParticlesSystem } from './Particles';
import { getTextureLibrary } from './Textures';
import { syncComposerSize } from './composerSizing';
import { COLOR_GRADE_SHADER, resolveColorGrade } from './colorGrade';

const RES_STEPS = [1.0, 0.85, 0.7, 0.6, 0.5] as const;

export class WorldRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sunLight = new THREE.DirectionalLight(0xffffff, 2.0);
  readonly hemiLight = new THREE.HemisphereLight(0xd0e6ff, 0x454d32, 0.65);

  private pmremEnv: THREE.Texture | null = null;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private colorGradePass: ShaderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private skyDome: SkyDome | null = null;
  private scenery: ScenerySceneObjects | null = null;
  readonly particles = new ParticlesSystem();

  env: EnvLighting;
  private resIdx = 0;
  private autoQualityLevel = 2;
  private frameAccum = 0;
  private frameCount = 0;
  private rollingFps = 60;
  private badStreak = 0;
  private goodStreak = 0;

  onPerfNotice?: (msg: string) => void;

  constructor(readonly canvas: HTMLCanvasElement, settings: GameSettings) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: settings.qualityTier === 'enhanced',
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.14, 1100);
    this.scene.add(this.camera);

    // Subtle PBR environment reflections for metallic finishes, rims, roll cages & puddles
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.pmremEnv = pmrem.fromScene(room, 0.04).texture;
      this.scene.environment = this.pmremEnv;
      room.dispose();
      pmrem.dispose();
    } catch {
      // Fallback safely if headless GPU lacks float textures
    }

    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight, this.sunLight.target, this.hemiLight);
    this.scene.add(this.particles.group);

    this.env = resolveEnvLighting('clear', 'forest', settings.enhanceColors);
    this.skyDome = new SkyDome(this.env);
    this.scene.add(this.skyDome.group);

    this.rebuildPost(settings);
    this.resize(settings);
  }

  private rebuildPost(settings: GameSettings): void {
    this.disposeComposer();
    if (settings.qualityTier === 'enhanced' && settings.qualityLevel >= 2) {
      try {
        const w = this.canvas.clientWidth || 1280;
        const h = this.canvas.clientHeight || 720;
        this.composer = new EffectComposer(this.renderer);
        this.renderPass = new RenderPass(this.scene, this.camera);
        this.colorGradePass = new ShaderPass(COLOR_GRADE_SHADER);
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.15, 0.32, 1.22);
        this.outputPass = new OutputPass();
        this.composer.addPass(this.renderPass);
        this.composer.addPass(this.colorGradePass);
        this.composer.addPass(this.bloomPass);
        this.composer.addPass(this.outputPass);
        this.updatePostGrade();
      } catch {
        this.composer = null;
        this.colorGradePass = null;
      }
    }
  }

  private disposeComposer(): void {
    if (this.colorGradePass) {
      this.colorGradePass.dispose();
      this.colorGradePass = null;
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.outputPass) {
      this.outputPass.dispose();
      this.outputPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.renderPass = null;
  }

  get currentResolutionScale(): number {
    return RES_STEPS[this.resIdx] ?? 1.0;
  }

  get currentFps(): number {
    return Math.round(this.rollingFps);
  }

  get effectiveQualityLevel(): number {
    return this.autoQualityLevel;
  }

  resize(settings: GameSettings): void {
    const w = Math.max(320, this.canvas.clientWidth || window.innerWidth || 1280);
    const h = Math.max(200, this.canvas.clientHeight || window.innerHeight || 720);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = settings.alwaysFullRes ? 1.0 : this.currentResolutionScale;
    this.renderer.setPixelRatio(dpr * scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      syncComposerSize(this.composer, w, h, dpr * scale);
    }
  }

  applyEnvironment(stage: StageConfig, settings: GameSettings): void {
    this.env = resolveEnvLighting(stage.weather, stage.biome, settings.enhanceColors, !!stage.rainForce);
    this.scene.background = new THREE.Color(this.env.skyHex);
    this.scene.fog = new THREE.FogExp2(this.env.fogHex, this.env.fogDensity);
    this.renderer.toneMappingExposure = this.env.exposure;
    this.scene.environmentIntensity =
      this.env.nightLights > 0.7 ? 0.06 : this.env.rainAmount > 0.2 ? 0.36 : 0.72;

    this.sunLight.color.setHex(this.env.sunHex);
    this.sunLight.intensity = this.env.sunIntensity;
    this.sunLight.castShadow = settings.shadows && this.env.shadowsEnabled;

    this.hemiLight.color.setHex(this.env.hemiSkyHex);
    this.hemiLight.groundColor.setHex(this.env.hemiGroundHex);
    this.hemiLight.intensity = this.env.hemiIntensity;
    this.updatePostGrade();

    this.skyDome?.updateLighting(this.env);
    this.scenery?.setWet(
      stage.weather === 'rain' || stage.weather === 'heavy rain' || !!stage.rainForce,
      this.env.rainAmount,
    );
  }

  private updatePostGrade(): void {
    const grade = resolveColorGrade(this.env);
    if (this.colorGradePass) {
      this.colorGradePass.uniforms.uSaturation.value = grade.saturation;
      this.colorGradePass.uniforms.uContrast.value = grade.contrast;
      this.colorGradePass.uniforms.uWarmth.value = grade.warmth;
      this.colorGradePass.uniforms.uVignette.value = grade.vignette;
    }
    if (this.bloomPass) {
      this.bloomPass.strength = this.env.nightLights > 0.7 ? 0.12 : this.env.rainAmount > 0.2 ? 0.1 : 0.15;
    }
  }

  loadStageWorld(opts: {
    stage: StageConfig;
    road: RoadData;
    roadQuery: RoadQuery;
    terrain: TerrainField;
    layout: SceneryLayout;
    settings: GameSettings;
  }): ScenerySceneObjects {
    this.clearStageWorld();
    this.applyEnvironment(opts.stage, opts.settings);
    this.autoQualityLevel = opts.settings.qualityLevel;
    this.resIdx = 0;

    const wetAmt =
      opts.stage.rainForce || opts.stage.weather === 'heavy rain'
        ? 1.0
        : opts.stage.weather === 'rain'
          ? 0.65
          : 0;
    this.scenery = buildWorldGeometry({
      stage: opts.stage,
      road: opts.road,
      roadQuery: opts.roadQuery,
      terrain: opts.terrain,
      layout: opts.layout,
      tier: opts.settings.qualityTier,
      grassDensity: opts.settings.grassDensity,
      puddlesOn: opts.settings.puddles,
      wetAmt,
      nightLights: this.env.nightLights,
    });
    this.scene.add(this.scenery.root);
    this.particles.clear();
    this.rebuildPost(opts.settings);
    this.resize(opts.settings);
    return this.scenery;
  }

  warmUp(): void {
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // Ignore WebGL quirks on warm-up
    }
  }

  clearStageWorld(): void {
    if (this.scenery) {
      this.scene.remove(this.scenery.root);
      this.scenery.dispose();
      this.scenery = null;
    }
    this.particles.clear();
  }

  updateFrame(dt: number, focusPos: THREE.Vector3, settings: GameSettings): void {
    // Track rolling FPS for Auto Quality & Dynamic Resolution
    if (dt > 0.001 && dt < 0.25) {
      this.frameAccum += dt;
      this.frameCount++;
      if (this.frameAccum >= 1.2) {
        this.rollingFps = this.frameCount / this.frameAccum;
        this.frameAccum = 0;
        this.frameCount = 0;

        if (settings.autoQuality) {
          if (this.rollingFps < settings.targetFps - 4) {
            this.badStreak++;
            this.goodStreak = 0;
            if (this.badStreak >= 2) {
              this.badStreak = 0;
              if (!settings.alwaysFullRes && this.resIdx < RES_STEPS.length - 1) {
                this.resIdx++;
                this.resize(settings);
                this.onPerfNotice?.(`Resolution ${Math.round(this.currentResolutionScale * 100)}% · lowered to keep up`);
              } else if (this.autoQualityLevel > 0) {
                this.autoQualityLevel--;
                if (this.autoQualityLevel < 2 && this.composer) this.disposeComposer();
                if (this.autoQualityLevel === 0) this.sunLight.castShadow = false;
                this.onPerfNotice?.(`Auto quality stepped down (${this.autoQualityLevel})`);
              }
            }
          } else if (this.rollingFps > settings.targetFps + 12) {
            this.goodStreak++;
            this.badStreak = 0;
            if (this.goodStreak >= 4) {
              this.goodStreak = 0;
              if (this.resIdx > 0) {
                this.resIdx--;
                this.resize(settings);
              } else if (this.autoQualityLevel < settings.qualityLevel) {
                this.autoQualityLevel++;
                if (this.autoQualityLevel >= 1) {
                  this.sunLight.castShadow = settings.shadows && this.env.shadowsEnabled;
                }
              }
            }
          }
        }
      }
    }

    // Move sun directional light & sky dome smoothly with focused car
    const [sx, sy, sz] = this.env.sunDir;
    this.sunLight.position.set(focusPos.x + sx * 120, focusPos.y + sy * 120, focusPos.z + sz * 120);
    this.sunLight.target.position.copy(focusPos);
    this.skyDome?.follow(focusPos.x, focusPos.y, focusPos.z);

    if (this.scenery) {
      const fogRange = 2.4 / Math.max(0.002, this.env.fogDensity);
      this.scenery.updateFollow(
        focusPos.x,
        focusPos.y,
        focusPos.z,
        this.camera,
        fogRange,
        this.env.nightLights,
        this.sunLight.castShadow,
      );
    }

    if (this.composer && settings.qualityTier === 'enhanced' && this.autoQualityLevel >= 2) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  getSizeVector(out: THREE.Vector2): THREE.Vector2 {
    this.renderer.getDrawingBufferSize(out);
    return out;
  }

  dispose(): void {
    this.clearStageWorld();
    this.particles.dispose();
    this.skyDome?.dispose();
    this.disposeComposer();
    if (this.pmremEnv) {
      this.pmremEnv.dispose();
      this.pmremEnv = null;
    }
    getTextureLibrary().dispose();
    this.renderer.dispose();
  }
}
