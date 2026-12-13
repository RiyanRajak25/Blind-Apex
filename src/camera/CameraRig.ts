import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import type { CameraMode, GameSettings, ReplayCameraMode } from '../core/state';

export class CameraRig {
  private lookYaw = 0;
  private cornerYaw = 0;
  private surgeX = 0;
  private curFov = 76;
  private smoothChasePos = new THREE.Vector3();
  private smoothChaseLook = new THREE.Vector3();
  private chaseInit = false;

  // Garage orbit spherical coords
  garageMode: 'outside' | 'inside' = 'outside';
  orbitYaw = 0.72;
  orbitPitch = 0.24;
  orbitDist = 5.0;

  private readonly _pos = new THREE.Vector3();
  private readonly _target = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();

  reset(): void {
    this.lookYaw = 0;
    this.cornerYaw = 0;
    this.surgeX = 0;
    this.chaseInit = false;
  }

  applyLayers(camera: THREE.PerspectiveCamera, isCockpit: boolean): void {
    camera.layers.enable(0);
    if (isCockpit) {
      camera.layers.enable(2);
      camera.layers.disable(1);
    } else {
      camera.layers.enable(1);
      camera.layers.disable(2);
    }
  }

  updateLive(opts: {
    camera: THREE.PerspectiveCamera;
    mode: CameraMode;
    settings: GameSettings;
    carPos: THREE.Vector3;
    chassisQuat: THREE.Quaternion;
    carSpeed: number;
    accel: number;
    steerNorm: number;
    carYawRate: number;
    carImpact: number;
    offroad: boolean;
    rough: number;
    lookLeft: boolean;
    lookRight: boolean;
    lookBack: boolean;
    groundAt: (x: number, z: number) => number;
    timeSec: number;
    dt: number;
  }): void {
    const { camera, mode, settings, dt } = opts;
    this.applyLayers(camera, mode === 'cockpit');

    // Look Q/E + corner anticipation
    const desiredLook = opts.lookBack ? Math.PI : (opts.lookLeft ? 0.88 : opts.lookRight ? -0.88 : 0);
    this.lookYaw = lerp(this.lookYaw, desiredLook, Math.min(1, dt * 11));
    const wantCorner = settings.lookIntoCorners ? clamp(-opts.carYawRate * 0.12 + opts.steerNorm * 0.08, -0.22, 0.22) : 0;
    this.cornerYaw = lerp(this.cornerYaw, wantCorner, Math.min(1, dt * 6));

    // FOV speed widening
    const speedK = clamp(Math.abs(opts.carSpeed) / 62, 0, 1);
    const targetFov = settings.fov + (settings.speedWiden ? speedK * 9.5 : 0);
    this.curFov = lerp(this.curFov, targetFov, Math.min(1, dt * 5));
    if (Math.abs(camera.fov - this.curFov) > 0.05) {
      camera.fov = this.curFov;
      camera.updateProjectionMatrix();
    }

    // Roughness & landing impact shake
    const shakeMag = settings.camShake
      ? opts.carImpact * 0.055 + (Math.abs(opts.carSpeed) > 3 ? (opts.offroad ? 0.024 : opts.rough * 0.008) * clamp(Math.abs(opts.carSpeed) / 30, 0, 1) : 0)
      : 0;
    const sx = (Math.sin(opts.timeSec * 41) + Math.cos(opts.timeSec * 67)) * 0.5 * shakeMag;
    const sy = (Math.cos(opts.timeSec * 53) + Math.sin(opts.timeSec * 31)) * 0.5 * shakeMag;

    if (mode === 'cockpit') {
      const surgeGoal = opts.accel > 0
        ? -clamp(opts.accel / 12, 0, 1) * 0.065 * settings.accelPushBack
        : -clamp(opts.accel / 14, -1, 0) * 0.075 * settings.brakePushForward;
      this.surgeX = lerp(this.surgeX, surgeGoal, Math.min(1, dt * 8));

      // Seated driver eye inside LHD rally cockpit (-0.46, 1.255, -0.37) looking +X forward over wheel to gauges
      this._pos.set(-0.46 + this.surgeX, 1.255 + sy * 0.4, -0.37 + sx * 0.3);
      this._pos.applyQuaternion(opts.chassisQuat).add(opts.carPos);

      const totYaw = this.lookYaw + this.cornerYaw;
      this._target.set(
        -0.46 + Math.cos(totYaw) * 18,
        1.19 + sy * 0.6,
        -0.37 - Math.sin(totYaw) * 18 + sx * 0.5,
      );
      this._target.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      this._up.set(0, 1, 0).applyQuaternion(opts.chassisQuat);
      camera.position.copy(this._pos);
      camera.up.copy(this._up);
      camera.lookAt(this._target);
    } else if (mode === 'hood') {
      this._pos.set(0.45, 1.38 + sy * 0.3, 0);
      this._pos.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      this._target.set(20, 1.18 + sy * 0.5, 0);
      this._target.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      this._up.set(0, 1, 0).applyQuaternion(opts.chassisQuat);
      camera.position.copy(this._pos);
      camera.up.copy(this._up);
      camera.lookAt(this._target);
    } else if (mode === 'bumper') {
      this._pos.set(2.04, 0.72 + sy * 0.3, 0);
      this._pos.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      this._target.set(22, 0.78 + sy * 0.5, 0);
      this._target.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      this._up.set(0, 1, 0).applyQuaternion(opts.chassisQuat);
      camera.position.copy(this._pos);
      camera.up.copy(this._up);
      camera.lookAt(this._target);
    } else {
      // Third-person chase cam with smooth spring lag & terrain collision protection
      const localCam = new THREE.Vector3(-5.8 - speedK * 0.7, 2.25, 0);
      const localLook = new THREE.Vector3(6.5, 1.25, 0);
      localCam.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      localLook.applyQuaternion(opts.chassisQuat).add(opts.carPos);
      const floorY = opts.groundAt(localCam.x, localCam.z) + 0.9;
      if (localCam.y < floorY) localCam.y = floorY;
      if (!this.chaseInit) {
        this.smoothChasePos.copy(localCam);
        this.smoothChaseLook.copy(localLook);
        this.chaseInit = true;
      } else {
        const sPos = Math.min(1, dt * 8.5);
        const sLook = Math.min(1, dt * 11.5);
        this.smoothChasePos.lerp(localCam, sPos);
        this.smoothChaseLook.lerp(localLook, sLook);
      }
      camera.position.copy(this.smoothChasePos);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.smoothChaseLook);
    }
  }

  updateReplay(opts: {
    camera: THREE.PerspectiveCamera;
    angle: ReplayCameraMode;
    carPos: THREE.Vector3;
    chassisQuat: THREE.Quaternion;
    carHeading: number;
    timeSec: number;
    groundAt: (x: number, z: number) => number;
    dt: number;
    settings: GameSettings;
  }): void {
    const { camera, angle } = opts;
    if (angle === 'cockpit') {
      this.updateLive({
        camera,
        mode: 'cockpit',
        settings: opts.settings,
        carPos: opts.carPos,
        chassisQuat: opts.chassisQuat,
        carSpeed: 20,
        accel: 0,
        steerNorm: 0,
        carYawRate: 0,
        carImpact: 0,
        offroad: false,
        rough: 0,
        lookLeft: false,
        lookRight: false,
        lookBack: false,
        groundAt: opts.groundAt,
        timeSec: opts.timeSec,
        dt: opts.dt,
      });
      return;
    }

    this.applyLayers(camera, false);
    camera.fov = 64;
    camera.updateProjectionMatrix();

    if (angle === 'chase') {
      const p = new THREE.Vector3(-6.2, 2.35, 0).applyQuaternion(opts.chassisQuat).add(opts.carPos);
      const fl = opts.groundAt(p.x, p.z) + 0.9;
      if (p.y < fl) p.y = fl;
      camera.position.lerp(p, Math.min(1, opts.dt * 7));
      camera.up.set(0, 1, 0);
      camera.lookAt(opts.carPos.x, opts.carPos.y + 1.0, opts.carPos.z);
    } else if (angle === 'roadside') {
      // Dynamic trackside TV camera leaping every ~6.5 seconds ahead of the car
      const slot = Math.floor(opts.timeSec / 6.5);
      const side = slot % 2 === 0 ? 1 : -1;
      const hx = Math.cos(opts.carHeading);
      const hz = Math.sin(opts.carHeading);
      const rx = opts.carPos.x + hx * 18 - hz * side * 6.5;
      const rz = opts.carPos.z + hz * 18 + hx * side * 6.5;
      if (camera.position.distanceTo(opts.carPos) > 55) {
        camera.position.set(rx, opts.groundAt(rx, rz) + 2.2, rz);
      }
      camera.up.set(0, 1, 0);
      camera.lookAt(opts.carPos.x, opts.carPos.y + 0.9, opts.carPos.z);
    } else {
      // Helicopter panoramic tracking angle
      const p = new THREE.Vector3(
        opts.carPos.x - Math.cos(opts.carHeading) * 14 + Math.sin(opts.carHeading) * 11,
        opts.carPos.y + 12.5,
        opts.carPos.z - Math.sin(opts.carHeading) * 14 - Math.cos(opts.carHeading) * 11,
      );
      camera.position.lerp(p, Math.min(1, opts.dt * 4));
      camera.up.set(0, 1, 0);
      camera.lookAt(opts.carPos.x, opts.carPos.y + 0.8, opts.carPos.z);
    }
  }

  updateGarage(opts: {
    camera: THREE.PerspectiveCamera;
    carPos: THREE.Vector3;
    carHeading: number;
    rideHeight: number;
    dt: number;
  }): void {
    const { camera, carPos, carHeading } = opts;
    if (this.garageMode === 'inside') {
      this.applyLayers(camera, true);
      camera.fov = 72;
      camera.updateProjectionMatrix();
      const eye = new THREE.Vector3(-0.62, 1.24 + opts.rideHeight, -0.34);
      const look = new THREE.Vector3(0.45, 0.98 + opts.rideHeight, 0.08);
      eye.applyAxisAngle(new THREE.Vector3(0, 1, 0), -carHeading).add(carPos);
      look.applyAxisAngle(new THREE.Vector3(0, 1, 0), -carHeading).add(carPos);
      camera.position.lerp(eye, Math.min(1, opts.dt * 8));
      camera.up.set(0, 1, 0);
      camera.lookAt(look);
      return;
    }

    this.applyLayers(camera, false);
    camera.fov = 48;
    camera.updateProjectionMatrix();
    const ang = -carHeading + this.orbitYaw;
    const tx = carPos.x + Math.cos(ang) * Math.cos(this.orbitPitch) * this.orbitDist;
    const ty = carPos.y + 0.8 + Math.sin(this.orbitPitch) * this.orbitDist;
    const tz = carPos.z + Math.sin(ang) * Math.cos(this.orbitPitch) * this.orbitDist;
    camera.position.set(tx, ty, tz);
    camera.up.set(0, 1, 0);
    camera.lookAt(carPos.x, carPos.y + 0.72, carPos.z);
  }
}
