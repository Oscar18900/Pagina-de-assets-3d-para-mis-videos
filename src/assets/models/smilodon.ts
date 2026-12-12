import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

export const SMILODON_METRICS = {
  frontUpperLen: 0.42,
  frontLowerLen: 0.38,
  frontPawHeight: 0.06,
  rearFemurLen: 0.38,
  rearTibiaLen: 0.34,
  rearMetatarsusLen: 0.22,
  rearPawHeight: 0.06,
  defaultBodyHeight: 0.88,
  frontFootTargets: {
    L: new THREE.Vector3(0.22, 0.06, 0.55),
    R: new THREE.Vector3(-0.22, 0.06, 0.55),
  },
  rearFootTargets: {
    L: new THREE.Vector3(0.21, 0.06, -0.58),
    R: new THREE.Vector3(-0.21, 0.06, -0.58),
  },
};

function getSubdivision(detailLevel: DetailLevel): { radial: number; fangSegs: number; spots: boolean } {
  switch (detailLevel) {
    case 'ultra-low':
      return { radial: 5, fangSegs: 4, spots: false };
    case 'low':
      return { radial: 7, fangSegs: 6, spots: true };
    case 'medium':
      return { radial: 11, fangSegs: 10, spots: true };
  }
}

function createSaberFang(
  material: THREE.Material,
  fangSegs: number,
  detailLevel: DetailLevel
): THREE.Group {
  const fangGroup = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.09, 0.025),
    new THREE.Vector3(0, -0.19, 0.015),
    new THREE.Vector3(0, -0.27, -0.02),
  ]);
  const tubularSegs = detailLevel === 'ultra-low' ? 4 : detailLevel === 'low' ? 6 : 10;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 0.022, fangSegs, false);
  // Taper tip vertices
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(-y / 0.27, 0, 1);
    const taper = THREE.MathUtils.lerp(1.0, 0.12, Math.pow(t, 1.3));
    pos.setX(i, pos.getX(i) * taper * 0.65);
    const zCenter = t < 0.5 ? 0.02 : 0.0;
    pos.setZ(i, zCenter + (pos.getZ(i) - zCenter) * taper);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  fangGroup.add(mesh);
  return fangGroup;
}

