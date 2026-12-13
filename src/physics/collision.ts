export interface Obstacle {
  x: number;
  z: number;
  r: number;
  kind: 'tree' | 'rock' | 'rail' | 'post' | 'hedge' | 'giant';
}

export class ObstacleHash {
  private readonly cellSize = 6;
  private readonly map = new Map<number, Obstacle[]>();

  private key(cx: number, cz: number): number {
    return (cx + 8192) * 16384 + (cz + 8192);
  }

  add(obs: Obstacle): void {
    const cx = Math.floor(obs.x / this.cellSize);
    const cz = Math.floor(obs.z / this.cellSize);
    const k = this.key(cx, cz);
    let arr = this.map.get(k);
    if (!arr) {
      arr = [];
      this.map.set(k, arr);
    }
    arr.push(obs);
  }

  forEachNear(x: number, z: number, cb: (obs: Obstacle) => void): void {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = this.map.get(this.key(cx + a, cz + b));
        if (list) {
          for (const o of list) cb(o);
        }
      }
    }
  }
}

export interface CollisionHit {
  impactSpeed: number;
  damageAdded: number;
  nx: number;
  nz: number;
}

export function resolveObstacleCollisions(opts: {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rYaw: number;
  carRadius: number;
  toughness: number;
  heading: number;
  obsHash: ObstacleHash | null;
}): {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rYaw: number;
  hit: CollisionHit | null;
} {
  let { x, z, vx, vz, rYaw } = opts;
  if (!opts.obsHash) return { x, z, vx, vz, rYaw, hit: null };

  let worstHit: CollisionHit | null = null;
  const hx = Math.cos(opts.heading);
  const hz = Math.sin(opts.heading);

  opts.obsHash.forEachNear(x, z, (obs) => {
    const dx = x - obs.x;
    const dz = z - obs.z;
    const minDist = opts.carRadius + obs.r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDist * minDist || d2 < 1e-8) return;

    const d = Math.sqrt(d2);
    const nx = dx / d;
    const nz = dz / d;
    const pen = minDist - d;
    x += nx * pen;
    z += nz * pen;

    const vn = vx * nx + vz * nz;
    if (vn < 0) {
      const imp = -vn;
      const restitution = obs.kind === 'hedge' ? 0.14 : obs.kind === 'rail' ? 0.3 : 0.24;
      vx -= (1 + restitution) * vn * nx;
      vz -= (1 + restitution) * vn * nz;
      // Glancing tangential scrape drag
      vx *= 0.88;
      vz *= 0.88;

      // Rotational torque from offset hit (side of nose vs center)
      const sideCross = hx * nz - hz * nx;
      rYaw += sideCross * Math.min(4.0, imp * 0.22);

      if (imp > 2.6) {
        const kSoft = obs.kind === 'hedge' ? 0.4 : obs.kind === 'rail' ? 0.55 : 1.0;
        const dmg = Math.min(0.32, ((imp - 2.6) * 0.011 * kSoft) / Math.max(0.65, opts.toughness));
        if (!worstHit || imp > worstHit.impactSpeed) {
          worstHit = { impactSpeed: imp, damageAdded: dmg, nx, nz };
        }
      }
    }
  });

  return { x, z, vx, vz, rYaw, hit: worstHit };
}
