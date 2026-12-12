import * as THREE from 'three';
import type { AnimationAssetDefinition } from '../types';

const FRONT_UPPER = 0.42;
const FRONT_LOWER = 0.40;
const HIND_THIGH = 0.44;
const HIND_SHIN = 0.40;
const HIND_META = 0.25;

const _upVec = new THREE.Vector3(0, -1, 0);
const _tmpDir = new THREE.Vector3();
const _poleVec = new THREE.Vector3();
const _bendAxis = new THREE.Vector3();
const _invRoot = new THREE.Matrix4();

const _shoulderL = new THREE.Vector3();
const _shoulderR = new THREE.Vector3();
const _hipL = new THREE.Vector3();
const _hipR = new THREE.Vector3();
const _pawFL = new THREE.Vector3();
const _pawFR = new THREE.Vector3();
const _pawBL = new THREE.Vector3();
const _pawBR = new THREE.Vector3();
const _hockL = new THREE.Vector3();
const _hockR = new THREE.Vector3();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function solveTwoBoneIK(
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  len1: number,
  len2: number,
  bendDirZ: number,
  bendDirX = 0
): THREE.Vector3 {
  const dx = targetPos.x - rootPos.x;
  const dy = targetPos.y - rootPos.y;
  const dz = targetPos.z - rootPos.z;
  const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const maxReach = (len1 + len2) * 0.992;
  const minReach = Math.abs(len1 - len2) + 0.025;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const angle = Math.acos(cosA);

  const dir = new THREE.Vector3(dx, dy, dz);
  if (rawDist > 1e-5) dir.divideScalar(rawDist);
  else dir.set(0, -1, 0);

  _poleVec.set(bendDirX, 0.12, bendDirZ).normalize();
  _bendAxis.copy(_poleVec).addScaledVector(dir, -_poleVec.dot(dir));
  if (_bendAxis.lengthSq() < 1e-5) _bendAxis.set(bendDirX, 0, bendDirZ);
  _bendAxis.normalize();

  return rootPos
    .clone()
    .addScaledVector(dir, len1 * Math.cos(angle))
    .addScaledVector(_bendAxis, len1 * Math.sin(angle));
}

function orientBone(obj: THREE.Object3D | undefined, a: THREE.Vector3, b: THREE.Vector3): void {
  if (!obj) return;
  obj.position.copy(a);
  _tmpDir.subVectors(b, a);
  const len = _tmpDir.length();
  if (len > 1e-5) {
    _tmpDir.divideScalar(len);
    obj.quaternion.setFromUnitVectors(_upVec, _tmpDir);
  }
}

