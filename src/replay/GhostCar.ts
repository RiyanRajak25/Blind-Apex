import * as THREE from 'three';
import { clamp, lerp, wrapAngle } from '../core/math';
import type { CompactGhostFrame } from './Recorder';

export class GhostCarVisual {
  readonly mesh: THREE.Group;
  private frames: CompactGhostFrame[] = [];
  private cursor = 0;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly bodyGeo: THREE.BufferGeometry;

  constructor() {
    this.mesh = new THREE.Group();
    this.mat = new THREE.MeshBasicMaterial({
      color: 0x56d8ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      wireframe: false,
    });
    this.bodyGeo = new THREE.BoxGeometry(3.8, 1.15, 1.72);
    const b = new THREE.Mesh(this.bodyGeo, this.mat);
    b.position.y = 0.72;
    this.mesh.add(b);
    this.mesh.visible = false;
  }

  setFrames(frames: CompactGhostFrame[] | null): void {
    this.frames = frames ?? [];
    this.cursor = 0;
    this.mesh.visible = this.frames.length >= 2;
  }

  update(timeSec: number): void {
    if (this.frames.length < 2) {
      this.mesh.visible = false;
      return;
    }
    while (this.cursor < this.frames.length - 2 && this.frames[this.cursor + 1][0] <= timeSec) {
      this.cursor++;
    }
    while (this.cursor > 0 && this.frames[this.cursor][0] > timeSec) {
      this.cursor--;
    }
    const a = this.frames[this.cursor];
    const b = this.frames[Math.min(this.frames.length - 1, this.cursor + 1)];
    const span = b[0] - a[0];
    const f = span > 1e-5 ? clamp((timeSec - a[0]) / span, 0, 1) : 0;
    this.mesh.position.set(lerp(a[2], b[2], f), lerp(a[3], b[3], f), lerp(a[4], b[4], f));
    const h = a[5] + wrapAngle(b[5] - a[5]) * f;
    this.mesh.rotation.y = -h;
    this.mesh.visible = timeSec <= this.frames[this.frames.length - 1][0];
  }

  dispose(): void {
    this.bodyGeo.dispose();
    this.mat.dispose();
  }
}
