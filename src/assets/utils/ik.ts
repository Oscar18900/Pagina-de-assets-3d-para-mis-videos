import * as THREE from 'three';

/**
 * Analytical 2-bone IK solver in the sagittal plane (Y-Z) for limbs attached to a body.
 * Solves shoulder/elbow pitch angles so the end effector reaches targetPos in the root's local space.
 *
 * @param upperJoint Upper limb pivot (e.g., shoulder)
 * @param lowerJoint Lower limb pivot (e.g., elbow)
 * @param pawJoint Optional paw/foot pivot to keep parallel to ground
 * @param rootSpaceTarget Desired target position of the paw tip in the rig's local space
 * @param upperLen Length from upperJoint to lowerJoint
 * @param lowerLen Length from lowerJoint to paw tip
 * @param bendDirection +1 or -1 for knee/elbow bend orientation (+1 = bends backward like feline elbow, -1 = bends forward)
 */
export function solveTwoBoneIKSagittal(
  upperJoint: THREE.Object3D,
  lowerJoint: THREE.Object3D,
  pawJoint: THREE.Object3D | undefined,
  rootSpaceTarget: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  bendDirection: 1 | -1 = 1
): void {
  // Vector from upperJoint to target in the parent's local frame (assuming upperJoint's parent shares orientation with rig root)
  const parent = upperJoint.parent;
  const localOrigin = upperJoint.position;
  let targetLocal = rootSpaceTarget.clone();

  if (parent && parent.parent) {
    // Convert from rig root local space into upperJoint.parent local space
    const inv = new THREE.Matrix4().copy(parent.matrix).invert();
    targetLocal.applyMatrix4(inv);
  }

  const dx = targetLocal.x - localOrigin.x;
  const dy = targetLocal.y - localOrigin.y;
  const dz = targetLocal.z - localOrigin.z;

  // Lateral splay (roll around Z)
  const rollZ = Math.atan2(dx, Math.max(0.05, -dy));

  // Distance in sagittal plane (Y-Z)
  const distSq = dy * dy + dz * dz;
  const maxReach = Math.max(0.05, upperLen + lowerLen - 0.005);
  const minReach = Math.abs(upperLen - lowerLen) + 0.005;
  const dist = THREE.MathUtils.clamp(Math.sqrt(distSq), minReach, maxReach);

  // Law of cosines
  const cosUpperOffset = THREE.MathUtils.clamp(
    (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist),
    -1,
    1
  );
  const upperOffset = Math.acos(cosUpperOffset);

  const cosKnee = THREE.MathUtils.clamp(
    (upperLen * upperLen + lowerLen * lowerLen - dist * dist) / (2 * upperLen * lowerLen),
    -1,
    1
  );
  const interiorKnee = Math.acos(cosKnee);

  // Base angle from straight down (-Y) toward +Z: atan2(dz, -dy)
  const basePitch = Math.atan2(dz, -dy);

  // In Three.js right-handed space, rotating around +X by positive angle swings -Y toward +Z
  const upperPitchX = -(basePitch + bendDirection * upperOffset);
  const lowerPitchX = bendDirection * (Math.PI - interiorKnee);

  upperJoint.rotation.set(upperPitchX, 0, rollZ * 0.5);
  lowerJoint.rotation.set(lowerPitchX, 0, 0);

  if (pawJoint) {
    // Keep paw sole flat on Y = 0
    pawJoint.rotation.set(-(upperPitchX + lowerPitchX), 0, -rollZ * 0.5);
  }
}

/**
 * Analytical 3-segment IK solver in the sagittal plane (Y-Z) for feline hind legs
 * (Hip -> Femur -> Knee -> Tibia -> Hock/Ankle -> Metatarsus -> Paw).
 * Uses a natural crouch-dependent hock angle and solves the upper 2 bones analytically
 * to plant the paw cleanly at `rootSpaceTarget`.
 */
export function solveThreeSegmentHindIK(
  hipJoint: THREE.Object3D,
  kneeJoint: THREE.Object3D,
  hockJoint: THREE.Object3D,
  pawJoint: THREE.Object3D | undefined,
  rootSpaceTarget: THREE.Vector3,
  femurLen: number,
  tibiaLen: number,
  metatarsusLen: number,
  crouchFactor: number = 0.35
): void {
  const parent = hipJoint.parent;
  const localOrigin = hipJoint.position;
  let targetLocal = rootSpaceTarget.clone();

  if (parent && parent.parent) {
    const inv = new THREE.Matrix4().copy(parent.matrix).invert();
    targetLocal.applyMatrix4(inv);
  }

  // Position the hock/ankle slightly behind and above the planted paw target
  const metatarsusLeanBack = THREE.MathUtils.lerp(0.22, 0.58, THREE.MathUtils.clamp(crouchFactor, 0, 1));
  const ankleLocal = new THREE.Vector3(
    targetLocal.x,
    targetLocal.y + Math.cos(metatarsusLeanBack) * metatarsusLen,
    targetLocal.z - Math.sin(metatarsusLeanBack) * metatarsusLen
  );

  const dx = ankleLocal.x - localOrigin.x;
  const dy = ankleLocal.y - localOrigin.y;
  const dz = ankleLocal.z - localOrigin.z;
  const rollZ = Math.atan2(dx, Math.max(0.05, -dy));

  const distSq = dy * dy + dz * dz;
  const maxReach = Math.max(0.05, femurLen + tibiaLen - 0.005);
  const minReach = Math.abs(femurLen - tibiaLen) + 0.005;
  const dist = THREE.MathUtils.clamp(Math.sqrt(distSq), minReach, maxReach);

  const cosHipOffset = THREE.MathUtils.clamp(
    (femurLen * femurLen + dist * dist - tibiaLen * tibiaLen) / (2 * femurLen * dist),
    -1,
    1
  );
  const hipOffset = Math.acos(cosHipOffset);

  const cosKnee = THREE.MathUtils.clamp(
    (femurLen * femurLen + tibiaLen * tibiaLen - dist * dist) / (2 * femurLen * tibiaLen),
    -1,
    1
  );
  const interiorKnee = Math.acos(cosKnee);

  const basePitch = Math.atan2(dz, -dy);

  // Feline knee points forward (+Z), so femur swings forward (bendDirection = -1)
  const hipPitchX = -(basePitch - hipOffset);
  const kneePitchX = -(Math.PI - interiorKnee);

  // Metatarsus absolute pitch from straight down (-Y) leaning forward to the paw
  const targetMetatarsusPitchX = -metatarsusLeanBack;
  const hockPitchX = targetMetatarsusPitchX - (hipPitchX + kneePitchX);

  hipJoint.rotation.set(hipPitchX, 0, rollZ * 0.45);
  kneeJoint.rotation.set(kneePitchX, 0, 0);
  hockJoint.rotation.set(hockPitchX, 0, 0);

  if (pawJoint) {
    pawJoint.rotation.set(-targetMetatarsusPitchX, 0, -rollZ * 0.45);
  }
}
