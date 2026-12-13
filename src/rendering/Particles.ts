import * as THREE from 'three';
import { roadCenterAt, type RoadData } from '../procedural/roadQuery';

export class ParticlesSystem {
  readonly group = new THREE.Group();

  // Gravel Dust / Water Roostertails
  private readonly dustN = 280;
  private readonly dustPos: Float32Array;
  private readonly dustVel: Float32Array;
  private readonly dustLife: Float32Array;
  private readonly dustAge: Float32Array;
  private readonly dustAlpha: Float32Array;
  private readonly dustSize: Float32Array;
  private readonly dustA0: Float32Array;
  private readonly dustS0: Float32Array;
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustMat: THREE.ShaderMaterial;
  private dustHead = 0;

  // Dual-Layer Slanted Rain Streaks + Surface Splashes
  private readonly rainGroup = new THREE.Group();
  private readonly rainUniforms: {
    uCam: { value: THREE.Vector3 };
    uVel: { value: THREE.Vector3 };
    uRes: { value: THREE.Vector2 };
    uT: { value: number };
    uAmb: { value: number };
    uColor: { value: THREE.Color };
    uLampPos: { value: THREE.Vector3 };
    uLampDir: { value: THREE.Vector3 };
    uLamp: { value: number };
    uLampCos: { value: number };
    uLampDist: { value: number };
    uScale: { value: number };
  };
  private readonly rainGeos: THREE.BufferGeometry[] = [];
  private readonly rainMats: THREE.ShaderMaterial[] = [];

  private readonly splashN = 360;
  private readonly splashPos: Float32Array;
  private readonly splashAge: Float32Array;
  private readonly splashLife: Float32Array;
  private readonly splashSize: Float32Array;
  private readonly splashGeo: THREE.BufferGeometry;

