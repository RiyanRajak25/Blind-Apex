import * as THREE from 'three';
import { clamp, TAU } from '../core/math';
import type { VehicleLook } from '../config/customization';
import type { VehicleConfig } from '../config/vehicles';
import { getTextureLibrary } from '../rendering/Textures';
import { createWindshieldMaterial } from '../rendering/Shaders';
import { DashboardCanvas } from './DashboardCanvas';
import { solveIKArm, type IKArm } from './DriverIK';
import { makeRod, makeRoundedBox, makeTubePath, MergeBucket } from './MeshHelpers';

export interface CockpitRig {
  group: THREE.Group;
  dashBoard: DashboardCanvas;
  tabCanvas: HTMLCanvasElement;
  tabCtx: CanvasRenderingContext2D;
  tabTex: THREE.CanvasTexture;
  wSpin: THREE.Group;
  wMount: THREE.Group;
  gearPiv: THREE.Group;
  hbPiv: THREE.Group;
  head: THREE.Group;
  mapLight: THREE.PointLight;
  wipers: THREE.Group[];
  windUniforms: ReturnType<typeof createWindshieldMaterial>['uniforms'];
  materials: {
    cage: THREE.MeshStandardMaterial;
    seat: THREE.MeshStandardMaterial;
    bolster: THREE.MeshStandardMaterial;
    suit: THREE.MeshStandardMaterial;
    shellIn: THREE.MeshStandardMaterial;
    helmet: THREE.MeshStandardMaterial;
    own: THREE.Material[];
  };
  updateCrew: (opts: {
    steerNorm: number;
    shifting: number;
    hbPull: number;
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
  applyLook: (look: VehicleLook) => void;
  dispose: () => void;
}

function makeSleeveGeo(rTop: number, rBot: number, len: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rBot, rTop, len, 12);
  g.computeVertexNormals();
  return g;
}

function makeMirror(
  parent: THREE.Group,
  black: THREE.Material,
  paintM: THREE.Material,
  glassM: THREE.Material,
  x: number,
  y: number,
  zb: number,
  side: number,
  layer: number,
): void {
  const grp = new THREE.Group();
  grp.position.set(x, y, side * zb);
  const stalk = new THREE.Mesh(makeRod([0, -0.02, 0], [0.02, 0.04, side * 0.09], 0.015), black);
  const caseM = new THREE.Mesh(makeRoundedBox(0.08, 0.09, 0.16, 0.02), paintM);
  caseM.position.set(0.02, 0.045, side * 0.13);
  const mir = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.07).rotateY(-Math.PI * 0.52), glassM);
  mir.position.set(-0.022, 0.045, side * 0.13);
  grp.add(stalk, caseM, mir);
  grp.traverse((o) => o.layers.set(layer));
  parent.add(grp);
}