export function buildSmilodon({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const { radial, fangSegs, spots } = getSubdivision(detailLevel);

  const root = new THREE.Group();
  root.name = 'smilodon';

  // Materials (all flatShading: true for low-poly aesthetic)
  const furMat = new THREE.MeshStandardMaterial({
    color: 0xd48b45,
    roughness: 0.85,
    flatShading: true,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xeed5b1,
    roughness: 0.88,
    flatShading: true,
  });
  const darkStripeMat = new THREE.MeshStandardMaterial({
    color: 0x5c361a,
    roughness: 0.9,
    flatShading: true,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: 0xf7f1df,
    roughness: 0.35,
    metalness: 0.05,
    flatShading: true,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0x2a1c19,
    roughness: 0.6,
    flatShading: true,
  });

  // Main body pivot (center of mass above legs, moves/tilts during stalk)
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(0, SMILODON_METRICS.defaultBodyHeight, 0);
  root.add(bodyPivot);

  // Chest / Torso (+Z forward)
  const chestGeo = new THREE.CylinderGeometry(0.28, 0.25, 0.62, radial);
  chestGeo.rotateX(Math.PI / 2);
  const chestMesh = new THREE.Mesh(chestGeo, furMat);
  chestMesh.name = 'chest';
  chestMesh.position.set(0, 0.02, 0.25);
  chestMesh.scale.set(0.95, 1.15, 1.0);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  bodyPivot.add(chestMesh);

  // Pronounced shoulder blades (omóplatos marcados)
  for (const side of [1, -1] as const) {
    const scapulaGeo = new THREE.DodecahedronGeometry(0.18, detailLevel === 'medium' ? 1 : 0);
    const scapula = new THREE.Mesh(scapulaGeo, furMat);
    scapula.name = side > 0 ? 'shoulderBlade_L' : 'shoulderBlade_R';
    scapula.position.set(side * 0.16, 0.14, 0.36);
    scapula.scale.set(0.65, 1.15, 1.1);
    scapula.castShadow = true;
    bodyPivot.add(scapula);
  }

  // Belly under-plate
  const bellyGeo = new THREE.CylinderGeometry(0.21, 0.18, 0.85, Math.max(5, radial - 1));
  bellyGeo.rotateX(Math.PI / 2);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.name = 'belly';
  belly.position.set(0, -0.14, -0.02);
  belly.scale.set(0.85, 0.6, 1.0);
  bodyPivot.add(belly);

  // Pelvis / Hindquarters (slightly sloped down like a Smilodon)
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'pelvisPivot';
  pelvisPivot.position.set(0, -0.02, -0.35);
  bodyPivot.add(pelvisPivot);

  const pelvisGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.56, radial);
  pelvisGeo.rotateX(Math.PI / 2);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, furMat);
  pelvisMesh.name = 'pelvis';
  pelvisMesh.position.set(0, 0, -0.05);
  pelvisMesh.scale.set(0.9, 1.02, 1.0);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  pelvisPivot.add(pelvisMesh);

  // Subtle dorsal ridge / low-poly fur spots
  if (spots) {
    const stripePositions: Array<[number, number, number]> = [
      [0.2, 0.1, 0.05],
      [-0.2, 0.1, 0.08],
      [0.19, 0.08, -0.22],
      [-0.19, 0.08, -0.2],
      [0, 0.27, 0.18],
    ];
    stripePositions.forEach(([sx, sy, sz], idx) => {
      const spotGeo = new THREE.BoxGeometry(0.07, 0.09, 0.11);
      const spot = new THREE.Mesh(spotGeo, darkStripeMat);
      spot.name = `spot_${idx}`;
      spot.position.set(sx, sy, sz);
      bodyPivot.add(spot);
    });
  }

  // Neck & Head
  const neckPivot = new THREE.Group();
  neckPivot.name = 'neckPivot';
  neckPivot.position.set(0, 0.08, 0.52);
  bodyPivot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.34, radial);
  neckGeo.rotateX(Math.PI / 2.6);
  const neckMesh = new THREE.Mesh(neckGeo, furMat);
  neckMesh.name = 'neck';
  neckMesh.position.set(0, 0.06, 0.11);
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.12, 0.24);
  neckPivot.add(headPivot);

  const craniumGeo = new THREE.DodecahedronGeometry(0.22, detailLevel === 'medium' ? 1 : 0);
  const cranium = new THREE.Mesh(craniumGeo, furMat);
  cranium.name = 'cranium';
  cranium.position.set(0, 0.04, 0.06);
  cranium.scale.set(0.95, 0.9, 1.12);
  cranium.castShadow = true;
  headPivot.add(cranium);

  // Upper muzzle (+Z)
  const muzzleGeo = new THREE.BoxGeometry(0.18, 0.14, 0.22);
  const muzzle = new THREE.Mesh(muzzleGeo, furMat);
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0.0, 0.24);
  muzzle.castShadow = true;
  headPivot.add(muzzle);

  const noseGeo = new THREE.BoxGeometry(0.08, 0.05, 0.05);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.name = 'nose';
  nose.position.set(0, 0.045, 0.35);
  headPivot.add(nose);

  // Cheek ruffs (medium/low detail)
  if (detailLevel !== 'ultra-low') {
    for (const side of [1, -1] as const) {
      const ruffGeo = new THREE.ConeGeometry(0.09, 0.16, 4);
      ruffGeo.rotateZ(side * -0.9);
      const ruff = new THREE.Mesh(ruffGeo, bellyMat);
      ruff.name = side > 0 ? 'cheekRuff_L' : 'cheekRuff_R';
      ruff.position.set(side * 0.21, -0.02, 0.04);
      headPivot.add(ruff);
    }
  }

  // Curved Saber Fangs attached to upper muzzle
  const fangL = createSaberFang(ivoryMat, fangSegs, detailLevel);
  fangL.name = 'saberFang_L';
  fangL.position.set(0.065, -0.05, 0.29);
  headPivot.add(fangL);

  const fangR = createSaberFang(ivoryMat, fangSegs, detailLevel);
  fangR.name = 'saberFang_R';
  fangR.position.set(-0.065, -0.05, 0.29);
  headPivot.add(fangR);

  // Articulated Lower Jaw
  const jawPivot = new THREE.Group();
  jawPivot.name = 'jawPivot';
  jawPivot.position.set(0, -0.06, 0.12);
  headPivot.add(jawPivot);

  const jawGeo = new THREE.BoxGeometry(0.14, 0.065, 0.2);
  const jawMesh = new THREE.Mesh(jawGeo, bellyMat);
  jawMesh.name = 'lowerJaw';
  jawMesh.position.set(0, -0.02, 0.09);
  jawMesh.castShadow = true;
  jawPivot.add(jawMesh);

  // Articulated Ears (flatten backward when snarling/stalking)
  const earL = new THREE.Group();
  earL.name = 'ear_L';
  earL.position.set(0.14, 0.21, 0.0);
  const earGeo = new THREE.ConeGeometry(0.065, 0.12, 4);
  const earMeshL = new THREE.Mesh(earGeo, furMat);
  earMeshL.position.set(0, 0.04, 0);
  earMeshL.rotation.z = -0.25;
  earL.add(earMeshL);
  headPivot.add(earL);

  const earR = new THREE.Group();
  earR.name = 'ear_R';
  earR.position.set(-0.14, 0.21, 0.0);
  const earMeshR = new THREE.Mesh(earGeo, furMat);
  earMeshR.position.set(0, 0.04, 0);
  earMeshR.rotation.z = 0.25;
  earR.add(earMeshR);
  headPivot.add(earR);

  // 4-Segment Tail (characteristic short/muscular Smilodon tail with 4 articulated pieces)
  const tailSegments: THREE.Group[] = [];
  let tailParent: THREE.Object3D = pelvisPivot;
  const tailLengths = [0.16, 0.15, 0.14, 0.13];
  for (let i = 0; i < 4; i++) {
    const segPivot = new THREE.Group();
    segPivot.name = `tailSeg_${i}`;
    if (i === 0) {
      segPivot.position.set(0, 0.1, -0.3);
      segPivot.rotation.x = 0.55;
    } else {
      segPivot.position.set(0, 0, -tailLengths[i - 1]);
    }
    const radiusTop = THREE.MathUtils.lerp(0.065, 0.025, i / 3);
    const radiusBot = THREE.MathUtils.lerp(0.055, 0.015, i / 3);
    const segGeo = new THREE.CylinderGeometry(radiusBot, radiusTop, tailLengths[i], Math.max(4, radial - 2));
    segGeo.rotateX(Math.PI / 2);
    const mat = i === 3 ? darkStripeMat : furMat;
    const segMesh = new THREE.Mesh(segGeo, mat);
    segMesh.position.set(0, 0, -tailLengths[i] / 2);
    segMesh.castShadow = true;
    segPivot.add(segMesh);
    tailParent.add(segPivot);
    tailParent = segPivot;
    tailSegments.push(segPivot);
  }

  // Front Legs (2-bone IK: Shoulder -> Elbow -> Paw)
  const createFrontLeg = (side: 'L' | 'R') => {
    const sign = side === 'L' ? 1 : -1;
    const shoulder = new THREE.Group();
    shoulder.name = `frontShoulder_${side}`;
    shoulder.position.set(sign * 0.21, -0.04, 0.42);
    bodyPivot.add(shoulder);

    const upperGeo = new THREE.CylinderGeometry(0.095, 0.075, SMILODON_METRICS.frontUpperLen, radial);
    const upperMesh = new THREE.Mesh(upperGeo, furMat);
    upperMesh.position.y = -SMILODON_METRICS.frontUpperLen / 2;
    upperMesh.castShadow = true;
    shoulder.add(upperMesh);

    const elbow = new THREE.Group();
    elbow.name = `frontElbow_${side}`;
    elbow.position.set(0, -SMILODON_METRICS.frontUpperLen, 0);
    shoulder.add(elbow);

    const lowerGeo = new THREE.CylinderGeometry(0.072, 0.052, SMILODON_METRICS.frontLowerLen, radial);
    const lowerMesh = new THREE.Mesh(lowerGeo, furMat);
    lowerMesh.position.y = -SMILODON_METRICS.frontLowerLen / 2;
    lowerMesh.castShadow = true;
    elbow.add(lowerMesh);

    const paw = new THREE.Group();
    paw.name = `frontPaw_${side}`;
    paw.position.set(0, -SMILODON_METRICS.frontLowerLen, 0);
    elbow.add(paw);

    const pawGeo = new THREE.BoxGeometry(0.13, SMILODON_METRICS.frontPawHeight, 0.17);
    const pawMesh = new THREE.Mesh(pawGeo, bellyMat);
    pawMesh.position.set(0, -SMILODON_METRICS.frontPawHeight / 2, 0.03);
    pawMesh.castShadow = true;
    pawMesh.receiveShadow = true;
    paw.add(pawMesh);

    return { shoulder, elbow, paw };
  };

  const frontL = createFrontLeg('L');
  const frontR = createFrontLeg('R');

  // Rear Legs (3-segment IK: Hip -> Knee -> Hock -> Paw)
  const createRearLeg = (side: 'L' | 'R') => {
    const sign = side === 'L' ? 1 : -1;
    const hip = new THREE.Group();
    hip.name = `rearHip_${side}`;
    hip.position.set(sign * 0.2, -0.02, -0.42);
    bodyPivot.add(hip);

    const femurGeo = new THREE.CylinderGeometry(0.105, 0.08, SMILODON_METRICS.rearFemurLen, radial);
    const femurMesh = new THREE.Mesh(femurGeo, furMat);
    femurMesh.position.y = -SMILODON_METRICS.rearFemurLen / 2;
    femurMesh.castShadow = true;
    hip.add(femurMesh);

    const knee = new THREE.Group();
    knee.name = `rearKnee_${side}`;
    knee.position.set(0, -SMILODON_METRICS.rearFemurLen, 0);
    hip.add(knee);

    const tibiaGeo = new THREE.CylinderGeometry(0.075, 0.052, SMILODON_METRICS.rearTibiaLen, radial);
    const tibiaMesh = new THREE.Mesh(tibiaGeo, furMat);
    tibiaMesh.position.y = -SMILODON_METRICS.rearTibiaLen / 2;
    tibiaMesh.castShadow = true;
    knee.add(tibiaMesh);

    const hock = new THREE.Group();
    hock.name = `rearHock_${side}`;
    hock.position.set(0, -SMILODON_METRICS.rearTibiaLen, 0);
    knee.add(hock);

    const metaGeo = new THREE.CylinderGeometry(0.05, 0.045, SMILODON_METRICS.rearMetatarsusLen, radial);
    const metaMesh = new THREE.Mesh(metaGeo, furMat);
    metaMesh.position.y = -SMILODON_METRICS.rearMetatarsusLen / 2;
    metaMesh.castShadow = true;
    hock.add(metaMesh);

    const paw = new THREE.Group();
    paw.name = `rearPaw_${side}`;
    paw.position.set(0, -SMILODON_METRICS.rearMetatarsusLen, 0);
    hock.add(paw);

    const pawGeo = new THREE.BoxGeometry(0.12, SMILODON_METRICS.rearPawHeight, 0.16);
    const pawMesh = new THREE.Mesh(pawGeo, bellyMat);
    pawMesh.position.set(0, -SMILODON_METRICS.rearPawHeight / 2, 0.03);
    pawMesh.castShadow = true;
    pawMesh.receiveShadow = true;
    paw.add(pawMesh);

    return { hip, knee, hock, paw };
  };

  const rearL = createRearLeg('L');
  const rearR = createRearLeg('R');

  const rig: Record<string, THREE.Object3D> = {
    root,
    bodyPivot,
    pelvisPivot,
    neckPivot,
    headPivot,
    jawPivot,
    ear_L: earL,
    ear_R: earR,
    tailSeg_0: tailSegments[0],
    tailSeg_1: tailSegments[1],
    tailSeg_2: tailSegments[2],
    tailSeg_3: tailSegments[3],
    frontShoulder_L: frontL.shoulder,
    frontElbow_L: frontL.elbow,
    frontPaw_L: frontL.paw,
    frontShoulder_R: frontR.shoulder,
    frontElbow_R: frontR.elbow,
    frontPaw_R: frontR.paw,
    rearHip_L: rearL.hip,
    rearKnee_L: rearL.knee,
    rearHock_L: rearL.hock,
    rearPaw_L: rearL.paw,
    rearHip_R: rearR.hip,
    rearKnee_R: rearR.knee,
    rearHock_R: rearR.hock,
    rearPaw_R: rearR.paw,
  };

  return {
    group: root,
    rig,
    metadata: {
      id: 'smilodon',
      name: 'Smilodon (Dientes de Sable)',
      description:
        'Tigre dientes de sable low-poly con colmillos de marfil curvos, mandíbula articulada, cola de 4 segmentos e IK analítica en patas.',
      tags: ['criatura', 'prehistoria', 'depredador', 'ik'],
      recommendedDurationSec: 3.2,
      hasFx: false,
      defaultCamera: {
        position: [2.4, 1.35, 2.7],
        target: [0, 0.62, 0.15],
        fov: 40,
      },
    },
  };
}

const smilodonAsset: ModelAssetDefinition = {
  id: 'smilodon',
  name: 'Smilodon (Dientes de Sable)',
  description:
    'Tigre dientes de sable low-poly facetado con IK de 2 huesos (delanteras) y 3 segmentos (traseras).',
  tags: ['criatura', 'prehistoria', 'ik'],
  defaultAnimationId: 'smilodon-stalk',
  build: buildSmilodon,
};

export default smilodonAsset;
