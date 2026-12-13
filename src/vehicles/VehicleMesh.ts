import * as THREE from 'three';
import { clamp, TAU } from '../core/math';
import { FINISH_DEFS, type VehicleLook } from '../config/customization';
import type { BodyStyle, VehicleConfig } from '../config/vehicles';
import { getTextureLibrary } from '../rendering/Textures';
import { buildCockpitRig, type CockpitRig } from './CockpitBuilder';
import { makeRod, makeRoundedBox, makeTubePath, MergeBucket } from './MeshHelpers';

interface ShellSpec {
  frontX: number;
  rearX: number;
  width: number;
  hoodY: number;
  roofY: number;
  waistY: number;
  glassSlant: number;
  fastback: boolean;
}

const SHELL_SPECS: Record<BodyStyle, ShellSpec> = {
  hatch: { frontX: 1.92, rearX: -1.68, width: 0.88, hoodY: 0.88, roofY: 1.44, waistY: 0.92, glassSlant: 0.08, fastback: false },
  saloon: { frontX: 2.02, rearX: -1.96, width: 0.88, hoodY: 0.86, roofY: 1.42, waistY: 0.91, glassSlant: 0.14, fastback: false },
  coupe: { frontX: 2.05, rearX: -1.86, width: 0.91, hoodY: 0.82, roofY: 1.36, waistY: 0.87, glassSlant: 0.25, fastback: true },
  truck: { frontX: 2.18, rearX: -2.2, width: 0.96, hoodY: 1.06, roofY: 1.56, waistY: 1.08, glassSlant: 0.06, fastback: false },
  raid: { frontX: 2.06, rearX: -1.92, width: 0.93, hoodY: 0.96, roofY: 1.44, waistY: 0.98, glassSlant: 0.18, fastback: true },
  retro: { frontX: 2.04, rearX: -1.84, width: 0.94, hoodY: 0.85, roofY: 1.39, waistY: 0.89, glassSlant: 0.16, fastback: false },
  rally: { frontX: 1.98, rearX: -1.78, width: 0.93, hoodY: 0.86, roofY: 1.41, waistY: 0.90, glassSlant: 0.18, fastback: false },
  supercar: { frontX: 2.1, rearX: -1.96, width: 0.96, hoodY: 0.76, roofY: 1.3, waistY: 0.84, glassSlant: 0.34, fastback: true },
};

