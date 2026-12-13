import * as THREE from 'three';
import { clamp, cubicHermite, HALF_ROAD, lerp, makeNoise2, smoothstep, TAU } from '../core/math';
import type { StageConfig } from '../config/stages';
import { roadCenterAt, RoadQuery, type RoadData } from '../procedural/roadQuery';
import type { TerrainField } from '../procedural/terrain';
import type { SceneryLayout } from '../procedural/sceneryLayout';
import { getTextureLibrary } from './Textures';
import { applyStochasticGroundShader } from './Shaders';
import type { QualityTier } from '../core/state';

export interface ScenerySceneObjects {
  root: THREE.Group;
  chunkObjects: { grp: THREE.Group; cx: number; cz: number }[];
  lampSpots: THREE.SpotLight[];
  lampHeads: { x: number; y: number; z: number; rx: number; rz: number }[];
  puddleMesh: THREE.Mesh | null;
  grassMesh: THREE.InstancedMesh | null;
  distantPeaks: THREE.Mesh | null;
  wetMats: THREE.MeshStandardMaterial[];
  updateFollow: (x: number, y: number, z: number, cam: THREE.Camera, fogRange: number, nightAmt: number, shadowsOn: boolean) => void;
  setWet: (wet: boolean, rainAmt: number) => void;
  dispose: () => void;
}

function makeBranchCardTreeGeo(branchCards: number, crownRadius: number, height: number, isBirch: boolean): {
  trunk: THREE.BufferGeometry;
  foliage: THREE.BufferGeometry;
} {
  const trunk = new THREE.CylinderGeometry(crownRadius * 0.08, crownRadius * 0.22, height * (isBirch ? 0.86 : 0.92), 7);
  trunk.translate(0, height * 0.44, 0);

  // Build radial crossed + tiered tilted foliage cards (real textured silhouettes, never solid cones!)
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let vBase = 0;

  const tiers = branchCards;
  for (let t = 0; t < tiers; t++) {
    const f = t / Math.max(1, tiers - 1);
    const tierY = height * (isBirch ? 0.36 + f * 0.56 : 0.2 + f * 0.72);
    const tierR = crownRadius * (isBirch ? (0.75 + Math.sin(f * Math.PI) * 0.45) : (1.15 - f * 0.82));
    const cardsInTier = f > 0.78 ? 2 : 3;
    for (let c = 0; c < cardsInTier; c++) {
      const ang = (c / cardsInTier) * Math.PI + t * 0.9;
      const dx = Math.cos(ang) * tierR;
      const dz = Math.sin(ang) * tierR;
      const dyBot = -tierR * (isBirch ? 0.45 : 0.65);
      const dyTop = tierR * (isBirch ? 0.65 : 0.55);

      const x0 = -dx;
      const z0 = -dz;
      const x1 = dx;
      const z1 = dz;
      const ny = 0.45;
      const nLen = Math.hypot(-dz, ny, dx) || 1;
      const nx = -dz / nLen;
      const nz = dx / nLen;

      pos.push(x0, tierY + dyBot, z0, x1, tierY + dyBot, z1, x1, tierY + dyTop, z1, x0, tierY + dyTop, z0);
      for (let k = 0; k < 4; k++) norm.push(nx, ny / nLen, nz);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
      vBase += 4;
    }
  }

  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  foliage.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  foliage.setIndex(idx);
  return { trunk, foliage };
}

