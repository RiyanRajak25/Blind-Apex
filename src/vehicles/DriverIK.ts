import * as THREE from 'three';

export interface IKArm {
  up: THREE.Mesh;
  elb: THREE.Mesh;
  fo: THREE.Mesh;
  hand: THREE.Group;
  shoulder: THREE.Vector3;
  pole: THREE.Vector3;
  lenA: number;
  lenB: number;
}

const _vDiff = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vSide = new THREE.Vector3();
const _vOrtho = new THREE.Vector3();
const _vElb = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vUpY = new THREE.Vector3(0, 1, 0);
const _qTmp = new THREE.Quaternion();

/** Analytic 2-bone triangle IK solver placing shoulder -> elbow -> wrist/hand */
export function solveIKArm(arm: IKArm, wristTarget: THREE.Vector3, handQuat: THREE.Quaternion): void {
  const S = arm.shoulder;
  const a = arm.lenA;
  const b = arm.lenB;

  _vDiff.copy(wristTarget).sub(S);
  let d = _vDiff.length();
  const minD = Math.abs(a - b) + 0.02;
  const maxD = a + b - 0.015;
  if (d < 1e-4) d = minD;
  const clampedD = Math.min(maxD, Math.max(minD, d));
  _vDir.copy(_vDiff).divideScalar(d);

  // Law of cosines for upper-arm lift height & offset along S->T
  const x = (clampedD * clampedD + a * a - b * b) / (2 * clampedD);
  const h = Math.sqrt(Math.max(0, a * a - x * x));

  // Orthogonal pole direction perpendicular to S->T
  _vSide.copy(arm.pole).addScaledVector(_vDir, -arm.pole.dot(_vDir));
  if (_vSide.lengthSq() < 1e-5) {
    _vSide.set(0, -1, 0);
  } else {
    _vSide.normalize();
  }
  _vOrtho.copy(_vSide);

  _vElb.copy(S).addScaledVector(_vDir, x).addScaledVector(_vOrtho, h);

  // Place upper sleeve S -> E
  _vMid.copy(S).lerp(_vElb, 0.5);
  arm.up.position.copy(_vMid);
  _vDiff.copy(_vElb).sub(S).normalize();
  _qTmp.setFromUnitVectors(_vUpY, _vDiff);
  arm.up.quaternion.copy(_qTmp);
  arm.up.scale.set(1, S.distanceTo(_vElb) / 0.28, 1);

  // Place elbow sphere
  arm.elb.position.copy(_vElb);

  // Place forearm E -> Target
  const actualTarget = S.clone().addScaledVector(_vDir, clampedD);
  _vMid.copy(_vElb).lerp(actualTarget, 0.5);
  arm.fo.position.copy(_vMid);
  _vDiff.copy(actualTarget).sub(_vElb).normalize();
  _qTmp.setFromUnitVectors(_vUpY, _vDiff);
  arm.fo.quaternion.copy(_qTmp);
  arm.fo.scale.set(1, _vElb.distanceTo(actualTarget) / 0.27, 1);

  // Orient gloved hand + knitted cuff smoothly with forearm + rim tangent
  arm.hand.position.copy(actualTarget);
  arm.hand.quaternion.copy(handQuat);
}
