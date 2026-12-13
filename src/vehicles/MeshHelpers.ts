import * as THREE from 'three';

export function makeRoundedBox(
  w: number,
  h: number,
  d: number,
  r: number,
): THREE.BufferGeometry {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, d - 2 * rr),
    bevelEnabled: rr > 0.001,
    bevelThickness: rr,
    bevelSize: rr,
    bevelSegments: 2,
    curveSegments: 3,
  });
  g.center();
  return g;
}

export function makeRod(
  a: [number, number, number],
  b: [number, number, number],
  r: number,
  radial = 10,
): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = Math.max(0.001, dir.length());
  const g = new THREE.CylinderGeometry(r, r, len, radial);
  const mid = va.clone().add(vb).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

export function makeTubePath(
  pts: [number, number, number][],
  r: number,
  tubularSegs = 28,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, tubularSegs, r, 10, false);
}

/** Simple geometry merger grouping many parts into one draw call per material */
export class MergeBucket {
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly _m = new THREE.Matrix4();
  private readonly _p = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();
  private readonly _s = new THREE.Vector3();

  add(
    geo: THREE.BufferGeometry,
    pos?: [number, number, number],
    rot?: [number, number, number] | THREE.Quaternion,
    scale?: [number, number, number],
  ): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    this._p.set(...(pos ?? [0, 0, 0]));
    if (rot instanceof THREE.Quaternion) {
      this._q.copy(rot);
    } else if (rot) {
      this._e.set(rot[0], rot[1], rot[2]);
      this._q.setFromEuler(this._e);
    } else {
      this._q.identity();
    }
    this._s.set(...(scale ?? [1, 1, 1]));
    this._m.compose(this._p, this._q, this._s);
    g.applyMatrix4(this._m);
    this.geos.push(g);
    return this;
  }

  buildMesh(mat: THREE.Material, parent?: THREE.Object3D, castShadow = true): THREE.Mesh | null {
    if (!this.geos.length) return null;
    let totalVerts = 0;
    for (const g of this.geos) totalVerts += g.attributes.position.count;
    const pos = new Float32Array(totalVerts * 3);
    const norm = new Float32Array(totalVerts * 3);
    const uv = new Float32Array(totalVerts * 2);
    let offset = 0;
    for (const g of this.geos) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const idx3 = (offset + i) * 3;
        const idx2 = (offset + i) * 2;
        pos[idx3] = p.getX(i);
        pos[idx3 + 1] = p.getY(i);
        pos[idx3 + 2] = p.getZ(i);
        norm[idx3] = n.getX(i);
        norm[idx3 + 1] = n.getY(i);
        norm[idx3 + 2] = n.getZ(i);
        uv[idx2] = u ? u.getX(i) : 0;
        uv[idx2 + 1] = u ? u.getY(i) : 0;
      }
      offset += p.count;
      g.dispose();
    }
    this.geos.length = 0;

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (parent) parent.add(mesh);
    return mesh;
  }
}