export function buildWorldGeometry(opts: {
  stage: StageConfig;
  road: RoadData;
  roadQuery: RoadQuery;
  terrain: TerrainField;
  layout: SceneryLayout;
  tier: QualityTier;
  grassDensity: number;
  puddlesOn: boolean;
  wetAmt: number;
  nightLights: number;
}): ScenerySceneObjects {
  const T = getTextureLibrary();
  const root = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const regG = <G extends THREE.BufferGeometry>(g: G) => { ownedGeos.push(g); return g; };
  const regM = <M extends THREE.Material>(m: M) => { ownedMats.push(m); return m; };

  const { stage, road, terrain, layout } = opts;
  const isTarmac = stage.surface === 'tarmac';
  const isSummit = !!stage.summit;
  const isEnhanced = opts.tier === 'enhanced';
  const wetMats: THREE.MeshStandardMaterial[] = [];

  // 1. Continuous Terrain Mesh covering bounded road envelope
  {
    const { nx, nz, minX, minZ, cellSize, heights, edgeDist } = terrain;
    const tPos = new Float32Array(nx * nz * 3);
    const tUv = new Float32Array(nx * nz * 2);
    const tCol = new Float32Array(nx * nz * 3);
    const tn = makeNoise2(4099);

    for (let j = 0; j < nz; j++) {
      const z = minZ + j * cellSize;
      for (let i = 0; i < nx; i++) {
        const x = minX + i * cellSize;
        const idx = j * nx + i;
        tPos[idx * 3] = x;
        tPos[idx * 3 + 1] = heights[idx];
        tPos[idx * 3 + 2] = z;
        tUv[idx * 2] = x * 0.14;
        tUv[idx * 2 + 1] = z * 0.14;

        const dEdge = edgeDist[idx];
        const nVal = 0.86 + 0.24 * tn(x * 0.04, z * 0.04);
        let r = 0.68 * nVal;
        let g = 0.78 * nVal;
        let b = 0.48 * nVal;

        if (isSummit && heights[idx] - road.ys[0] > 55) {
          // Autumn high-altitude golden larch & alpine granite tint
          const kAlt = smoothstep(55, 105, heights[idx] - road.ys[0]);
          r = lerp(r, 0.72 * nVal, kAlt);
          g = lerp(g, 0.65 * nVal, kAlt);
          b = lerp(b, 0.56 * nVal, kAlt);
        } else if (stage.biome === 'redwood') {
          r = lerp(0.55 * nVal, r, smoothstep(0, 12, dEdge));
          g = lerp(0.45 * nVal, g, smoothstep(0, 12, dEdge));
          b = lerp(0.32 * nVal, b, smoothstep(0, 12, dEdge));
        }
        tCol[idx * 3] = r;
        tCol[idx * 3 + 1] = g;
        tCol[idx * 3 + 2] = b;
      }
    }
    const tIdx: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        tIdx.push(a, c, b, b, c, d);
      }
    }
    const tg = regG(new THREE.BufferGeometry());
    tg.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(tUv, 2));
    tg.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
    tg.setIndex(tIdx);
    tg.computeVertexNormals();

    const tMat = regM(
      new THREE.MeshStandardMaterial({
        map: T.grassMap,
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    if (isEnhanced) applyStochasticGroundShader(tMat, { wetFactor: opts.wetAmt });
    wetMats.push(tMat);

    const tMesh = new THREE.Mesh(tg, tMat);
    tMesh.receiveShadow = true;
    root.add(tMesh);
  }

  // 2. Sculpted Crowned + Rutted + Banked Road Ribbon (11 cross-section columns every 1m)
  {
    const N = road.N;
    const DS = road.ds;
    const RR = (N - 1) * 2 + 1;
    const RC = 11;
    const rp = new Float32Array(RR * RC * 3);
    const ruv = new Float32Array(RR * RC * 2);
    const rcol = new Float32Array(RR * RC * 3);
    const rn = makeNoise2(9001);

    const lin = (arr: Float32Array, f: number) => {
      const i = Math.min(Math.floor(f), N - 2);
      return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
    };

    for (let r = 0; r < RR; r++) {
      const f = r * 0.5;
      const i = Math.min(Math.floor(f), N - 2);
      const t = f - i;
      const s = f * DS;

      const cx = lerp(road.xs[i], road.xs[i + 1], t);
      const cz = lerp(road.zs[i], road.zs[i + 1], t);
      const cy = cubicHermite(road.ys[i], road.sl[i], road.ys[i + 1], road.sl[i + 1], t, DS);

      const iNext = Math.min(N - 2, i + 1);
      const fx0 = road.xs[i + 1] - road.xs[i];
      const fz0 = road.zs[i + 1] - road.zs[i];
      const fx1 = road.xs[iNext + 1] - road.xs[iNext];
      const fz1 = road.zs[iNext + 1] - road.zs[iNext];
      let fx = lerp(fx0 / (Math.hypot(fx0, fz0) || 1), fx1 / (Math.hypot(fx1, fz1) || 1), t);
      let fz = lerp(fz0 / (Math.hypot(fx0, fz0) || 1), fz1 / (Math.hypot(fx1, fz1) || 1), t);
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl;
      fz /= fl;

      const el = HALF_ROAD * lin(road.eL, f);
      const er = HALF_ROAD * lin(road.eR, f);
      const w = lin(road.look.w, f);
      const wear = lin(road.look.wear, f);
      const bk = road.banked ? lin(road.bk, f) : 0;

      const lats = [
        -el - 1.5,
        -el - 0.35,
        -el,
        w - 1.5,
        w - 0.9,
        w,
        w + 0.9,
        w + 1.5,
        er,
        er + 0.35,
        er + 1.5,
      ];

      for (let k = 0; k < RC; k++) {
        const lat = lats[k];
        const o = r * RC + k;
        const px = cx - fz * lat;
        const pz = cz + fx * lat;
        const E = lat < 0 ? el : er;
        const ad = Math.abs(lat);

        const r1 = lat - w - 0.9;
        const r2 = lat - w + 0.9;
        const crown = isTarmac ? 0.015 : 0.045 * (1 - Math.min(1, (lat / E) ** 2));
        const rut = isTarmac ? 0 : -(0.015 + 0.03 * wear) * (Math.exp(-r1 * r1 / 0.1) + Math.exp(-r2 * r2 / 0.1));
        const edgeBlend = ad > E ? smoothstep(E + 0.25, E + 1.5, ad) : 0;
        const ry = lerp(cy + crown + rut + bk * clamp(lat, -el - 0.4, er + 0.4), terrain.cellHeightAt(px, pz) + 0.02, edgeBlend);

        rp[o * 3] = px;
        rp[o * 3 + 1] = ry + 0.03;
        rp[o * 3 + 2] = pz;

        const u = ad >= E
          ? clamp(0.5 + (lat / (Math.max(el, er) + 1.5)) * 0.48, 0.02, 0.98)
          : clamp(0.16 + ((lat + el) / (el + er)) * 0.68, 0.16, 0.84);
        ruv[o * 2] = u;
        ruv[o * 2 + 1] = s / 8;

        const darkRut = isTarmac ? 0 : 0.14 * wear * (Math.exp(-r1 * r1 / 0.12) + Math.exp(-r2 * r2 / 0.12));
        const nCol = 1 + 0.07 * rn(s * 0.02, lat * 0.09) - darkRut;
        if (ad > E + 0.3) {
          // Green grassy verge edge feathering nicely into landscape!
          rcol[o * 3] = 0.65 * nCol;
          rcol[o * 3 + 1] = 0.82 * nCol;
          rcol[o * 3 + 2] = 0.45 * nCol;
        } else {
          rcol[o * 3] = nCol * (stage.surface === 'dirt' ? 0.95 : 1.0);
          rcol[o * 3 + 1] = nCol * (stage.surface === 'dirt' ? 0.84 : 0.97);
          rcol[o * 3 + 2] = nCol * (stage.surface === 'dirt' ? 0.68 : 0.92);
        }
      }
    }

    const rIdx: number[] = [];
    for (let r = 0; r < RR - 1; r++) {
      for (let k = 0; k < RC - 1; k++) {
        const a = r * RC + k;
        const b = a + 1;
        const c = a + RC;
        const d = c + 1;
        rIdx.push(a, b, c, b, d, c);
      }
    }

    const rg = regG(new THREE.BufferGeometry());
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('uv', new THREE.BufferAttribute(ruv, 2));
    rg.setAttribute('color', new THREE.BufferAttribute(rcol, 3));
    rg.setIndex(rIdx);
    rg.computeVertexNormals();

    const roadMat = regM(
      new THREE.MeshStandardMaterial({
        map: isTarmac ? T.tarmacMap : T.gravelMap,
        normalMap: isTarmac ? T.tarmacNorm : T.gravelNorm,
        normalScale: new THREE.Vector2(isTarmac ? 0.45 : 0.85, isTarmac ? 0.45 : 0.85),
        vertexColors: true,
        roughness: isTarmac ? lerp(0.84, 0.25, opts.wetAmt) : lerp(0.92, 0.48, opts.wetAmt),
        metalness: isTarmac ? lerp(0.05, 0.22, opts.wetAmt) : 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    wetMats.push(roadMat);
    const roadMesh = new THREE.Mesh(rg, roadMat);
    roadMesh.receiveShadow = true;
    root.add(roadMesh);
  }

  // 3. Reflective Puddles resting cleanly in tire track hollows
  let puddleMesh: THREE.Mesh | null = null;
  if (road.puddles.length && !isTarmac) {
    const pp: number[] = [];
    const pi: number[] = [];
    for (const pud of road.puddles) {
      const c = roadCenterAt(road, pud.s);
      const px = c.x - c.fz * pud.lat;
      const pz = c.z + c.fx * pud.lat;
      const py = c.y + (road.banked ? c.bank * pud.lat : 0) + 0.045;
      const baseV = pp.length / 3;
      pp.push(px, py, pz);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU;
        const rr = pud.radius * (1 + 0.2 * Math.sin(a * 3 + pud.a1) + 0.1 * Math.sin(a * 5 + pud.a2));
        const la = Math.cos(a) * rr;
        const al = (Math.sin(a) * rr) / pud.el;
        pp.push(px + c.fx * al - c.fz * la, py, pz + c.fz * al + c.fx * la);
        pi.push(baseV, baseV + 1 + ((k + 1) % 14), baseV + 1 + k);
      }
    }
    if (pp.length) {
      const pg = regG(new THREE.BufferGeometry());
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
      pg.setIndex(pi);
      pg.computeVertexNormals();
      const pm = regM(
        new THREE.MeshStandardMaterial({
          color: 0x3b4956,
          roughness: 0.06,
          metalness: 0.88,
          envMapIntensity: 1.8,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      puddleMesh = new THREE.Mesh(pg, pm);
      puddleMesh.visible = opts.puddlesOn;
      puddleMesh.receiveShadow = true;
      root.add(puddleMesh);
    }
  }

  // 4. Shared Tree & Prop Geometries (Branch-Card Conifers, Birches, Larches, Redwoods)
  const pineParts = makeBranchCardTreeGeo(6, 2.5, 13.5, false);
  const birchParts = makeBranchCardTreeGeo(4, 2.2, 10.5, true);
  const giantParts = makeBranchCardTreeGeo(7, 4.4, 34, false);
  regG(pineParts.trunk);
  regG(pineParts.foliage);
  regG(birchParts.trunk);
  regG(birchParts.foliage);
  regG(giantParts.trunk);
  regG(giantParts.foliage);

  const bushCardG = regG(new THREE.PlaneGeometry(1.5, 1.3));
  bushCardG.translate(0, 0.55, 0);
  const bushCrossG = regG(new THREE.BufferGeometry());
  {
    const g1 = bushCardG.clone();
    const g2 = bushCardG.clone().rotateY(Math.PI / 2);
    const p1 = g1.attributes.position.array;
    const p2 = g2.attributes.position.array;
    const pos = new Float32Array(p1.length + p2.length);
    pos.set(p1, 0);
    pos.set(p2, p1.length);
    const n1 = g1.attributes.normal.array;
    const n2 = g2.attributes.normal.array;
    const nrm = new Float32Array(n1.length + n2.length);
    nrm.set(n1, 0);
    nrm.set(n2, n1.length);
    const u1 = g1.attributes.uv.array;
    const u2 = g2.attributes.uv.array;
    const uv = new Float32Array(u1.length + u2.length);
    uv.set(u1, 0);
    uv.set(u2, u1.length);
    bushCrossG.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    bushCrossG.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    bushCrossG.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    bushCrossG.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
    g1.dispose();
    g2.dispose();
  }

  const rockG = regG(new THREE.DodecahedronGeometry(0.85, 1));
  const trunkMat = regM(new THREE.MeshStandardMaterial({ map: T.pineBark, roughness: 0.92 }));
  const birchTrunkMat = regM(new THREE.MeshStandardMaterial({ map: T.birchBark, roughness: 0.84 }));
  const pineLeafMat = regM(new THREE.MeshStandardMaterial({ map: T.pineBranch, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.85 }));
  const birchLeafMat = regM(new THREE.MeshStandardMaterial({ map: T.birchBranch, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.8 }));
  const larchLeafMat = regM(new THREE.MeshStandardMaterial({ map: T.larchBranch, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.82 }));
  const bushMat = regM(new THREE.MeshStandardMaterial({ map: T.bushCluster, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.86 }));
  const rockMat = regM(new THREE.MeshStandardMaterial({ map: T.rockMap, normalMap: T.rockNorm, roughness: 0.9 }));

  const chunkObjects: ScenerySceneObjects['chunkObjects'] = [];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (const ch of layout.chunks) {
    const grp = new THREE.Group();
    const spawnPair = (
      list: number[][],
      trunkG: THREE.BufferGeometry,
      tMat: THREE.Material,
      leafG: THREE.BufferGeometry,
      lMat: THREE.Material,
      cast: boolean,
    ) => {
      if (!list.length) return;
      const imT = new THREE.InstancedMesh(trunkG, tMat, list.length);
      const imL = new THREE.InstancedMesh(leafG, lMat, list.length);
      list.forEach((p, idx) => {
        dummy.position.set(p[0], p[1], p[2]);
        dummy.rotation.set(0, p[4], 0);
        dummy.scale.setScalar(p[3]);
        dummy.updateMatrix();
        imT.setMatrixAt(idx, dummy.matrix);
        imL.setMatrixAt(idx, dummy.matrix);
        tint.setScalar(p[5]);
        imL.setColorAt(idx, tint);
      });
      imT.castShadow = cast;
      imL.castShadow = cast;
      imT.receiveShadow = true;
      imL.receiveShadow = true;
      imT.frustumCulled = imL.frustumCulled = false;
      grp.add(imT, imL);
    };

    spawnPair(ch.pine, pineParts.trunk, trunkMat, pineParts.foliage, pineLeafMat, true);
    spawnPair(ch.birch, birchParts.trunk, birchTrunkMat, birchParts.foliage, birchLeafMat, true);
    spawnPair(ch.larch, pineParts.trunk, trunkMat, pineParts.foliage, larchLeafMat, true);
    spawnPair(ch.giant, giantParts.trunk, trunkMat, giantParts.foliage, pineLeafMat, true);

    if (ch.bush.length) {
      const imB = new THREE.InstancedMesh(bushCrossG, bushMat, ch.bush.length);
      ch.bush.forEach((b, idx) => {
        dummy.position.set(b[0], b[1], b[2]);
        dummy.rotation.set(0, b[4], 0);
        dummy.scale.set(b[3], b[3] * 0.9, b[3]);
        dummy.updateMatrix();
        imB.setMatrixAt(idx, dummy.matrix);
        tint.setScalar(b[5]);
        imB.setColorAt(idx, tint);
      });
      imB.receiveShadow = true;
      imB.frustumCulled = false;
      grp.add(imB);
    }

    if (ch.rock.length) {
      const imR = new THREE.InstancedMesh(rockG, rockMat, ch.rock.length);
      ch.rock.forEach((r, idx) => {
        dummy.position.set(r[0], r[1], r[2]);
        dummy.rotation.set(r[4] * 0.5, r[4], 0);
        dummy.scale.set(r[3], r[3] * 0.72, r[3] * 1.15);
        dummy.updateMatrix();
        imR.setMatrixAt(idx, dummy.matrix);
      });
      imR.castShadow = true;
      imR.receiveShadow = true;
      imR.frustumCulled = false;
      grp.add(imR);
    }

    root.add(grp);
    chunkObjects.push({ grp, cx: ch.cx, cz: ch.cz });
  }

  // 5. Hedges, Rails, Timber Stacks, Lamps, Chevrons, Signs & Start/Finish Arches
  if (layout.hedges.length) {
    const hm = regM(new THREE.MeshStandardMaterial({ map: T.hedgeMap, roughness: 0.94 }));
    const boxG = regG(new THREE.BoxGeometry(2.3, 1, 1.8));
    let totalSegments = 0;
    for (const run of layout.hedges) totalSegments += run.length;
    if (totalSegments > 0) {
      const im = new THREE.InstancedMesh(boxG, hm, totalSegments);
      let k = 0;
      for (const run of layout.hedges) {
        for (let i = 0; i < run.length; i++) {
          const p = run[i];
          const nxPt = run[Math.min(run.length - 1, i + 1)];
          const pvPt = run[Math.max(0, i - 1)];
          const yaw = -Math.atan2(nxPt.z - pvPt.z, nxPt.x - pvPt.x);
          dummy.position.set(p.x, p.y + p.h * 0.45, p.z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, p.h, 1);
          dummy.updateMatrix();
          im.setMatrixAt(k++, dummy.matrix);
        }
      }
      im.castShadow = true;
      im.receiveShadow = true;
      root.add(im);
    }
  }

  if (layout.logs.length) {
    const logG = regG(new THREE.CylinderGeometry(0.21, 0.21, 3.8, 10).rotateZ(Math.PI / 2));
    const logM = regM(new THREE.MeshStandardMaterial({ map: T.pineBark, roughness: 0.92 }));
    const im = new THREE.InstancedMesh(logG, logM, layout.logs.length);
    layout.logs.forEach((l, j) => {
      dummy.position.set(l[0], l[1], l[2]);
      dummy.rotation.set(0, -l[3], 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(j, dummy.matrix);
    });
    im.castShadow = im.receiveShadow = true;
    root.add(im);
  }

  const poleMat = regM(new THREE.MeshStandardMaterial({ color: 0x363b40, metalness: 0.4, roughness: 0.5 }));
  if (layout.rails.length) {
    const railMat = regM(new THREE.MeshStandardMaterial({ color: 0xb4bac0, metalness: 0.45, roughness: 0.4 }));
    const beamG = regG(new THREE.BoxGeometry(1, 0.3, 0.07));
    const postG = regG(new THREE.BoxGeometry(0.09, 1.35, 0.09));
    let nB = 0;
    let nP = 0;
    for (const r of layout.rails) {
      nB += Math.max(0, r.points.length - 1);
      nP += Math.ceil(r.points.length / 2);
    }
    if (nB > 0) {
      const bm = new THREE.InstancedMesh(beamG, railMat, nB);
      const pm = new THREE.InstancedMesh(postG, poleMat, nP);
      let bi = 0;
      let pi = 0;
      for (const r of layout.rails) {
        for (let k = 0; k < r.points.length; k++) {
          const p = r.points[k];
          if (k % 2 === 0 && pi < nP) {
            dummy.position.set(p[0], p[1] + 0.05, p[2]);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            pm.setMatrixAt(pi++, dummy.matrix);
          }
          if (k > 0 && bi < nB) {
            const q = r.points[k - 1];
            dummy.position.set((q[0] + p[0]) * 0.5, (q[1] + p[1]) * 0.5 + 0.55, (q[2] + p[2]) * 0.5);
            dummy.rotation.set(0, -Math.atan2(p[2] - q[2], p[0] - q[0]), 0);
            dummy.scale.set(Math.hypot(p[0] - q[0], p[2] - q[2]) + 0.04, 1, 1);
            dummy.updateMatrix();
            bm.setMatrixAt(bi++, dummy.matrix);
          }
        }
      }
      bm.castShadow = bm.receiveShadow = true;
      root.add(bm, pm);
    }
  }

  // Street lamps (for Crown Pass night/dusk dynamic lighting)
  const lampHeads: ScenerySceneObjects['lampHeads'] = [];
  const lampSpots: THREE.SpotLight[] = [];
  if (layout.lamps.length) {
    const lPoleG = regG(new THREE.CylinderGeometry(0.06, 0.09, 6.8, 8));
    lPoleG.translate(0, 3.4, 0);
    const armG = regG(new THREE.BoxGeometry(1.5, 0.12, 0.12));
    armG.translate(0.75, 6.75, 0);
    const lMat = regM(new THREE.MeshBasicMaterial({ color: opts.nightLights > 0.5 ? 0xffd9a0 : 0x7a7e84 }));
    const imP = new THREE.InstancedMesh(lPoleG, poleMat, layout.lamps.length);
    const imL = new THREE.InstancedMesh(armG, lMat, layout.lamps.length);
    layout.lamps.forEach((l, j) => {
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      imP.setMatrixAt(j, dummy.matrix);
      imL.setMatrixAt(j, dummy.matrix);
      lampHeads.push({
        x: l.headX,
        y: l.headY,
        z: l.headZ,
        rx: Math.cos(l.rotY),
        rz: Math.sin(l.rotY),
      });
    });
    root.add(imP, imL);
    if (opts.nightLights >= 0.4) {
      for (let k = 0; k < 4; k++) {
        const sp = new THREE.SpotLight(0xffc98a, 0, 28, 1.0, 0.75, 1.8);
        root.add(sp, sp.target);
        lampSpots.push(sp);
      }
    }
  }

  // Hairpin Chevrons & Road Signs
  if (layout.chevrons.length) {
    const chMat = regM(new THREE.MeshStandardMaterial({ map: T.chevronMap, roughness: 0.45 }));
    const boardG = regG(new THREE.PlaneGeometry(2.6, 0.66));
    const postG = regG(new THREE.BoxGeometry(0.08, 1.2, 0.08));
    for (const c of layout.chevrons) {
      const m = new THREE.Mesh(boardG, chMat);
      m.position.set(c.x, c.y + 1.15, c.z);
      m.rotation.y = c.rotY;
      if (c.flip) m.scale.x = -1;
      const pL = new THREE.Mesh(postG, poleMat);
      pL.position.set(c.x + Math.cos(c.rotY) * 1.1, c.y + 0.55, c.z - Math.sin(c.rotY) * 1.1);
      const pR = new THREE.Mesh(postG, poleMat);
      pR.position.set(c.x - Math.cos(c.rotY) * 1.1, c.y + 0.55, c.z + Math.sin(c.rotY) * 1.1);
      root.add(m, pL, pR);
    }
  }

  if (layout.signs.length) {
    const pG = regG(new THREE.BoxGeometry(0.07, 1.8, 0.07));
    for (const sg of layout.signs) {
      const m = regM(new THREE.MeshBasicMaterial({ map: T.signTex(sg.kind, sg.text), side: THREE.DoubleSide }));
      const pl = new THREE.Mesh(regG(new THREE.PlaneGeometry(sg.width, sg.height)), m);
      pl.position.set(sg.x, sg.y + 1.55 + sg.height * 0.5, sg.z);
      pl.rotation.y = sg.rotY;
      const pole = new THREE.Mesh(pG, poleMat);
      pole.position.set(sg.x, sg.y + 0.9, sg.z);
      root.add(pl, pole);
    }
  }

  // Start & Finish Overhead Rally Gantry Arches
  const buildArch = (sPos: number, bannerTex: THREE.Texture) => {
    const c = roadCenterAt(road, sPos);
    const grp = new THREE.Group();
    const pG = regG(new THREE.BoxGeometry(0.24, 5.1, 0.24));
    for (const sd of [-1, 1]) {
      const p = new THREE.Mesh(pG, poleMat);
      p.position.set(0, 2.5, sd * (HALF_ROAD + 1.25));
      p.castShadow = true;
      grp.add(p);
    }
    const banM = regM(new THREE.MeshBasicMaterial({ map: bannerTex }));
    const ban = new THREE.Mesh(
      regG(new THREE.BoxGeometry(0.18, 1.25, 2 * HALF_ROAD + 2.7)),
      [banM, banM, poleMat, poleMat, poleMat, poleMat],
    );
    ban.position.set(0, 4.65, 0);
    ban.castShadow = true;
    grp.add(ban);
    grp.position.set(c.x, c.y, c.z);
    grp.rotation.y = -c.h;
    root.add(grp);
  };
  buildArch(road.startS, T.startBanner);
  buildArch(road.finishS, T.finishBanner);

  // 6. Instanced GPU Roadside Grass Tufts (Enhanced Tier)
  let grassMesh: THREE.InstancedMesh | null = null;
  if (isEnhanced && opts.grassDensity > 0) {
    const count = Math.round(clamp(road.length * 1.15 * opts.grassDensity, 800, 4200));
    const gTex = T.grassTuft;
    const gMat = regM(
      new THREE.MeshStandardMaterial({
        map: gTex,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.9,
      }),
    );
    const bladeG = bushCrossG;
    grassMesh = new THREE.InstancedMesh(bladeG, gMat, count);
    let idx = 0;
    const gNoise = makeNoise2(1777);
    for (let s = 20; s < road.finishS + 40 && idx < count; s += road.finishS / count) {
      const i = Math.min(road.N - 1, Math.round(s / road.ds));
      const side = (idx % 2 === 0 ? 1 : -1);
      const latDist = HALF_ROAD + 0.65 + Math.pow(Math.abs(gNoise(s * 0.37, idx * 0.13)), 1.3) * 10;
      const fx = Math.cos(road.hs[i]);
      const fz = Math.sin(road.hs[i]);
      const gx = road.xs[i] - fz * side * latDist + (idx % 3 - 1) * 0.6;
      const gz = road.zs[i] + fx * side * latDist + ((idx % 5) - 2) * 0.5;
      const q = opts.roadQuery.global(gx, gz, 1);
      if (q && Math.abs(q.d) < q.e + 0.2) continue;
      const gy = terrain.heightAt(gx, gz) - 0.05;
      const sc = 0.42 + (idx % 7) * 0.07;
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set(0, (idx * 1.7) % TAU, 0);
      dummy.scale.set(sc, sc * 0.9, sc);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(idx++, dummy.matrix);
    }
    grassMesh.count = idx;
    grassMesh.receiveShadow = true;
    grassMesh.frustumCulled = false;
    root.add(grassMesh);
  }

  // 7. Distant Horizon Mountain Peak Ring
  let distantPeaks: THREE.Mesh | null = null;
  if (stage.biome === 'mountain' || stage.biome === 'alpine' || stage.weather === 'sunset') {
    const SEG = 180;
    const pp: number[] = [];
    const pc: number[] = [];
    const pidx: number[] = [];
    const base = road.meanY - 60;
    const R = 680;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * TAU;
      const h = 110 + 75 * Math.sin(a * 5 + 0.7) + 45 * Math.cos(a * 11 + 1.9) + 25 * Math.sin(a * 23);
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      const snow = h * 0.74;
      pp.push(cx, base - 80, cz, cx, base + snow, cz, cx, base + h, cz);
      pc.push(0.28, 0.34, 0.38, 0.36, 0.42, 0.48, 0.85, 0.9, 0.95);
      if (j < SEG) {
        const v = j * 3;
        pidx.push(v, v + 3, v + 1, v + 1, v + 3, v + 4, v + 1, v + 4, v + 2, v + 2, v + 4, v + 5);
      }
    }
    const pg = regG(new THREE.BufferGeometry());
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
    pg.setIndex(pidx);
    const pMat = regM(new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.DoubleSide }));
    distantPeaks = new THREE.Mesh(pg, pMat);
    distantPeaks.frustumCulled = false;
    distantPeaks.renderOrder = -1;
    root.add(distantPeaks);
  }

  const updateFollow: ScenerySceneObjects['updateFollow'] = (x, _y, z, cam, fogRange, nightAmt, shadowsOn) => {
    const cullR2 = (fogRange + 110) * (fogRange + 110);
    const shR2 = 145 * 145;
    for (const c of chunkObjects) {
      const d2 = (c.cx - x) ** 2 + (c.cz - z) ** 2;
      c.grp.visible = d2 < cullR2;
      if (c.grp.visible) {
        const wantShadow = shadowsOn && d2 < shR2;
        for (const ch of c.grp.children) ch.castShadow = wantShadow;
      }
    }
    if (distantPeaks) distantPeaks.position.set(x, 0, z);
    if (lampSpots.length && lampHeads.length) {
      const forward = new THREE.Vector3();
      cam.getWorldDirection(forward);
      const near = lampHeads
        .map((h, i) => {
          const dx = h.x - x;
          const dz = h.z - z;
          const d = Math.hypot(dx, dz);
          const dot = d > 0.1 ? (dx * forward.x + dz * forward.z) / d : 1;
          return { i, score: d + 18 * (1 - dot), d };
        })
        .filter((e) => e.d < 110)
        .sort((a, b) => a.score - b.score);

      for (let sIdx = 0; sIdx < lampSpots.length; sIdx++) {
        const sp = lampSpots[sIdx];
        const hit = near[sIdx];
        if (!hit) {
          sp.intensity = 0;
          continue;
        }
        const h = lampHeads[hit.i];
        sp.position.set(h.x, h.y, h.z);
        sp.target.position.set(h.x + h.rx * 0.6, h.y - 6.7, h.z - h.rz * 0.6);
        sp.intensity = nightAmt * 28 * (1 - smoothstep(55, 85, hit.d));
      }
    }
  };

  const setWet: ScenerySceneObjects['setWet'] = (wet, rainAmt) => {
    if (puddleMesh) puddleMesh.visible = wet && opts.puddlesOn;
    for (const m of wetMats) {
      if (m.userData.uWet) m.userData.uWet.value = rainAmt;
    }
  };

  return {
    root,
    chunkObjects,
    lampSpots,
    lampHeads,
    puddleMesh,
    grassMesh,
    distantPeaks,
    wetMats,
    updateFollow,
    setWet,
    dispose: () => {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