function makeNumberTex(num: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f3ed';
  g.fillRect(6, 6, 244, 148);
  g.lineWidth = 7;
  g.strokeStyle = '#181a1e';
  g.strokeRect(6, 6, 244, 148);
  g.fillStyle = '#181a1e';
  g.font = `900 ${num.length > 2 ? 96 : 120}px Arial Black, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(num || '1', 128, 86);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeLiveryTex(L: VehicleLook): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = L.paint;
  g.fillRect(0, 0, 512, 256);

  if (L.livery === 'band') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(0, 128, 512, 34);
    g.fillStyle = L.liveryColor2;
    g.fillRect(0, 120, 512, 8);
    g.fillRect(0, 162, 512, 8);
  } else if (L.livery === 'stripes') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(0, 12, 512, 60);
    g.fillStyle = L.liveryColor2;
    g.fillRect(0, 72, 512, 12);
  } else if (L.livery === 'split') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(0, 152, 512, 104);
    g.fillStyle = L.liveryColor2;
    g.fillRect(0, 144, 512, 8);
  } else if (L.livery === 'slash') {
    g.fillStyle = L.liveryColor1;
    g.beginPath();
    g.moveTo(140, 256);
    g.lineTo(290, 0);
    g.lineTo(395, 0);
    g.lineTo(245, 256);
    g.closePath();
    g.fill();
    g.fillStyle = L.liveryColor2;
    g.beginPath();
    g.moveTo(245, 256);
    g.lineTo(395, 0);
    g.lineTo(422, 0);
    g.lineTo(272, 256);
    g.closePath();
    g.fill();
  } else if (L.livery === 'swoosh') {
    g.fillStyle = L.liveryColor1;
    g.beginPath();
    g.moveTo(40, 210);
    g.quadraticCurveTo(256, 170, 512, 70);
    g.lineTo(512, 145);
    g.quadraticCurveTo(256, 215, 40, 240);
    g.closePath();
    g.fill();
  } else if (L.livery === 'twin') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(0, 134, 512, 10);
    g.fillStyle = L.liveryColor2;
    g.fillRect(0, 148, 512, 8);
  } else if (L.livery === 'roof') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(100, 0, 210, 54);
  } else if (L.livery === 'raid' || L.livery === 'classic') {
    g.fillStyle = L.liveryColor1;
    g.fillRect(0, 118, 512, 26);
    g.fillStyle = L.liveryColor2;
    g.beginPath();
    g.moveTo(220, 256);
    g.lineTo(330, 0);
    g.lineTo(360, 0);
    g.lineTo(250, 256);
    g.closePath();
    g.fill();
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Build smooth extruded multi-station car body shell + windshield/windows */
function buildLoftedBody(spec: ShellSpec): {
  frontBody: THREE.BufferGeometry;
  rearBody: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
} {
  // Construct 2D side silhouette extruded cleanly with chamfered tumblehome width curve
  const buildHalf = (xStart: number, xEnd: number, isFront: boolean): THREE.BufferGeometry => {
    const segsX = isFront ? 8 : 10;
    const profPts = 8; // From rocker bottom up over shoulder, roof center and back down
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];

    for (let ix = 0; ix <= segsX; ix++) {
      const fx = ix / segsX;
      const x = xStart + (xEnd - xStart) * fx;

      // Cross-section profile height & width at station X
      let topY = spec.roofY;
      let shoulderW = spec.width;
      let roofW = spec.width * 0.78;
      if (x > 0.72) {
        const hn = clamp((x - 0.72) / (spec.frontX - 0.72), 0, 1);
        topY = spec.hoodY * (1 - hn * 0.18) + (1 - hn) * 0.14;
        shoulderW = spec.width * (1 - hn * 0.08);
        roofW = shoulderW * 0.92;
      } else if (x > 0.05) {
        // Windscreen slope up to roof header
        const wn = (x - 0.05) / 0.67;
        topY = spec.roofY - wn * (spec.roofY - spec.hoodY - 0.14);
        roofW = spec.width * (0.78 + wn * 0.12);
      } else if (x < -0.95) {
        const rn = clamp((-0.95 - x) / (-0.95 - spec.rearX), 0, 1);
        if (spec.fastback) {
          topY = spec.roofY - rn * (spec.roofY - spec.waistY - 0.05);
        } else {
          topY = x < -1.35 ? spec.waistY + 0.06 - rn * 0.06 : spec.roofY - rn * 0.08;
        }
        shoulderW = spec.width * (1 - rn * 0.07);
        roofW = shoulderW * 0.85;
      }

      const rockerY = 0.21;
      const waistY = Math.min(topY - 0.04, spec.waistY);
      const sec: [number, number][] = [
        [rockerY, shoulderW * 0.95],
        [rockerY + 0.18, shoulderW],
        [waistY, shoulderW],
        [topY - 0.04, lerp(shoulderW, roofW, 0.7)],
        [topY, roofW * 0.5],
        [topY, -roofW * 0.5],
        [topY - 0.04, -lerp(shoulderW, roofW, 0.7)],
        [waistY, -shoulderW],
        [rockerY + 0.18, -shoulderW],
        [rockerY, -shoulderW * 0.95],
      ];

      const u = (x - spec.rearX) / (spec.frontX - spec.rearX);
      for (let j = 0; j < sec.length; j++) {
        pos.push(x, sec[j][0], sec[j][1]);
        const v = j / (sec.length - 1);
        uv.push(u, v < 0.5 ? 1 - v * 2 : (v - 0.5) * 2);
      }
      if (ix < segsX) {
        const stride = sec.length;
        for (let j = 0; j < stride - 1; j++) {
          const a = ix * stride + j;
          const b = (ix + 1) * stride + j;
          const c = b + 1;
          const d = a + 1;
          idx.push(a, d, b, b, d, c);
        }
      }
    }
    // Cap front nose & rear tailgate cross-sections so zero hollow floor/undercarriage gaps appear
    const capStation = (stIdx: number, reverseWinding: boolean) => {
      const base = stIdx * 10;
      const pairs: [number, number][] = [
        [0, 9],
        [1, 8],
        [2, 7],
        [3, 6],
        [4, 5],
      ];
      for (let k = 0; k < pairs.length - 1; k++) {
        const [a, d] = pairs[k];
        const [b, c] = pairs[k + 1];
        if (reverseWinding) {
          idx.push(base + a, base + b, base + d, base + d, base + b, base + c);
        } else {
          idx.push(base + a, base + d, base + b, base + d, base + c, base + b);
        }
      }
    };
    if (isFront) capStation(segsX, true);
    else capStation(0, false);
    void profPts;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // Front bonnet + nose sits in Layer 0/1 so visible out the windscreen from Cockpit!
  const frontBody = buildHalf(0.70, spec.frontX, true);
  // Cabin shell sits in Layer 1 (exterior / chase / cast shadow; hidden from internal camera Layer 2)
  const rearBody = buildHalf(spec.rearX, 0.72, false);

  // Exterior tinted windshield & side/rear greenhouse glass on Layer 1
  const glass = new THREE.BoxGeometry(1.65, spec.roofY - spec.waistY - 0.05, spec.width * 1.72);
  glass.translate(-0.22, (spec.roofY + spec.waistY) * 0.5, 0);

  return { frontBody, rearBody, glass };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface VehicleRig {
  root: THREE.Group;
  chassis: THREE.Group;
  extGroup: THREE.Group;
  cabGroup: THREE.Group;
  cockpit: CockpitRig;
  wheels: { pivot: THREE.Group; spin: THREE.Group; isFront: boolean; baseY: number }[];
  spot: THREE.SpotLight;
  hiSpot: THREE.SpotLight;
  podGlows: THREE.Sprite[];
  brakeMat: THREE.MeshBasicMaterial;
  lampMat: THREE.MeshBasicMaterial;
  podLensMat: THREE.MeshBasicMaterial;
  exFlame: THREE.Mesh;
  updateLook: (look: VehicleLook) => void;
  updateRuntime: (opts: {
    x: number;
    y: number;
    z: number;
    heading: number;
    pitch: number;
    roll: number;
    steer: number;
    steerNorm: number;
    wheelSpin: readonly [number, number, number, number];
    suspensionCompression?: readonly [number, number, number, number];
    braking: boolean;
    highBeam: boolean;
    nightLights: number;
    shifting: number;
    hbPull: number;
    throttle: number;
    rpmFrac: number;
    isCountdown: boolean;
    coDriverYawTarget: number;
    roadAheadPts?: { dx: number; dz: number }[];
    speedKmh: number;
    rpm: number;
    gear: number;
    distKm: number;
    timeSec: number;
    rainAmt: number;
    wipersOn: boolean;
    dt: number;
  }) => { wiperEvent: 0 | 1 | 2; wiperDelta: number };
  dispose: () => void;
}

export function buildVehicleRig(car: VehicleConfig, look: VehicleLook): VehicleRig {
  const T = getTextureLibrary();
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  chassis.rotation.order = 'YXZ';
  root.add(chassis);

  const extGroup = new THREE.Group();
  const cabGroup = new THREE.Group();
  chassis.add(extGroup, cabGroup);

  const ride = car.rideHeight;
  extGroup.position.y = ride;
  cabGroup.position.y = ride;

  const spec = SHELL_SPECS[car.body] ?? SHELL_SPECS.hatch;
  const ownMats: THREE.Material[] = [];
  const reg = <M extends THREE.Material>(m: M): M => {
    ownMats.push(m);
    return m;
  };
  const lin = (hex: string) => new THREE.Color(hex).convertSRGBToLinear();
  const std = (p: THREE.MeshStandardMaterialParameters) =>
    reg(new THREE.MeshStandardMaterial(p));

  const fn = FINISH_DEFS[look.finish] ?? FINISH_DEFS.gloss;
  let liveryTex = makeLiveryTex(look);
  const paintM = std({
    color: 0xffffff,
    map: liveryTex,
    roughness: fn.roughness,
    metalness: fn.metalness,
    envMapIntensity: fn.env,
    side: THREE.DoubleSide,
  });
  const blackM = std({ color: 0x0c0d10, roughness: 0.58 });
  const satinM = std({ color: 0x181a1f, roughness: 0.42 });
  const aluM = std({ color: 0xb9bdc2, metalness: 0.92, roughness: 0.28 });
  const accentM = std({ color: lin(look.liveryColor1), roughness: 0.28 });
  const tyreM = std({ color: 0x16171a, roughness: 0.9 });
  const treadM = std({ color: 0x1c1d21, roughness: 0.96 });
  const rimM = std({ color: lin(look.rimColor), metalness: 0.55, roughness: 0.32 });
  const discM = std({ color: 0x8e9399, metalness: 0.9, roughness: 0.42 });
  const calM = std({ color: lin(look.liveryColor1), roughness: 0.35 });
  const flapM = std({ color: 0xffffff, map: T.mudflapMap, roughness: 0.88, side: THREE.DoubleSide });
  const plateM = std({ color: 0xffffff, map: T.plateMap, roughness: 0.5 });
  const grilleM = std({ color: 0xffffff, map: T.honeyGrille, roughness: 0.72 });
  const glassExtM = std({
    color: 0x0b1015,
    roughness: 0.04,
    metalness: 0.1,
    transparent: true,
    opacity: 0.76,
    envMapIntensity: 1.5,
  });

  const lampColor = look.lamps === 'yellow' ? 0xffd04a : 0xfff5dc;
  const lampMat = reg(new THREE.MeshBasicMaterial({ color: lampColor }));
  const podLensMat = reg(new THREE.MeshBasicMaterial({ color: 0x565448 }));
  const brakeMat = reg(new THREE.MeshBasicMaterial({ color: 0xd0180e }));

  // Build Lofted Shell
  const { frontBody, rearBody, glass } = buildLoftedBody(spec);
  const fMesh = new THREE.Mesh(frontBody, paintM);
  fMesh.castShadow = fMesh.receiveShadow = true;
  extGroup.add(fMesh); // Front bonnet visible from both Layer 0 & Cockpit!

  const rMesh = new THREE.Mesh(rearBody, paintM);
  rMesh.castShadow = rMesh.receiveShadow = true;
  cabGroup.add(rMesh);

  const glMesh = new THREE.Mesh(glass, glassExtM);
  glMesh.renderOrder = 2;
  cabGroup.add(glMesh);

  // Door Number Boards (both left & right flanks in cabGroup)
  let numTex = makeNumberTex(look.number);
  const numMat = reg(
    new THREE.MeshBasicMaterial({ map: numTex, transparent: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  for (const s of [-1, 1]) {
    const nb = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.36), numMat);
    nb.position.set(0.0, spec.waistY - 0.16, s * (spec.width + 0.014));
    nb.rotation.y = s > 0 ? 0 : Math.PI;
    cabGroup.add(nb);
  }

  // Detail merge buckets (ext = Layer 0 visible, cab = Layer 1 outside only)
  const extB = new Map<THREE.Material, MergeBucket>();
  const cabB = new Map<THREE.Material, MergeBucket>();
  const bkE = (m: THREE.Material) => extB.get(m) ?? extB.set(m, new MergeBucket()).get(m)!;
  const bkC = (m: THREE.Material) => cabB.get(m) ?? cabB.set(m, new MergeBucket()).get(m)!;

  // Nose: headlights, fog lamps, grille, alloy sump guard, tow hook, plate
  const F = spec.frontX;
  const Rr = spec.rearX;
  for (const s of [-1, 1]) {
    const z = s * 0.56;
    const x = F - 0.05;
    bkE(satinM).add(makeRoundedBox(0.14, 0.13, 0.3, 0.03), [x, spec.hoodY - 0.18, z], [0, s * 0.14, 0]);
    bkE(lampMat).add(new THREE.CircleGeometry(0.05, 14).rotateY(Math.PI / 2), [x + 0.075, spec.hoodY - 0.18, z - s * 0.05], [0, s * 0.14, 0]);
    bkE(satinM).add(new THREE.TorusGeometry(0.048, 0.012, 6, 14).rotateY(Math.PI / 2), [F + 0.01, 0.42, s * 0.45]);
  }
  bkE(grilleM).add(new THREE.PlaneGeometry(0.76, 0.16).rotateY(Math.PI / 2), [F + 0.005, spec.hoodY - 0.22, 0]);
  bkE(aluM).add(makeRoundedBox(0.56, 0.02, 1.3, 0.008), [F - 0.22, 0.24, 0], [0, 0, 0.1]);
  bkE(accentM).add(new THREE.TorusGeometry(0.04, 0.012, 6, 10), [F + 0.03, 0.3, 0.38], [Math.PI / 2, 0, 0]);
  bkE(plateM).add(new THREE.PlaneGeometry(0.5, 0.12).rotateY(Math.PI / 2), [F + 0.01, 0.48, -0.1]);

  // Bonnet vents
  if (car.body !== 'truck') {
    for (const s of [-1, 1]) {
      bkE(blackM).add(makeRoundedBox(0.32, 0.025, 0.2, 0.01), [1.22, spec.hoodY - 0.04, s * 0.34], [0, 0, -0.08]);
    }
  }

  // Flares, Mudflaps & Wheel Arches
  const axPositions: [number, number, boolean][] = [
    [1.26, car.trackWidth, true],
    [1.26, -car.trackWidth, true],
    [-1.28, car.trackWidth, false],
    [-1.28, -car.trackWidth, false],
  ];
  const wR = 0.34 * car.wheelScale;
  for (const [ax, az, isF] of axPositions) {
    const s = Math.sign(az);
    const target = isF ? bkE : bkC;
    if (car.flares) {
      target(blackM).add(
        new THREE.TorusGeometry(wR + 0.08, 0.04, 6, 18, Math.PI).scale(1, 1, 0.75),
        [ax, wR - ride + 0.04, s * (spec.width - 0.03)],
      );
    }
    target(flapM).add(
      new THREE.PlaneGeometry(0.28, 0.30).rotateY(Math.PI / 2),
      [ax - wR - 0.12, 0.20, s * (car.trackWidth + 0.01)],
    );
  }

  // Tail: lamps, rear diffuser, plate, exhaust tip + exhaust backfire flame
  for (const s of [-1, 1]) {
    bkC(brakeMat).add(makeRoundedBox(0.03, 0.11, 0.28, 0.01), [Rr - 0.012, spec.waistY - 0.16, s * 0.48]);
    bkC(satinM).add(makeRoundedBox(0.04, 0.13, 0.31, 0.015), [Rr + 0.005, spec.waistY - 0.16, s * 0.48]);
  }
  bkC(blackM).add(makeRoundedBox(0.28, 0.08, 1.34, 0.02), [Rr + 0.1, 0.26, 0]);
  bkC(aluM).add(new THREE.CylinderGeometry(0.06, 0.055, 0.3, 14, 1, true).rotateZ(Math.PI / 2), [Rr + 0.05, 0.3, 0.42]);
  bkC(plateM).add(new THREE.PlaneGeometry(0.5, 0.12).rotateY(-Math.PI / 2), [Rr - 0.01, 0.56, 0]);

  const flameGeo = new THREE.ConeGeometry(0.085, 0.42, 8).rotateZ(Math.PI / 2);
  const flameMat = reg(new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.9 }));
  const exFlame = new THREE.Mesh(flameGeo, flameMat);
  exFlame.position.set(Rr - 0.16, 0.3, 0.42);
  exFlame.visible = false;
  extGroup.add(exFlame);

  // Roof scoop & rear aero wings
  bkC(blackM).add(makeRoundedBox(0.34, 0.07, 0.28, 0.02), [-0.22, spec.roofY + 0.025, 0]);
  if (car.wing === 'small') {
    bkC(satinM).add(makeRoundedBox(0.45, 0.045, 1.48, 0.015), [Rr + 0.18, spec.roofY - 0.02, 0], [0, 0, 0.1]);
  } else if (car.wing === 'big') {
    bkC(satinM).add(makeRoundedBox(0.56, 0.055, 1.88, 0.02), [Rr + 0.14, spec.roofY + 0.12, 0], [0, 0, 0.12]);
    bkC(accentM).add(makeRoundedBox(0.48, 0.03, 1.82, 0.01), [Rr + 0.08, spec.roofY + 0.19, 0], [0, 0, 0.16]);
    for (const s of [-1, 1]) {
      bkC(accentM).add(makeRoundedBox(0.62, 0.4, 0.024, 0.01), [Rr + 0.12, spec.roofY + 0.06, s * 0.94]);
      bkC(blackM).add(makeRoundedBox(0.06, 0.54, 0.045, 0.015), [Rr + 0.22, spec.roofY - 0.14, s * 0.44]);
    }
  } else if (car.wing === 'lip' || car.wing === 'duck') {
    bkC(satinM).add(makeRoundedBox(0.28, 0.04, 1.44, 0.015), [Rr + 0.1, spec.waistY + 0.06, 0], [0, 0, -0.24]);
  }

  // Raid bullbar, rack, snorkel
  if (car.bullbar) {
    const bx = F + 0.1;
    for (const z of [-0.55, 0.55]) {
      bkE(satinM).add(makeRod([bx, 0.26, z], [bx, 0.98, z], 0.034, 8));
      bkE(satinM).add(makeRod([bx, 0.26, z], [F - 0.1, 0.26, z], 0.03, 8));
    }
    bkE(satinM).add(makeTubePath([[bx, 0.98, -0.55], [bx + 0.04, 1.02, 0], [bx, 0.98, 0.55]], 0.034, 14));
  }
  if (car.rack) {
    const ry = spec.roofY + 0.1;
    for (const z of [-0.62, 0.62]) bkC(satinM).add(makeRod([-1.75, ry, z], [-0.05, ry, z], 0.022, 8));
    for (const x of [-1.7, -1.1, -0.55]) bkC(satinM).add(makeRod([x, ry, -0.62], [x, ry, 0.62], 0.018, 8));
  }
  if (car.snorkel) {
    bkE(blackM).add(makeTubePath([[1.2, 0.88, 0.92], [0.7, 0.96, 0.92], [0.16, 1.28, 0.88], [0.12, 1.48, 0.88]], 0.048, 16));
  }

  // Aux Lamp Pods (hood or roof mounted) + Additive Halo Glows
  const podGlows: THREE.Sprite[] = [];
  if (car.pods > 0) {
    const podZ = car.pods === 4 ? [-0.58, -0.2, 0.2, 0.58] : [-0.42, 0.42];
    const onRoof = car.body === 'truck';
    const px = onRoof ? 0.15 : F - 0.42;
    const py = onRoof ? spec.roofY + 0.12 : spec.hoodY + 0.04;
    const grp = onRoof ? cabGroup : extGroup;
    const pb = onRoof ? bkC : bkE;
    pb(satinM).add(makeRoundedBox(0.12, 0.045, car.pods === 4 ? 1.32 : 0.98, 0.012), [px - 0.06, py - 0.06, 0]);
    const glowMat = reg(
      new THREE.SpriteMaterial({
        map: T.glowSprite,
        color: 0xfff3dc,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    for (const z of podZ) {
      pb(satinM).add(new THREE.CylinderGeometry(0.1, 0.08, 0.14, 16).rotateZ(Math.PI / 2), [px - 0.04, py, z]);
      pb(aluM).add(new THREE.TorusGeometry(0.098, 0.012, 6, 18).rotateY(Math.PI / 2), [px + 0.032, py, z]);
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.092, 16).rotateY(Math.PI / 2), podLensMat);
      l.position.set(px + 0.034, py, z);
      grp.add(l);
      const gl = new THREE.Sprite(glowMat);
      gl.position.set(px + 0.09, py, z);
      gl.scale.setScalar(0.75);
      gl.visible = false;
      gl.layers.set(1);
      cabGroup.add(gl);
      podGlows.push(gl);
    }
  }

  // Wheels: Chunky gravel tyres, 6-spoke rally rims, vented rotors, painted calipers
  const ws = car.wheelScale;
  const tyreGeo = new THREE.CylinderGeometry(0.335 * ws, 0.335 * ws, 0.24 * ws, 24);
  tyreGeo.rotateX(Math.PI / 2);
  const rimBucket = new MergeBucket();
  rimBucket.add(new THREE.CylinderGeometry(0.2 * ws, 0.2 * ws, 0.17 * ws, 20, 1, true).rotateX(Math.PI / 2));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    rimBucket.add(makeRoundedBox(0.03, 0.15 * ws, 0.025, 0.008), [Math.cos(a) * 0.11 * ws, Math.sin(a) * 0.11 * ws, 0.07 * ws], [0, 0, a - Math.PI / 2]);
  }
  const sharedRimMesh = rimBucket.buildMesh(rimM)!;
  const rimGeo = sharedRimMesh.geometry;
  sharedRimMesh.visible = false;

  const wheels: VehicleRig['wheels'] = [];
  for (const [ax, az, isF] of axPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(ax, 0.34 * ws - ride, az);
    const spin = new THREE.Group();
    pivot.add(spin);
    const tMesh = new THREE.Mesh(tyreGeo, tyreM);
    tMesh.castShadow = true;
    const rMeshWheel = new THREE.Mesh(rimGeo, rimM);
    if (az < 0) rMeshWheel.scale.z = -1;
    const dMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * ws, 0.15 * ws, 0.026, 20).rotateX(Math.PI / 2), discM);
    const treadRing = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * ws, 0.34 * ws, 0.22 * ws, 20, 1, true).rotateX(Math.PI / 2), treadM);
    const cal = new THREE.Mesh(makeRoundedBox(0.11 * ws, 0.065, 0.045, 0.012), calM);
    cal.position.set(-0.08 * ws, 0.09 * ws, az > 0 ? 0.02 : -0.02);
    cal.rotation.z = 0.6;
    spin.add(tMesh, rMeshWheel, dMesh, treadRing);
    pivot.add(cal);
    extGroup.add(pivot);
    wheels.push({ pivot, spin, isFront: isF, baseY: pivot.position.y });
  }

  // Finalize static exterior & cab buckets
  for (const [mat, bk] of extB.entries()) bk.buildMesh(mat, extGroup, true);
  for (const [mat, bk] of cabB.entries()) bk.buildMesh(mat, cabGroup, true);

  // Soft contact blob shadow on Layer 1
  const blobShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.7, 2.45).rotateX(-Math.PI / 2),
    reg(new THREE.MeshBasicMaterial({ map: T.blobShadow, transparent: true, depthWrite: false })),
  );
  blobShadow.position.y = 0.04;
  chassis.add(blobShadow);

  // Spotlights (mounted right at bumper nose so hood doesn't catch spurious hotspot from cockpit)
  const spot = new THREE.SpotLight(0xfff1d0, 0, 155, 0.48, 0.56, 1.1);
  spot.position.set(F + 0.08, 0.85 + ride, 0);
  spot.target.position.set(42, -2.5, 0);
  chassis.add(spot, spot.target);

  const hiSpot = new THREE.SpotLight(0xf2f6ff, 0, 340, 0.38, 0.45, 0.95);
  hiSpot.position.set(F + 0.12, 0.92 + ride, 0);
  hiSpot.target.position.set(78, -1.5, 0);
  chassis.add(hiSpot, hiSpot.target);

  // Assign layers: cabGroup (Layer 1 outside view only), cockpit (Layer 2 interior view only)
  cabGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) o.layers.set(1);
  });
  blobShadow.layers.set(1);

  const cockpit = buildCockpitRig(car, look, paintM);
  cockpit.group.position.y = ride;
  chassis.add(cockpit.group);

  const updateLook: VehicleRig['updateLook'] = (L) => {
    const fin = FINISH_DEFS[L.finish] ?? FINISH_DEFS.gloss;
    paintM.roughness = fin.roughness;
    paintM.metalness = fin.metalness;
    paintM.envMapIntensity = fin.env;

    liveryTex.dispose();
    liveryTex = makeLiveryTex(L);
    paintM.map = liveryTex;
    paintM.needsUpdate = true;

    numTex.dispose();
    numTex = makeNumberTex(L.number);
    numMat.map = numTex;
    numMat.needsUpdate = true;

    accentM.color.copy(lin(L.liveryColor1));
    calM.color.copy(lin(L.liveryColor1));
    rimM.color.copy(lin(L.rimColor));
    lampMat.color.setHex(L.lamps === 'yellow' ? 0xffd04a : 0xfff5dc);

    cockpit.applyLook(L);
  };

  const updateRuntime: VehicleRig['updateRuntime'] = (opts) => {
    root.position.set(opts.x, opts.y, opts.z);
    // Align chassis +X heading with world cos/sin heading: in Three.js rotating Y by -h points +X along (cos h, sin h)
    chassis.rotation.y = -opts.heading;
    chassis.rotation.z = opts.pitch;
    chassis.rotation.x = opts.roll;

    wheels[0].pivot.rotation.y = -opts.steer;
    wheels[1].pivot.rotation.y = -opts.steer;
    for (let i = 0; i < 4; i++) {
      wheels[i].pivot.position.y = wheels[i].baseY + (opts.suspensionCompression?.[i] ?? 0);
      wheels[i].spin.rotation.z = -opts.wheelSpin[i];
    }

    brakeMat.color.setHex(opts.braking ? 0xff281c : 0x8c120c);

    // Night / fog headlamps & highbeam pods
    const nightAmt = opts.nightLights;
    spot.intensity = nightAmt > 0.05 ? nightAmt * 55 : 0;
    hiSpot.intensity = nightAmt > 0.05 && opts.highBeam ? nightAmt * 120 : 0;
    podLensMat.color.setHex(
      opts.highBeam && nightAmt > 0.05
        ? look.lamps === 'yellow'
          ? 0xffe26a
          : 0xfff6dc
        : 0x45433b,
    );
    for (const gl of podGlows) gl.visible = opts.highBeam && nightAmt > 0.05;
    cockpit.mapLight.visible = nightAmt > 0.4;

    // Antilag / overrun flame pop on high-RPM throttle snap
    exFlame.visible =
      car.audio.antilag && opts.throttle < 0.15 && opts.rpmFrac > 0.62 && Math.sin(opts.timeSec * 47) > 0.72;

    return cockpit.updateCrew({
      steerNorm: opts.steerNorm,
      shifting: opts.shifting,
      hbPull: opts.hbPull,
      isCountdown: opts.isCountdown,
      coDriverYawTarget: opts.coDriverYawTarget,
      roadAheadPts: opts.roadAheadPts,
      speedKmh: opts.speedKmh,
      rpm: opts.rpm,
      gear: opts.gear,
      distKm: opts.distKm,
      timeSec: opts.timeSec,
      rainAmt: opts.rainAmt,
      wipersOn: opts.wipersOn,
      dt: opts.dt,
    });
  };

  return {
    root,
    chassis,
    extGroup,
    cabGroup,
    cockpit,
    wheels,
    spot,
    hiSpot,
    podGlows,
    brakeMat,
    lampMat,
    podLensMat,
    exFlame,
    updateLook,
    updateRuntime,
    dispose: () => {
      cockpit.dispose();
      liveryTex.dispose();
      numTex.dispose();
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).geometry.dispose();
        }
      });
      for (const m of ownMats) m.dispose();
    },
  };
}