export function buildCockpitRig(
  car: VehicleConfig,
  look: VehicleLook,
  extPaintMat: THREE.Material,
): CockpitRig {
  const T = getTextureLibrary();
  const group = new THREE.Group();
  const own: THREE.Material[] = [];
  const regMat = <M extends THREE.Material>(m: M): M => {
    own.push(m);
    return m;
  };
  const lin = (hex: string) => new THREE.Color(hex).convertSRGBToLinear();

  const std = (p: THREE.MeshStandardMaterialParameters) =>
    regMat(new THREE.MeshStandardMaterial({ envMapIntensity: 1.0, ...p }));

  const bareM = std({ color: 0x0b0c0e, roughness: 0.9 });
  const shellInM = std({ color: lin(look.paint).multiplyScalar(0.62), roughness: 0.55 });
  const dashM = std({ color: 0x1e2024, roughness: 0.88 });
  const satinM = std({ color: 0x16181c, roughness: 0.42 });
  const aluM = std({ color: 0xbac0c7, metalness: 0.92, roughness: 0.28 });
  const carbonM = std({ color: 0xffffff, map: T.carbonMap, roughness: 0.26 });
  const cageM = std({ color: lin(look.cageColor), roughness: 0.34, metalness: 0.15 });
  const padM = std({ color: 0x101113, roughness: 0.95 });
  const seatM = std({ color: lin(look.seatColor), roughness: 0.92 });
  const bolsterM = std({ color: lin(look.bolsterColor), roughness: 0.85 });
  const beltM = std({ color: lin(look.bolsterColor).multiplyScalar(0.85), roughness: 0.8 });
  const redM = std({ color: 0xc21c16, roughness: 0.35 });
  const rubberM = std({ color: 0x111214, roughness: 0.92 });
  const suitM = std({ color: lin(look.suitColor), roughness: 0.85 });
  const gloveM = std({ color: 0x8a8d94, roughness: 0.82 });
  const cuffM = std({ color: lin(look.bolsterColor), roughness: 0.8 });
  const helmetM = std({ color: lin(look.paint), roughness: 0.2 });
  const visorM = std({ color: 0x0b1218, roughness: 0.05, metalness: 0.65 });
  const mirrorGlassM = std({ color: 0x3b4856, metalness: 1.0, roughness: 0.05 });

  const buckets = new Map<THREE.Material, MergeBucket>();
  const bk = (m: THREE.Material): MergeBucket => {
    let b = buckets.get(m);
    if (!b) {
      b = new MergeBucket();
      buckets.set(m, b);
    }
    return b;
  };

  // Floor, tunnel, firewall, door cards & cabin pillars (LHD: driver Z < 0 at -0.37, co-driver Z > 0 at +0.4)
  bk(bareM).add(new THREE.PlaneGeometry(2.1, 1.72).rotateX(-Math.PI / 2), [-0.3, 0.3, 0]);
  bk(carbonM).add(makeRoundedBox(1.7, 0.18, 0.3, 0.05), [-0.25, 0.39, 0.02]);
  bk(bareM).add(new THREE.PlaneGeometry(1.72, 0.54).rotateY(-Math.PI / 2), [0.78, 0.56, 0]);
  bk(bareM).add(new THREE.PlaneGeometry(1.72, 1.2).rotateY(Math.PI / 2), [-1.3, 0.9, 0]);

  for (const s of [-1, 1]) {
    const z = s * 0.84;
    bk(carbonM).add(makeRoundedBox(1.22, 0.56, 0.02, 0.008), [0.05, 0.66, z]);
    bk(shellInM).add(makeRoundedBox(0.62, 0.6, 0.02, 0.008), [-0.88, 0.66, z]);
    bk(shellInM).add(makeRoundedBox(1.95, 0.06, 0.12, 0.02), [-0.22, 0.975, s * 0.8]);
    // Fabric pull loop
    bk(redM).add(makeTubePath([[0.12, 0.78, s * 0.825], [0.04, 0.72, s * 0.815], [-0.06, 0.78, s * 0.825]], 0.008, 12));
    // B-pillar
    bk(shellInM).add(makeRoundedBox(0.1, 0.48, 0.06, 0.02), [-0.62, 1.2, s * 0.77]);
    // A-pillar angled trim
    const a0 = new THREE.Vector3(0.73, 0.955, s * 0.72);
    const a1 = new THREE.Vector3(-0.07, 1.415, s * 0.72);
    const am = a0.clone().lerp(a1, 0.5);
    const qA = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 0, 0),
      a1.clone().sub(a0).normalize(),
    );
    bk(shellInM).add(makeRoundedBox(a0.distanceTo(a1) + 0.04, 0.09, 0.09, 0.03), [am.x, am.y, s * 0.745], qA);

    // Side wing mirrors (layer 2 inside cockpit view)
    makeMirror(group, satinM, extPaintMat, mirrorGlassM, 0.6, 1.03, 0.84, s, 2);
  }
  bk(shellInM).add(new THREE.PlaneGeometry(1.42, 1.48).rotateX(Math.PI / 2), [-0.68, 1.44, 0]);
  bk(shellInM).add(makeRoundedBox(0.1, 0.06, 1.5, 0.02), [-0.09, 1.425, 0]);

  // Sculpted moulded dashboard shell & gauge binnacle hood
  const dShape = new THREE.Shape();
  dShape.moveTo(0.76, 0.5);
  dShape.lineTo(0.76, 0.95);
  dShape.lineTo(0.66, 0.965);
  dShape.quadraticCurveTo(0.4, 1.0, 0.33, 0.985);
  dShape.quadraticCurveTo(0.27, 0.97, 0.29, 0.9);
  dShape.lineTo(0.36, 0.66);
  dShape.quadraticCurveTo(0.4, 0.56, 0.55, 0.5);
  dShape.closePath();
  const dashExtrude = new THREE.ExtrudeGeometry(dShape, {
    depth: 1.6,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
    curveSegments: 6,
  });
  dashExtrude.translate(0, 0, -0.8);
  bk(dashM).add(dashExtrude);

  // Driver gauge hood, carbon center stack, passenger tripmeter hood & compact hood brow lamp
  bk(dashM).add(makeRoundedBox(0.22, 0.07, 0.48, 0.03), [0.3, 1.045, -0.37], [0, 0, -0.25]);
  bk(carbonM).add(makeRoundedBox(0.05, 0.36, 0.4, 0.015), [0.31, 0.78, 0.02], [0, 0, 0.08]);
  bk(carbonM).add(makeRoundedBox(0.14, 0.1, 0.28, 0.02), [0.35, 1.02, 0.37], [0, -0.18, -0.3]);
  bk(aluM).add(makeRoundedBox(0.06, 0.015, 0.08, 0.005), [0.31, 1.075, 0.37], [0, -0.18, -0.22]);

  // Toggle switches, fire pull & kill switch
  bk(carbonM).add(makeRoundedBox(0.16, 0.3, 0.34, 0.03), [0.36, 0.62, 0], [0, 0, 0.32]);
  for (let k = 0; k < 5; k++) {
    bk(aluM).add(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 8), [0.27, 0.6, -0.1 + k * 0.05], [0, 0, 1.25]);
    bk(redM).add(makeRoundedBox(0.035, 0.02, 0.03, 0.006), [0.285, 0.63, -0.1 + k * 0.05], [0, 0, 0.3]);
  }
  bk(redM).add(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12).rotateZ(Math.PI / 2), [0.29, 0.68, 0.12]);
  bk(redM).add(new THREE.TorusGeometry(0.03, 0.007, 6, 12), [0.3, 0.92, 0.2], [0, Math.PI / 2, 0]);

  // Fire extinguisher between front seats + intercom module
  bk(redM).add(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 14).rotateZ(Math.PI / 2), [-0.64, 0.545, 0.02]);
  bk(aluM).add(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10).rotateZ(Math.PI / 2), [-0.44, 0.545, 0.02]);
  bk(satinM).add(makeRoundedBox(0.12, 0.06, 0.1, 0.015), [-0.3, 0.5, 0.12]);

  // Alloy pedals & passenger footrest
  bk(aluM).add(makeRoundedBox(0.25, 0.012, 0.32, 0.004), [0.2, 0.36, 0.4], [0, 0, 0.75]);
  for (let k = 0; k < 3; k++) {
    bk(aluM).add(makeRoundedBox(0.025, 0.09, 0.07, 0.008), [0.5, 0.48, -0.48 + k * 0.11], [0, 0, 0.25]);
  }

  // Tubular Roll Cage + black foam padding + overhead camera module
  const rC = 0.022;
  bk(cageM).add(
    makeTubePath(
      [
        [-1.02, 0.32, -0.79],
        [-1.02, 1.3, -0.74],
        [-1.02, 1.39, -0.64],
        [-1.02, 1.39, 0.64],
        [-1.02, 1.3, 0.74],
        [-1.02, 0.32, 0.79],
      ],
      rC,
      30,
    ),
  );
  for (const s of [-1, 1]) {
    bk(cageM).add(
      makeTubePath(
        [
          [0.62, 0.34, s * 0.77],
          [0.68, 0.93, s * 0.75],
          [-0.04, 1.37, s * 0.69],
          [-1.02, 1.39, s * 0.64],
        ],
        rC,
        24,
      ),
    );
    // Side door X bars + padding
    bk(cageM).add(makeRod([0.6, 0.44, s * 0.79], [-0.98, 0.9, s * 0.79], rC, 10));
    bk(cageM).add(makeRod([0.6, 0.9, s * 0.79], [-0.98, 0.44, s * 0.79], rC, 10));
    bk(padM).add(makeRod([0.28, 0.533, s * 0.79], [-0.5, 0.76, s * 0.79], 0.04, 12));
    bk(padM).add(makeRod([-0.2, 1.375, s * 0.685], [-0.85, 1.385, s * 0.65], 0.038, 12));
  }
  // Roof cross bar & X bracing + harness bar
  bk(cageM).add(makeRod([-0.04, 1.37, -0.69], [-0.04, 1.37, 0.69], rC, 10));
  bk(cageM).add(makeRod([-0.06, 1.38, -0.62], [-1.0, 1.39, 0.6], rC, 8));
  bk(cageM).add(makeRod([-0.06, 1.38, 0.62], [-1.0, 1.39, -0.6], rC, 8));
  bk(cageM).add(makeRod([-1.04, 1.02, -0.76], [-1.04, 1.02, 0.76], rC, 8));
  // Onboard dashcam module upper center-left
  bk(satinM).add(makeRoundedBox(0.07, 0.05, 0.05, 0.01), [-0.42, 1.34, 0]);

  // FIA Winged Bucket Seats + Six-Point Harnesses
  for (const z of [-0.37, 0.4]) {
    bk(seatM).add(makeRoundedBox(0.5, 0.1, 0.42, 0.04), [-0.62, 0.42, z]);
    bk(seatM).add(makeRoundedBox(0.1, 0.8, 0.42, 0.04), [-0.95, 0.88, z], [0, 0, 0.12]);
    for (const s of [-1, 1]) {
      bk(bolsterM).add(makeRoundedBox(0.42, 0.12, 0.07, 0.03), [-0.64, 0.49, z + s * 0.22]);
      bk(bolsterM).add(makeRoundedBox(0.13, 0.62, 0.08, 0.03), [-0.92, 0.8, z + s * 0.24], [0, s * -0.25, 0.12]);
      bk(seatM).add(makeRoundedBox(0.16, 0.22, 0.06, 0.025), [-0.88, 1.24, z + s * 0.2], [0, s * -0.45, 0.12]);
    }
    bk(seatM).add(makeRoundedBox(0.06, 0.95, 0.56, 0.03), [-1.0, 0.88, z], [0, 0, 0.12]);
  }
  for (const s of [-1, 1]) {
    bk(beltM).add(makeRoundedBox(0.45, 0.02, 0.055, 0.008), [-0.82, 1.02, 0.4 + s * 0.08], [0, 0, -0.52]);
    bk(beltM).add(makeRoundedBox(0.45, 0.02, 0.055, 0.008), [-0.82, 1.02, -0.37 + s * 0.08], [0, 0, -0.52]);
  }

  // Steering column + live Backlit LCD Displays (self-illuminated MeshBasicMaterial!)
  bk(satinM).add(makeRoundedBox(0.4, 0.07, 0.08, 0.03), [0.14, 0.93, -0.37], [0, 0, -0.17]);
  bk(aluM).add(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 12).rotateZ(Math.PI / 2 - 0.17), [-0.06, 0.965, -0.37]);

  const dashBoard = new DashboardCanvas(car.gaugeStyle, car.tripStyle, car.audio.redlineRpm);
  const addScreen = (w: number, h: number, tex: THREE.Texture, x: number, y: number, z: number, tilt: number) => {
    const mat = regMat(new THREE.MeshBasicMaterial({ map: tex }));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(-Math.PI / 2).rotateZ(-tilt), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  addScreen(0.32, 0.138, dashBoard.dashTex, 0.258, 1.005, -0.37, 0.3);
  const tripScreen = addScreen(0.22, 0.08, dashBoard.tripTex, 0.278, 1.022, 0.36, 0.32);
  tripScreen.rotation.y += -0.18;
  addScreen(0.30, 0.15, T.switchPanel, 0.284, 0.80, 0.02, 0.08);

  // Sequential Shifter Lever & Hydraulic Handbrake
  bk(carbonM).add(makeRoundedBox(0.2, 0.1, 0.14, 0.03), [0.08, 0.6, -0.13]);
  bk(rubberM).add(new THREE.CylinderGeometry(0.025, 0.05, 0.08, 10), [0.06, 0.67, -0.13]);
  const gearPiv = new THREE.Group();
  gearPiv.position.set(0.06, 0.68, -0.13);
  const gearShaft = new THREE.Mesh(makeRod([0, 0, 0], [-0.055, 0.31, 0], 0.011, 10), aluM);
  const gearKnob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), regMat(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.32 })));
  gearKnob.position.set(-0.06, 0.32, 0);
  gearPiv.add(gearShaft, gearKnob);
  group.add(gearPiv);

  bk(aluM).add(makeRoundedBox(0.12, 0.06, 0.06, 0.02), [-0.12, 0.58, -0.06]);
  const hbPiv = new THREE.Group();
  hbPiv.position.set(-0.12, 0.6, -0.06);
  const hbShaft = new THREE.Mesh(makeRod([0, 0, 0], [0.02, 0.32, 0], 0.013, 10), aluM);
  const hbGrip = new THREE.Mesh(makeRoundedBox(0.045, 0.11, 0.045, 0.018), satinM);
  hbGrip.position.set(0.022, 0.33, 0);
  hbPiv.add(hbShaft, hbGrip);
  group.add(hbPiv);

  // Steering Wheel (deep-dish 3-spoke leather/wood/suede/flat with top center stripe & boss hub)
  const wMount = new THREE.Group();
  wMount.position.set(-0.1, 0.97, -0.37);
  wMount.rotation.z = -0.35;
  group.add(wMount);
  const wSpin = new THREE.Group();
  wMount.add(wSpin);

  const rimColorHex =
    look.wheelRim === 'wood' ? '#7a4a22' : look.wheelRim === 'leather' ? '#2a1f19' : '#1b1d20';
  const rimM = std({ color: lin(rimColorHex), roughness: look.wheelRim === 'wood' ? 0.28 : 0.9 });
  const spokeM = std({
    color: look.wheelRim === 'wood' || look.wheelRim === 'leather' ? 0xcacfd4 : 0x1c1e22,
    metalness: 0.85,
    roughness: 0.22,
  });

  const rimGeo = look.wheelRim === 'flat'
    ? new THREE.TorusGeometry(0.18, 0.023, 10, 36, TAU - 1.0).rotateZ(-Math.PI / 2 + 0.5).rotateY(Math.PI / 2)
    : new THREE.TorusGeometry(0.18, look.wheelRim === 'wood' ? 0.018 : 0.023, 10, 36).rotateY(Math.PI / 2);
  wSpin.add(new THREE.Mesh(rimGeo, rimM));
  if (look.wheelRim === 'flat') {
    const flatBar = new THREE.Mesh(makeRoundedBox(0.045, 0.045, 0.19, 0.016), rimM);
    flatBar.position.set(0, -0.155, 0);
    wSpin.add(flatBar);
  }
  const spB = new MergeBucket();
  for (const [a, len] of [[0, 0.135], [Math.PI, 0.135], [-Math.PI / 2, 0.125]]) {
    spB.add(makeRoundedBox(0.014, 0.044, len, 0.006), [0.035, Math.sin(a) * 0.09, Math.cos(a) * 0.09], [-a, 0, 0]);
  }
  spB.add(new THREE.CylinderGeometry(0.048, 0.048, 0.045, 16).rotateZ(Math.PI / 2), [0.065, 0, 0]);
  spB.buildMesh(spokeM, wSpin, false);
  const topMarker = new THREE.Mesh(makeRoundedBox(0.052, 0.052, 0.035, 0.01), cuffM);
  topMarker.position.set(0, 0.18, 0);
  wSpin.add(topMarker);

  // Driver Legs & Racing Shoes + 2-Bone IK Gloved Arms
  for (const z0 of [-0.37, 0.4]) {
    const isDriver = z0 < 0;
    for (const s of [-1, 1]) {
      const hip: [number, number, number] = [-0.66, 0.52, z0 + s * 0.1];
      const knee: [number, number, number] = [isDriver ? -0.18 : -0.2, isDriver ? 0.64 : 0.62, z0 + s * 0.12];
      const ank: [number, number, number] = [isDriver ? 0.34 : 0.06, isDriver ? 0.42 : 0.36, z0 + s * 0.12];
      bk(suitM).add(makeRod(hip, knee, 0.075, 10));
      bk(suitM).add(makeRod(knee, ank, 0.06, 10));
      bk(rubberM).add(makeRoundedBox(0.24, 0.085, 0.1, 0.03), [ank[0] + 0.08, ank[1] - 0.03, ank[2]], [0, 0, isDriver ? 0.35 : 0.75]);
    }
  }

  const createArm = (pole: [number, number, number], shoulder: [number, number, number]): IKArm => {
    const up = new THREE.Mesh(makeSleeveGeo(0.044, 0.036, 0.28), suitM);
    const fo = new THREE.Mesh(makeSleeveGeo(0.037, 0.030, 0.27), suitM);
    const elb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), suitM);
    const hand = new THREE.Group();
    const hb = new MergeBucket();
    hb.add(makeRoundedBox(0.064, 0.072, 0.040, 0.016), [0, 0.028, 0]);
    hb.add(makeRoundedBox(0.058, 0.048, 0.036, 0.014), [0, 0.068, 0.012], [0.48, 0, 0]);
    hb.add(makeRoundedBox(0.024, 0.044, 0.022, 0.008), [0.032, 0.036, 0.008], [0, 0, -0.45]);
    hb.buildMesh(gloveM, hand, false);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.034, 0.038, 12), cuffM);
    cuff.position.y = -0.016;
    hand.add(cuff);
    group.add(up, elb, fo, hand);
    return {
      up,
      elb,
      fo,
      hand,
      shoulder: new THREE.Vector3(...shoulder),
      pole: new THREE.Vector3(...pole).normalize(),
      lenA: 0.35,
      lenB: 0.34,
    };
  };

  const armL = createArm([0, -1, -0.7], [-0.75, 0.88, -0.53]);
  const armR = createArm([0, -1, 0.7], [-0.75, 0.88, -0.21]);

  // Co-driver Torso, HANS collar, Helmeted Head (turns toward driver!), Held Rugged Tablet + Co-driver IK Arms
  bk(suitM).add(new THREE.CapsuleGeometry(0.145, 0.32, 6, 12), [-0.66, 0.87, 0.41], [0, 0, 0.14], [0.72, 1, 1.12]);
  bk(cuffM).add(makeRoundedBox(0.02, 0.34, 0.03, 0.008), [-0.55, 0.85, 0.41], [0, 0, 0.14]);
  bk(satinM).add(new THREE.TorusGeometry(0.135, 0.03, 8, 18, Math.PI * 1.25).rotateX(Math.PI / 2), [-0.65, 1.08, 0.41], [0, Math.PI * 0.38, 0]);

  const head = new THREE.Group();
  head.position.set(-0.61, 1.13, 0.41);
  group.add(head);
  const helmDome = new THREE.Mesh(new THREE.SphereGeometry(0.145, 20, 14), helmetM);
  helmDome.position.set(0.02, 0.145, 0);
  helmDome.scale.set(1, 1.04, 0.92);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.149, 18, 10, Math.PI - 0.95, 1.9, 1.05, 0.75), visorM);
  visor.position.set(0.02, 0.145, 0);
  visor.scale.set(1, 1.04, 0.92);
  const mic = new THREE.Mesh(makeTubePath([[0.08, 0.07, -0.1], [0.16, 0.04, -0.06], [0.17, 0.06, -0.02]], 0.006, 8), satinM);
  head.add(helmDome, visor, mic);

  // Co-driver Tablet holding live spline road map!
  const tabCanvas = document.createElement('canvas');
  tabCanvas.width = 256;
  tabCanvas.height = 350;
  const tabCtx = tabCanvas.getContext('2d')!;
  const tabTex = new THREE.CanvasTexture(tabCanvas);
  tabTex.colorSpace = THREE.SRGBColorSpace;
  const book = new THREE.Group();
  book.position.set(-0.22, 0.98, 0.39);
  book.rotation.order = 'YXZ';
  book.rotation.y = -Math.PI / 2 - 0.22;
  book.rotation.x = -0.58;
  group.add(book);
  const scrMat = regMat(new THREE.MeshBasicMaterial({ map: tabTex }));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.26), scrMat);
  scr.position.z = 0.008;
  const cov = new THREE.Mesh(makeRoundedBox(0.21, 0.285, 0.012, 0.01), satinM);
  cov.position.z = 0;
  book.add(scr, cov);

  const cArmL = createArm([0, -1, -0.5], [-0.63, 1.02, 0.22]);
  const cArmR = createArm([0, -1, 0.5], [-0.63, 1.02, 0.58]);
  const cGripL = new THREE.Vector3(-0.25, 0.96, 0.295);
  const cGripR = new THREE.Vector3(-0.25, 0.96, 0.495);
  const cQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, -0.55));
  solveIKArm(cArmL, cGripL, cQ);
  solveIKArm(cArmR, cGripR, cQ);

  const mapLight = new THREE.PointLight(0xffcf96, 0.7, 1.6, 2);
  mapLight.position.set(-0.28, 1.3, 0.32);
  mapLight.visible = false;
  group.add(mapLight);

  // Windscreen rain/dust shader pane + Dual Sweeping 3D Wipers
  const wsMat = createWindshieldMaterial();
  own.push(wsMat.material);
  const wsPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.96).rotateY(Math.PI / 2), wsMat.material);
  wsPlane.rotation.z = 1.049;
  wsPlane.position.set(0.33, 1.185, 0);
  wsPlane.renderOrder = 5;
  group.add(wsPlane);

  const wipers: THREE.Group[] = [];
  for (const pz of [-0.36, 0.16]) {
    const piv = new THREE.Group();
    piv.position.set(0.71, 0.96, pz);
    piv.rotation.order = 'YXZ';
    piv.rotation.y = Math.PI / 2;
    piv.rotation.x = -1.02;
    const arm = new THREE.Group();
    arm.rotation.z = -0.35;
    piv.add(arm);
    const bladeB = new MergeBucket();
    bladeB.add(makeRoundedBox(0.34, 0.02, 0.015, 0.005), [0.17, 0, -0.018]);
    bladeB.add(makeRoundedBox(0.46, 0.016, 0.014, 0.004), [0.27, 0.008, -0.006]);
    bladeB.buildMesh(satinM, arm, false);
    group.add(piv);
    wipers.push(arm);
  }

  // Merge all static cockpit geometry buckets
  for (const [mat, bucket] of buckets.entries()) {
    bucket.buildMesh(mat, group, false);
  }

  group.traverse((o) => {
    o.layers.set(2);
    if ((o as THREE.Mesh).isMesh) {
      o.receiveShadow = true;
    }
  });

  // Runtime state variables for animations
  let wheelAngle = 0;
  let rightMix = 0; // 0 = wheel, 1 = shifter, 2 = handbrake blend
  let wiperPhase = 0;
  let prevWiperEdge: -1 | 0 | 1 = -1;
  const _wTarget = new THREE.Vector3();
  const _wQuat = new THREE.Quaternion();
  const _tmpE = new THREE.Euler();
  const _rimBaseL = new THREE.Vector3();
  const _rimBaseR = new THREE.Vector3();
  const _hubPos = new THREE.Vector3(-0.1, 0.97, -0.37);
  const _basisM = new THREE.Matrix4();
  const _bx = new THREE.Vector3();
  const _by = new THREE.Vector3();
  const _bz = new THREE.Vector3();
  const _shiftTarget = new THREE.Vector3(0.0, 1.0, -0.13);
  const _hbTarget = new THREE.Vector3(-0.09, 0.93, -0.06);

  const orientHand = (arm: IKArm, wrist: THREE.Vector3, palmTarget: THREE.Vector3, outQuat: THREE.Quaternion) => {
    _by.copy(wrist).sub(arm.shoulder).normalize();
    _bz.copy(palmTarget).sub(wrist);
    if (_bz.lengthSq() < 1e-5) _bz.set(0, 0, 1);
    _bz.addScaledVector(_by, -_by.dot(_bz)).normalize();
    _bx.crossVectors(_by, _bz).normalize();
    _bz.crossVectors(_bx, _by).normalize();
    _basisM.makeBasis(_bx, _by, _bz);
    outQuat.setFromRotationMatrix(_basisM);
  };

  const updateCrew: CockpitRig['updateCrew'] = (opts) => {
    const dt = opts.dt;
    // Spin wheel with realistic rally quick-ratio lock (~78 deg) keeping gauges readable at full lock
    const targetWheel = opts.steerNorm * 1.36;
    wheelAngle += (targetWheel - wheelAngle) * Math.min(1, dt * 18);
    wSpin.rotation.x = wheelAngle;
    wSpin.updateMatrix();
    wMount.updateMatrix();

    // Sequencer animation on gear & handbrake levers
    gearPiv.rotation.z = opts.shifting > 0.2 ? -0.14 * Math.sin(opts.shifting * Math.PI) : 0;
    hbPiv.rotation.z = opts.hbPull * 0.42;

    // Left hand tracks 9 o'clock (-Z local side of wheel rim) cleanly in cockpit local coordinates
    _rimBaseL.set(0.02, 0, -0.175).applyMatrix4(wSpin.matrix).applyMatrix4(wMount.matrix);
    orientHand(armL, _rimBaseL, _hubPos, _wQuat);
    solveIKArm(armL, _rimBaseL, _wQuat);

    // Right hand tracks 3 o'clock (+Z local side) and blends smoothly to Shifter or Handbrake
    _rimBaseR.set(0.02, 0, 0.175).applyMatrix4(wSpin.matrix).applyMatrix4(wMount.matrix);

    const targetState = opts.hbPull > 0.25 ? 2 : opts.shifting > 0.15 ? 1 : 0;
    rightMix += (targetState - rightMix) * Math.min(1, dt * 16);
    if (rightMix < 1.0) {
      _wTarget.copy(_rimBaseR).lerp(_shiftTarget, clamp(rightMix, 0, 1));
    } else {
      _wTarget.copy(_shiftTarget).lerp(_hbTarget, clamp(rightMix - 1.0, 0, 1));
    }
    orientHand(armR, _wTarget, _hubPos, _wQuat);
    solveIKArm(armR, _wTarget, _wQuat);

    // Co-driver head orientation: looks left at driver during countdown (`GET READY`), otherwise reads tablet & ahead
    const targetHeadYaw = opts.isCountdown ? 0.52 : clamp(opts.coDriverYawTarget, -0.35, 0.35);
    head.rotation.y += (targetHeadYaw - head.rotation.y) * Math.min(1, dt * 5);
    head.rotation.z = opts.isCountdown ? -0.1 : -0.18;

    // Draw live spline preview onto physical 3D tablet!
    tabCtx.fillStyle = '#0f1316';
    tabCtx.fillRect(0, 0, 256, 350);
    tabCtx.strokeStyle = '#252c32';
    tabCtx.lineWidth = 1;
    for (let x = 32; x < 256; x += 32) {
      tabCtx.beginPath();
      tabCtx.moveTo(x, 0);
      tabCtx.lineTo(x, 350);
      tabCtx.stroke();
    }
    for (let y = 32; y < 350; y += 32) {
      tabCtx.beginPath();
      tabCtx.moveTo(0, y);
      tabCtx.lineTo(256, y);
      tabCtx.stroke();
    }
    if (opts.roadAheadPts && opts.roadAheadPts.length > 1) {
      tabCtx.strokeStyle = '#e8ecee';
      tabCtx.lineWidth = 7;
      tabCtx.lineCap = 'round';
      tabCtx.lineJoin = 'round';
      tabCtx.beginPath();
      opts.roadAheadPts.forEach((p, idx) => {
        const px = 128 + p.dx * 1.1;
        const py = 310 - p.dz * 1.1;
        if (idx === 0) tabCtx.moveTo(px, py);
        else tabCtx.lineTo(px, py);
      });
      tabCtx.stroke();
    } else {
      tabCtx.strokeStyle = '#e8ecee';
      tabCtx.lineWidth = 7;
      tabCtx.beginPath();
      tabCtx.moveTo(128, 310);
      tabCtx.lineTo(128, 40);
      tabCtx.stroke();
    }
    // Orange chevron at bottom of tablet route
    tabCtx.fillStyle = '#ff6b1a';
    tabCtx.beginPath();
    tabCtx.arc(128, 308, 7, 0, TAU);
    tabCtx.fill();
    tabTex.needsUpdate = true;

    // Update live illuminated dashboard & Halda tripmeter canvases
    dashBoard.update(opts.speedKmh, opts.rpm, opts.gear, opts.distKm, opts.timeSec);

    // Animate Dual Wipers & Rain Glass Shader
    let wiperEvent: 0 | 1 | 2 = 0;
    let wiperDelta = 0;
    const prevA = wipers[0]?.rotation.z ?? -0.35;
    if (opts.wipersOn && opts.rainAmt > 0.05) {
      wiperPhase = (wiperPhase + dt * (2.6 + opts.rainAmt * 1.1)) % TAU;
      const sweep = -0.35 + (0.5 - 0.5 * Math.cos(wiperPhase)) * 1.48;
      for (const w of wipers) w.rotation.z = sweep;
      const edge: -1 | 0 | 1 = sweep > 0.98 ? 1 : sweep < -0.22 ? -1 : 0;
      if (edge !== 0 && edge !== prevWiperEdge) {
        wiperEvent = edge > 0 ? 1 : 2;
      }
      prevWiperEdge = edge;
      wiperDelta = sweep - prevA;
    } else {
      for (const w of wipers) w.rotation.z = -0.35;
    }
    wsMat.uniforms.uRain.value = opts.rainAmt;
    wsMat.uniforms.uSpeed.value = opts.speedKmh / 3.6;
    wsMat.uniforms.uTime.value = (wsMat.uniforms.uTime.value + dt) % 1000;
    wsMat.uniforms.uWipeA.value = wipers[0].rotation.z + 1.05;
    wsMat.uniforms.uWipeB.value = wipers[1].rotation.z + 1.05;

    return { wiperEvent, wiperDelta };
  };

  const applyLook: CockpitRig['applyLook'] = (L) => {
    cageM.color.copy(lin(L.cageColor));
    seatM.color.copy(lin(L.seatColor));
    bolsterM.color.copy(lin(L.bolsterColor));
    beltM.color.copy(lin(L.bolsterColor).multiplyScalar(0.85));
    cuffM.color.copy(lin(L.bolsterColor));
    suitM.color.copy(lin(L.suitColor));
    helmetM.color.copy(lin(L.paint));
    shellInM.color.copy(lin(L.paint)).multiplyScalar(0.62);
  };

  return {
    group,
    dashBoard,
    tabCanvas,
    tabCtx,
    tabTex,
    wSpin,
    wMount,
    gearPiv,
    hbPiv,
    head,
    mapLight,
    wipers,
    windUniforms: wsMat.uniforms,
    materials: {
      cage: cageM,
      seat: seatM,
      bolster: bolsterM,
      suit: suitM,
      shellIn: shellInM,
      helmet: helmetM,
      own,
    },
    updateCrew,
    applyLook,
    dispose: () => {
      dashBoard.dispose();
      tabTex.dispose();
      group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).geometry.dispose();
        }
      });
      for (const m of own) m.dispose();
    },
  };
}