const smilodonAcechoClasico: AnimationAssetDefinition = {
  id: 'smilodon-acecho-clasico',
  name: 'Acecho Clásico (IK)',
  description: 'Animación original de acecho a punto de atacar con carga trasera, gruñido, orejas atrás y patas IK.',
  targetModelId: 'smilodon-clasico',
  defaultDurationSec: 4.8,
  controls: [
    { key: 'intensity', label: 'Intensidad', type: 'number', defaultValue: 1, min: 0.2, max: 1.6, step: 0.1 },
    { key: 'pounceMode', label: 'Impulso de salto (0=No, 1=Sí)', type: 'number', defaultValue: 0, min: 0, max: 1, step: 1 },
  ],
  update(rig, normalizedTime, options = {}) {
    const root = rig.root;
    const pelvis = rig.pelvisPivot;
    const waist = rig.waistPivot;
    const chest = rig.chestPivot;
    const chestBreath = rig.chestBreathPivot;
    const neck = rig.neckPivot;
    const head = rig.headPivot;
    const jaw = rig.jawPivot;
    if (!root || !pelvis || !waist || !chest || !neck || !head || !jaw) return;

    const u = ((normalizedTime % 1) + 1) % 1;
    const tau = u * Math.PI * 2;
    const intensity = typeof options.intensity === 'number' ? options.intensity : 1;
    const withPounce = typeof options.pounceMode === 'number' && options.pounceMode >= 0.5;

    const breath = Math.sin(tau * 2.0) * 0.5 + 0.5;
    const coilWave = Math.pow(Math.sin(tau - 0.6) * 0.5 + 0.5, 1.4) * intensity;
    const snarlWave = Math.pow(Math.max(0, Math.sin(tau - 1.1)), 2.2) * intensity;
    const wiggleFreq = Math.sin(tau * 4.0) * coilWave;
    const tremble = Math.sin(tau * 18.0) * 0.004 * coilWave;

    let lunge = 0;
    let lungeLift = 0;
    if (withPounce && u > 0.76 && u < 0.96) {
      const p = (u - 0.76) / 0.20;
      lunge = Math.sin(p * Math.PI);
      lungeLift = Math.sin(p * Math.PI) * 0.32;
    }

    // Columna, pecho y omóplatos
    pelvis.position.set(
      wiggleFreq * 0.048 + tremble,
      0.55 - coilWave * 0.085 + breath * 0.015 + lungeLift * 0.45,
      -0.44 - coilWave * 0.11 + lunge * 0.58
    );
    pelvis.rotation.set(
      0.18 + coilWave * 0.16 - lunge * 0.35,
      -wiggleFreq * 0.10,
      wiggleFreq * 0.07
    );

    waist.rotation.set(
      -0.22 - coilWave * 0.14 + lunge * 0.30,
      wiggleFreq * 0.06,
      -wiggleFreq * 0.04
    );

    chest.rotation.set(
      0.08 + coilWave * 0.04 - lunge * 0.14,
      wiggleFreq * 0.05,
      -wiggleFreq * 0.03
    );

    if (chestBreath) {
      const breathScale = 1.0 + breath * 0.048 + snarlWave * 0.03;
      chestBreath.scale.set(breathScale, 1.0 + breath * 0.035, 1.0);
    }

    const scapLift = 0.15 + coilWave * 0.075 - lunge * 0.05;
    if (rig.scapulaL) {
      rig.scapulaL.position.y = scapLift;
      rig.scapulaL.rotation.z = -0.15 - coilWave * 0.12;
    }
    if (rig.scapulaR) {
      rig.scapulaR.position.y = scapLift;
      rig.scapulaR.rotation.z = 0.15 + coilWave * 0.12;
    }

    // Cuello, cabeza, orejas y mandíbula
    neck.rotation.set(0.16 + coilWave * 0.08 - snarlWave * 0.10 - lunge * 0.15, -wiggleFreq * 0.08, 0);
    neck.position.z = 0.36 + coilWave * 0.03 + snarlWave * 0.025;

    head.rotation.set(-0.18 - coilWave * 0.06 - snarlWave * 0.12 + lunge * 0.06, wiggleFreq * 0.04, -wiggleFreq * 0.04);

    const earPin = 0.55 + coilWave * 0.35 + snarlWave * 0.45;
    if (rig.earL) rig.earL.rotation.set(-0.55 - earPin * 0.45, -0.25, -0.55 - earPin * 0.55);
    if (rig.earR) rig.earR.rotation.set(-0.55 - earPin * 0.45, 0.25, 0.55 + earPin * 0.55);

    jaw.rotation.x = 0.18 + breath * 0.06 + snarlWave * 0.58 + lunge * 0.45;

    // Cola en onda desfasada
    for (let i = 0; i < 4; i++) {
      const seg = rig[`tailSeg_${i}`];
      if (!seg) continue;
      const phase = tau * 2.0 - i * 0.72;
      const amp = (0.14 + coilWave * 0.22) * (1 + i * 0.28);
      seg.rotation.y = Math.sin(phase) * amp;
      seg.rotation.x = (i === 0 ? -0.35 : 0.12) + Math.cos(phase * 0.5) * 0.12 + coilWave * 0.08;
    }

    // Resolver IK en espacio LOCAL de `root` (funciona aunque muevas/rotes al tigre en un escenario)
    root.updateMatrixWorld(true);
    _invRoot.copy(root.matrixWorld).invert();

    _shoulderL.set(0.22, -0.02, 0.16).applyMatrix4(chest.matrixWorld).applyMatrix4(_invRoot);
    _shoulderR.set(-0.22, -0.02, 0.16).applyMatrix4(chest.matrixWorld).applyMatrix4(_invRoot);
    _hipL.set(0.20, -0.02, -0.04).applyMatrix4(pelvis.matrixWorld).applyMatrix4(_invRoot);
    _hipR.set(-0.20, -0.02, -0.04).applyMatrix4(pelvis.matrixWorld).applyMatrix4(_invRoot);

    const stepFR = !withPounce && u > 0.06 && u < 0.22 ? Math.sin(smoothstep(0.06, 0.22, u) * Math.PI) : 0;

    _pawFL.set(0.26, 0.04 + lungeLift * 0.9, 0.70 + lunge * 0.72);
    _pawFR.set(-0.27, 0.04 + stepFR * 0.065 + lungeLift * 0.75, 0.54 + stepFR * 0.05 + lunge * 0.62);
    _pawBL.set(0.23, 0.04 + lungeLift * 0.15, -0.74 + lunge * 0.22);
    _pawBR.set(-0.23, 0.04 + lungeLift * 0.15, -0.60 + lunge * 0.22);

    const solveFront = (suffix: 'L' | 'R', shoulder: THREE.Vector3, paw: THREE.Vector3, side: number) => {
      const elbow = solveTwoBoneIK(shoulder, paw, FRONT_UPPER, FRONT_LOWER, -1.0, side * 0.22);
      orientBone(rig[`frontUpper_${suffix}`], shoulder, elbow);
      orientBone(rig[`frontLower_${suffix}`], elbow, paw);
      rig[`frontShoulderCap_${suffix}`]?.position.copy(shoulder);
      rig[`frontElbowCap_${suffix}`]?.position.copy(elbow);
      const pawObj = rig[`frontPaw_${suffix}`];
      if (pawObj) {
        pawObj.position.set(paw.x, Math.max(0, paw.y - 0.04), paw.z);
        pawObj.rotation.x = lungeLift > 0.05 ? -0.35 * lunge : 0;
        pawObj.rotation.y = side * 0.08;
      }
    };
    solveFront('L', _shoulderL, _pawFL, 1);
    solveFront('R', _shoulderR, _pawFR, -1);

    const solveHind = (
      suffix: 'L' | 'R',
      hip: THREE.Vector3,
      paw: THREE.Vector3,
      hockPos: THREE.Vector3,
      side: number
    ) => {
      const hockLean = 0.58 + coilWave * 0.34 - lunge * 0.42;
      hockPos.set(paw.x, paw.y + HIND_META * Math.cos(hockLean), paw.z - HIND_META * Math.sin(hockLean));
      const knee = solveTwoBoneIK(hip, hockPos, HIND_THIGH, HIND_SHIN, 1.0, side * 0.18);
      orientBone(rig[`hindThigh_${suffix}`], hip, knee);
      orientBone(rig[`hindShin_${suffix}`], knee, hockPos);
      orientBone(rig[`hindMeta_${suffix}`], hockPos, paw);
      rig[`hindHipCap_${suffix}`]?.position.copy(hip);
      rig[`hindKneeCap_${suffix}`]?.position.copy(knee);
      rig[`hindHockCap_${suffix}`]?.position.copy(hockPos);
      const pawObj = rig[`hindPaw_${suffix}`];
      if (pawObj) {
        pawObj.position.set(paw.x, Math.max(0, paw.y - 0.04), paw.z);
        pawObj.rotation.x = lungeLift > 0.05 ? 0.35 * lunge : 0;
        pawObj.rotation.y = side * 0.06;
      }
    };
    solveHind('L', _hipL, _pawBL, _hockL, 1);
    solveHind('R', _hipR, _pawBR, _hockR, -1);
  },
};

export default smilodonAcechoClasico;