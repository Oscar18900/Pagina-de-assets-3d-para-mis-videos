import * as THREE from 'three';
import { SMILODON_METRICS } from '../models/smilodon';
import type { AnimationAssetDefinition } from '../types';
import { solveThreeSegmentHindIK, solveTwoBoneIKSagittal } from '../utils/ik';

const smilodonStalkAnimation: AnimationAssetDefinition = {
  id: 'smilodon-stalk',
  name: 'Acecho Felino (Smilodon Stalk)',
  description:
    'Pose de acecho lista para atacar: respiración tensa, compresión trasera, balanceo con patas plantadas vía IK, gruñido, orejas atrás, latigazo de cola e impulso opcional.',
  targetModelId: 'smilodon',
  defaultDurationSec: 3.2,
  controls: [
    {
      key: 'lunge',
      label: 'Impulso / Amague de Ataque',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'snarlIntensity',
      label: 'Intensidad de Gruñido',
      type: 'number',
      defaultValue: 1,
      min: 0,
      max: 1.5,
      step: 0.1,
    },
  ],
  update(rig, normalizedTime, options = {}) {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;
    const lungeEnabled = Boolean(options.lunge);
    const snarlIntensity =
      typeof options.snarlIntensity === 'number' ? options.snarlIntensity : 1.0;

    const bodyPivot = rig.bodyPivot;
    const pelvisPivot = rig.pelvisPivot;
    const neckPivot = rig.neckPivot;
    const headPivot = rig.headPivot;
    const jawPivot = rig.jawPivot;
    const earL = rig.ear_L;
    const earR = rig.ear_R;

    if (!bodyPivot || !neckPivot || !headPivot) return;

    // 1. Tense breathing & stalk crouch compression
    const breath = Math.sin(phase * 2) * 0.018;
    const felineSwayX = Math.sin(phase) * 0.045;
    const stalkSurgeZ = Math.sin(phase) * 0.03;

    // Optional lunge / feint pulse around t = 0.65..0.90
    let lungeZ = 0;
    let lungeY = 0;
    let lungePitch = 0;
    let frontPawLift = 0;

    if (lungeEnabled) {
      // Smooth bell curve peaking at t = 0.72
      const distFromPeak = Math.abs(t - 0.72);
      const pulse = Math.max(0, 1 - distFromPeak / 0.22);
      const smoothPulse = pulse * pulse * (3 - 2 * pulse);
      lungeZ = smoothPulse * 0.34;
      lungeY = smoothPulse * 0.14;
      lungePitch = -smoothPulse * 0.22;
      frontPawLift = smoothPulse * 0.11;
    }

    // Crouch body lower than neutral (0.88 -> ~0.70) ready to spring
    const crouchY = 0.69 + breath + lungeY;
    bodyPivot.position.set(felineSwayX, crouchY, stalkSurgeZ + lungeZ);
    bodyPivot.rotation.set(0.08 + lungePitch, Math.sin(phase) * 0.04, -felineSwayX * 0.45);
    bodyPivot.updateMatrix();

    if (pelvisPivot) {
      pelvisPivot.position.y = -0.05 - Math.abs(Math.sin(phase)) * 0.025;
      pelvisPivot.rotation.x = -0.14;
      pelvisPivot.updateMatrix();
    }

    // 2. Neck, Head, Snarling Jaw & Flattened Ears
    const snarlWave = Math.pow(Math.max(0, Math.sin(phase + 0.4)), 1.6) * snarlIntensity;
    neckPivot.rotation.set(0.18 - lungePitch * 0.4, -Math.sin(phase) * 0.06, 0);
    headPivot.rotation.set(-0.22 + snarlWave * 0.08, Math.sin(phase) * 0.05, 0);

    if (jawPivot) {
      // Opens jaw to expose saber fangs during snarl
      jawPivot.rotation.x = 0.16 + snarlWave * 0.34;
    }

    if (earL && earR) {
      const earFlatten = 0.65 + snarlWave * 0.35;
      earL.rotation.set(-earFlatten, 0, -0.38);
      earR.rotation.set(-earFlatten, 0, 0.38);
    }

    // 3. 4-Segment Tail Whip
    for (let i = 0; i < 4; i++) {
      const seg = rig[`tailSeg_${i}`];
      if (!seg) continue;
      const delay = i * 0.65;
      const whipY = Math.sin(phase * 2 - delay) * (0.22 + i * 0.09);
      const liftX = i === 0 ? 0.45 + Math.cos(phase * 2) * 0.12 : -0.18 + Math.sin(phase * 2 - delay) * 0.12;
      seg.rotation.set(liftX, whipY, 0);
    }

    // 4. Analytical IK keeps paws planted firmly on Y = 0 (no foot sliding!)
    // Convert world-space foot targets into bodyPivot local space
    const invBody = new THREE.Matrix4().copy(bodyPivot.matrix).invert();

    const frontTargetL = SMILODON_METRICS.frontFootTargets.L.clone();
    frontTargetL.z += 0.04;
    frontTargetL.y += frontPawLift;
    frontTargetL.applyMatrix4(invBody);

    const frontTargetR = SMILODON_METRICS.frontFootTargets.R.clone();
    frontTargetR.z -= 0.03;
    frontTargetR.y += frontPawLift * 0.7;
    frontTargetR.applyMatrix4(invBody);

    const rearTargetL = SMILODON_METRICS.rearFootTargets.L.clone();
    rearTargetL.z -= 0.04;
    rearTargetL.applyMatrix4(invBody);

    const rearTargetR = SMILODON_METRICS.rearFootTargets.R.clone();
    rearTargetR.z += 0.03;
    rearTargetR.applyMatrix4(invBody);

    if (rig.frontShoulder_L && rig.frontElbow_L) {
      solveTwoBoneIKSagittal(
        rig.frontShoulder_L,
        rig.frontElbow_L,
        rig.frontPaw_L,
        frontTargetL,
        SMILODON_METRICS.frontUpperLen,
        SMILODON_METRICS.frontLowerLen,
        1
      );
    }
    if (rig.frontShoulder_R && rig.frontElbow_R) {
      solveTwoBoneIKSagittal(
        rig.frontShoulder_R,
        rig.frontElbow_R,
        rig.frontPaw_R,
        frontTargetR,
        SMILODON_METRICS.frontUpperLen,
        SMILODON_METRICS.frontLowerLen,
        1
      );
    }

    const crouchFactor = 0.65 + Math.abs(Math.sin(phase)) * 0.25;
    if (rig.rearHip_L && rig.rearKnee_L && rig.rearHock_L) {
      solveThreeSegmentHindIK(
        rig.rearHip_L,
        rig.rearKnee_L,
        rig.rearHock_L,
        rig.rearPaw_L,
        rearTargetL,
        SMILODON_METRICS.rearFemurLen,
        SMILODON_METRICS.rearTibiaLen,
        SMILODON_METRICS.rearMetatarsusLen,
        crouchFactor
      );
    }
    if (rig.rearHip_R && rig.rearKnee_R && rig.rearHock_R) {
      solveThreeSegmentHindIK(
        rig.rearHip_R,
        rig.rearKnee_R,
        rig.rearHock_R,
        rig.rearPaw_R,
        rearTargetR,
        SMILODON_METRICS.rearFemurLen,
        SMILODON_METRICS.rearTibiaLen,
        SMILODON_METRICS.rearMetatarsusLen,
        crouchFactor
      );
    }
  },
};

export default smilodonStalkAnimation;