  constructor() {
    // 1. Dust
    const n = this.dustN;
    this.dustPos = new Float32Array(n * 3);
    this.dustVel = new Float32Array(n * 3);
    this.dustLife = new Float32Array(n);
    this.dustAge = new Float32Array(n).fill(99);
    this.dustAlpha = new Float32Array(n);
    this.dustSize = new Float32Array(n);
    this.dustA0 = new Float32Array(n);
    this.dustS0 = new Float32Array(n);

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustGeo.setAttribute('aA', new THREE.BufferAttribute(this.dustAlpha, 1));
    this.dustGeo.setAttribute('aS', new THREE.BufferAttribute(this.dustSize, 1));
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0.72, 0.64, 0.52) },
        uScale: { value: 600 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aA, aS;
        varying float vA;
        uniform float uScale;
        void main() {
          vA = aA;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aS * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.0, length(c)) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    const dustPts = new THREE.Points(this.dustGeo, this.dustMat);
    dustPts.frustumCulled = false;
    this.group.add(dustPts);

    // 2. Rain Layers & Splashes
    this.rainUniforms = {
      uCam: { value: new THREE.Vector3() },
      uVel: { value: new THREE.Vector3() },
      uRes: { value: new THREE.Vector2(1280, 720) },
      uT: { value: 0 },
      uAmb: { value: 1 },
      uColor: { value: new THREE.Color(0.84, 0.88, 0.92) },
      uLampPos: { value: new THREE.Vector3() },
      uLampDir: { value: new THREE.Vector3(1, 0, 0) },
      uLamp: { value: 0 },
      uLampCos: { value: 0.88 },
      uLampDist: { value: 140 },
      uScale: { value: 600 },
    };

    const addLayer = (count: number, box: number, ht: number, near: number, far: number, w: number, alpha: number) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
      geo.setIndex([0, 1, 2, 2, 1, 3]);
      const seed = new Float32Array(count * 4);
      for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
      geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
      geo.instanceCount = count;

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.rainUniforms,
          uBox: { value: box },
          uH: { value: ht },
          uNear: { value: near },
          uFar: { value: far },
          uW: { value: w },
          uAlpha: { value: alpha },
        },
        transparent: true,
        depthWrite: false,
        vertexShader: `
          attribute vec4 aSeed;
          uniform vec3 uCam, uVel, uLampPos, uLampDir;
          uniform vec2 uRes;
          uniform float uT, uBox, uH, uNear, uFar, uW, uAmb, uLamp, uLampCos, uLampDist;
          varying float vA;
          varying vec2 vC;
          void main() {
            float hb = uBox * 0.5;
            vec3 P;
            P.x = uCam.x + mod(aSeed.x * uBox - uCam.x, uBox) - hb;
            P.z = uCam.z + mod(aSeed.z * uBox - uCam.z, uBox) - hb;
            float fall = 9.0 + aSeed.w * 3.5;
            P.y = uCam.y + uH * 0.55 - mod(aSeed.y * uH + uT * fall, uH);
            vec3 rel = vec3(1.5 - uVel.x, -fall, 0.8 - uVel.z);
            vec3 Q = P - rel * 0.036;
            vec4 a = viewMatrix * vec4(P, 1.0);
            vec4 b = viewMatrix * vec4(Q, 1.0);
            float d = length(P - uCam);
            vA = smoothstep(uNear, uNear * 1.8, d) * (1.0 - smoothstep(uFar * 0.6, uFar, d));
            if (a.z > -0.25 || b.z > -0.25 || vA < 0.001) {
              gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
              vA = 0.0;
              vC = vec2(0.0);
              return;
            }
            vec4 ca = projectionMatrix * a;
            vec4 cb = projectionMatrix * b;
            vec2 h = uRes * 0.5;
            vec2 sa = ca.xy / ca.w * h;
            vec2 sb = cb.xy / cb.w * h;
            vec2 e = sa - sb;
            float L = length(e);
            vec2 dir = L > 0.01 ? e / L : vec2(0.0, 1.0);
            float pw = uW * projectionMatrix[1][1] * h.y / -a.z;
            float cov = min(1.0, pw / 1.2);
            pw = max(pw, 1.2);
            vec2 sPos = mix(sa, sb, position.y) + vec2(-dir.y, dir.x) * position.x * pw * 0.5 + dir * (0.5 - position.y) * pw;
            vec4 cPos = mix(ca, cb, position.y);
            gl_Position = vec4(sPos / h * cPos.w, cPos.z, cPos.w);
            vec3 lv = P - uLampPos;
            float dl = max(0.01, length(lv));
            float lit = smoothstep(uLampCos, uLampCos + 0.1, dot(lv / dl, uLampDir)) * pow(max(0.0, 1.0 - dl / uLampDist), 1.35) * uLamp;
            vA *= cov * min(3.0, uAmb + lit);
            vC = position.xy;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uAlpha;
          varying float vA;
          varying vec2 vC;
          void main() {
            float a = (1.0 - vC.x * vC.x) * (1.0 - vC.y * 0.45) * uAlpha * vA;
            if (a < 0.003) discard;
            gl_FragColor = vec4(uColor, min(0.9, a));
          }
        `,
      });
      this.rainGeos.push(geo);
      this.rainMats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      this.rainGroup.add(m);
    };

    addLayer(12000, 38, 22, 0.9, 24, 0.011, 0.34);
    addLayer(6000, 110, 38, 16, 56, 0.028, 0.15);

    this.splashPos = new Float32Array(this.splashN * 3);
    this.splashAge = new Float32Array(this.splashN).fill(1);
    this.splashLife = new Float32Array(this.splashN).fill(1);
    this.splashSize = new Float32Array(this.splashN);
    this.splashGeo = new THREE.BufferGeometry();
    this.splashGeo.setAttribute('position', new THREE.BufferAttribute(this.splashPos, 3));
    this.splashGeo.setAttribute('aAge', new THREE.BufferAttribute(this.splashAge, 1));
    this.splashGeo.setAttribute('aSize', new THREE.BufferAttribute(this.splashSize, 1));
    const splashMat = new THREE.ShaderMaterial({
      uniforms: { ...this.rainUniforms, uAlpha: { value: 0.52 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aAge, aSize;
        uniform float uScale, uAmb, uLamp, uLampCos, uLampDist;
        uniform vec3 uLampPos, uLampDir;
        varying float vA, vK;
        void main() {
          vec3 P = position;
          vec4 mv = modelViewMatrix * vec4(P, 1.0);
          gl_PointSize = aSize * (0.7 + aAge * 0.9) * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
          vec3 lv = P - uLampPos;
          float dl = max(0.01, length(lv));
          float lit = smoothstep(uLampCos, uLampCos + 0.1, dot(lv / dl, uLampDir)) * pow(max(0.0, 1.0 - dl / uLampDist), 1.35) * uLamp;
          vK = aAge;
          vA = step(aAge, 0.999) * min(2.6, uAmb + lit) * smoothstep(1.5, 4.0, -mv.z);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying float vA, vK;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float ring = smoothstep(0.16, 0.0, abs(length(vec2(c.x, (c.y - 0.5) * 2.6)) - (0.25 + vK * 0.6)));
          float crown = smoothstep(0.22, 0.0, abs(c.x)) * smoothstep(0.5, 0.3, c.y) * smoothstep(-0.6 + vK * 0.8, 0.0, c.y) * (1.0 - vK);
          float a = max(ring * (1.0 - vK * 0.7), crown * 0.8) * uAlpha * vA;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, min(0.9, a));
        }
      `,
    });
    this.rainGeos.push(this.splashGeo);
    this.rainMats.push(splashMat);
    const sPts = new THREE.Points(this.splashGeo, splashMat);
    sPts.frustumCulled = false;
    this.rainGroup.add(sPts);
    this.rainGroup.visible = false;
    this.group.add(this.rainGroup);
  }

  emitDust(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, alpha: number, life: number): void {
    const i = this.dustHead;
    this.dustHead = (this.dustHead + 1) % this.dustN;
    this.dustPos[i * 3] = x;
    this.dustPos[i * 3 + 1] = y;
    this.dustPos[i * 3 + 2] = z;
    this.dustVel[i * 3] = vx;
    this.dustVel[i * 3 + 1] = vy;
    this.dustVel[i * 3 + 2] = vz;
    this.dustAge[i] = 0;
    this.dustLife[i] = life;
    this.dustA0[i] = alpha;
    this.dustS0[i] = size;
  }

  update(opts: {
    dt: number;
    camera: THREE.PerspectiveCamera;
    rendererSize: THREE.Vector2;
    carPos: THREE.Vector3;
    carHeading: number;
    carVelWorld: THREE.Vector3;
    carSlip: number;
    carSpeed: number;
    carAir: number;
    offroad: boolean;
    rainAmt: number;
    nightAmt: number;
    lampPos: THREE.Vector3;
    lampDir: THREE.Vector3;
    lampPower: number;
    hiBeam: boolean;
    road: RoadData;
    carS: number;
  }): void {
    const { dt } = opts;
    this.dustMat.uniforms.uScale.value = opts.rendererSize.y * 0.85;
    this.dustMat.uniforms.uColor.value.setRGB(
      opts.rainAmt > 0.2 ? 0.56 : 0.72,
      opts.rainAmt > 0.2 ? 0.6 : 0.64,
      opts.rainAmt > 0.2 ? 0.64 : 0.52,
    );

    // Emit wheel gravel/water plumes
    if (opts.carAir < 0.08 && opts.carSpeed > 4 && (opts.carSlip > 1.2 || opts.offroad || opts.rainAmt > 0.2)) {
      const fx = Math.cos(opts.carHeading);
      const fz = Math.sin(opts.carHeading);
      const emitChance = Math.min(1, opts.carSpeed * 0.028 + opts.carSlip * 0.14);
      if (Math.random() < emitChance) {
        for (const s of [-0.78, 0.78]) {
          const px = opts.carPos.x - fx * 1.35 - fz * s;
          const pz = opts.carPos.z - fz * 1.35 + fx * s;
          this.emitDust(
            px,
            opts.carPos.y + 0.16,
            pz,
            -fx * opts.carSpeed * 0.18 + (Math.random() - 0.5) * 2.2,
            0.9 + Math.random() * 1.6,
            -fz * opts.carSpeed * 0.18 + (Math.random() - 0.5) * 2.2,
            0.45 + Math.min(0.8, opts.carSlip * 0.12),
            opts.rainAmt > 0.2 ? 0.24 : 0.34,
            0.45 + Math.random() * 0.4,
          );
        }
      }
    }

    for (let i = 0; i < this.dustN; i++) {
      if (this.dustAge[i] >= this.dustLife[i]) {
        this.dustAlpha[i] = 0;
        continue;
      }
      this.dustAge[i] += dt;
      const k = Math.min(1, this.dustAge[i] / this.dustLife[i]);
      const dm = Math.max(0, 1 - dt * 1.8);
      this.dustPos[i * 3] += this.dustVel[i * 3] * dt;
      this.dustPos[i * 3 + 1] += this.dustVel[i * 3 + 1] * dt;
      this.dustPos[i * 3 + 2] += this.dustVel[i * 3 + 2] * dt;
      this.dustVel[i * 3] *= dm;
      this.dustVel[i * 3 + 1] = this.dustVel[i * 3 + 1] * dm + 0.45 * dt;
      this.dustVel[i * 3 + 2] *= dm;
      this.dustAlpha[i] = this.dustA0[i] * (1 - k) * (1 - k);
      this.dustSize[i] = this.dustS0[i] * (1 + k * 2.4);
    }
    this.dustGeo.attributes.position.needsUpdate = true;
    this.dustGeo.attributes.aA.needsUpdate = true;
    this.dustGeo.attributes.aS.needsUpdate = true;

    // Rain visibility & headlight cone scatter
    this.rainGroup.visible = opts.rainAmt > 0.05;
    if (this.rainGroup.visible) {
      this.rainUniforms.uT.value = (this.rainUniforms.uT.value + dt) % 1000;
      this.rainUniforms.uCam.value.copy(opts.camera.position);
      this.rainUniforms.uVel.value.copy(opts.carVelWorld);
      this.rainUniforms.uRes.value.copy(opts.rendererSize);
      this.rainUniforms.uScale.value = opts.rendererSize.y * 0.85;
      this.rainUniforms.uAmb.value = opts.rainAmt * (opts.nightAmt > 0.55 ? 0.16 : 0.42);
      this.rainUniforms.uLampPos.value.copy(opts.lampPos);
      this.rainUniforms.uLampDir.value.copy(opts.lampDir);
      this.rainUniforms.uLamp.value = opts.lampPower * (opts.hiBeam ? 0.035 : 0.022);
      this.rainUniforms.uLampCos.value = opts.hiBeam ? 0.84 : 0.88;
      this.rainUniforms.uLampDist.value = opts.hiBeam ? 230 : 120;

      for (let i = 0; i < this.splashN; i++) {
        if (this.splashAge[i] < 1) {
          this.splashAge[i] = Math.min(1, this.splashAge[i] + dt / this.splashLife[i]);
          continue;
        }
        if (Math.random() > 0.42 * opts.rainAmt) continue;
        const p = roadCenterAt(opts.road, opts.carS - 5 + Math.random() * 52);
        const lat = (Math.random() * 2 - 1) * 3.6;
        this.splashPos[i * 3] = p.x - Math.sin(p.h) * lat;
        this.splashPos[i * 3 + 1] = p.y + 0.05;
        this.splashPos[i * 3 + 2] = p.z + Math.cos(p.h) * lat;
        this.splashAge[i] = 0;
        this.splashLife[i] = 0.12 + Math.random() * 0.12;
        this.splashSize[i] = 0.11 + Math.random() * 0.09;
      }
      this.splashGeo.attributes.position.needsUpdate = true;
      this.splashGeo.attributes.aAge.needsUpdate = true;
      this.splashGeo.attributes.aSize.needsUpdate = true;
    }
  }

  clear(): void {
    this.dustAge.fill(99);
    this.dustAlpha.fill(0);
    this.splashAge.fill(1);
  }

  dispose(): void {
    this.dustGeo.dispose();
    this.dustMat.dispose();
    for (const g of this.rainGeos) g.dispose();
    for (const m of this.rainMats) m.dispose();
  }
}
