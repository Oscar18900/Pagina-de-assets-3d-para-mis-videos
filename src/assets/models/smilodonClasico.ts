import * as THREE from 'three';
import type { ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

const FRONT_UPPER = 0.42;
const FRONT_LOWER = 0.40;
const HIND_THIGH = 0.44;
const HIND_SHIN = 0.40;
const HIND_META = 0.25;

function makeMat(
  hex: number,
  rough = 0.8,
  metal = 0.04,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness: rough,
    metalness: metal,
    flatShading: true,
    emissive,
    emissiveIntensity,
  });
}

function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  cast = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeTaperedSegment(
  rTop: number,
  rBot: number,
  len: number,
  segs: number,
  scaleX = 1,
  scaleZ = 1
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  geo.scale(scaleX, 1, scaleZ);
  geo.translate(0, -len * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeSaberFang(length: number, radius: number, radialSegs: number, heightSegs: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius * 0.12, length, radialSegs, heightSegs);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 0.62;
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (length * 0.5 - y) / length;
    pos.setXYZ(i, x, y - length * 0.5, z - t * t * (length * 0.26));
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildSmilodonClasico({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'smilodon-clasico';

  // Ajuste real de polígonos según detailLevel
  const limbSegs = detailLevel === 'ultra-low' ? 4 : detailLevel === 'low' ? 6 : 8;
  const subSegs = detailLevel === 'ultra-low' ? 4 : detailLevel === 'low' ? 5 : 7;
  const bodyDetail = detailLevel === 'medium' ? 1 : 0;
  const fangRadial = detailLevel === 'ultra-low' ? 4 : detailLevel === 'low' ? 5 : 6;
  const fangHeight = detailLevel === 'ultra-low' ? 3 : detailLevel === 'low' ? 4 : 6;
  const clawCount = detailLevel === 'ultra-low' ? 2 : 3;

  // Materiales low-poly
  const matFur = makeMat(0xc86e24, 0.80);
  const matFurDark = makeMat(0x9a4c15, 0.82);
  const matBelly = makeMat(0xe6c79c, 0.85);
  const matStripe = makeMat(0x2b180d, 0.88);
  const matNose = makeMat(0x2b1815, 0.55);
  const matFang = makeMat(0xf8f3e6, 0.25, 0.08);
  const matClaw = makeMat(0xe7decb, 0.35, 0.05);
  const matMouth = makeMat(0x6e1a22, 0.65);
  const matEye = makeMat(0xffae19, 0.2, 0.1, 0xff8c00, 0.65);
  const matPupil = makeMat(0x120a06, 0.1);

  // --- PELVIS Y COLUMNA ---
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'pelvisPivot';
  pelvisPivot.position.set(0, 0.55, -0.44);
  pelvisPivot.rotation.set(0.18, 0, 0);
  group.add(pelvisPivot);

  const pelvisGeo = new THREE.DodecahedronGeometry(0.24, bodyDetail);
  pelvisGeo.scale(0.95, 0.85, 1.25);
  pelvisGeo.computeVertexNormals();
  addMesh(pelvisPivot, pelvisGeo, matFur);

  const hipStripe = addMesh(pelvisPivot, new THREE.BoxGeometry(0.42, 0.05, 0.09), matStripe);
  hipStripe.position.set(0, 0.16, 0.03);

  const waistPivot = new THREE.Group();
  waistPivot.name = 'waistPivot';
  waistPivot.position.set(0, 0.02, 0.22);
  waistPivot.rotation.set(-0.22, 0, 0);
  pelvisPivot.add(waistPivot);

  const waistGeo = new THREE.CylinderGeometry(0.21, 0.18, 0.42, limbSegs, 1);
  waistGeo.rotateX(Math.PI / 2);
  waistGeo.scale(0.92, 0.88, 1);
  waistGeo.computeVertexNormals();
  const waistMesh = addMesh(waistPivot, waistGeo, matFur);
  waistMesh.position.set(0, 0, 0.18);

  const bellyGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.40, subSegs, 1);
  bellyGeo.rotateX(Math.PI / 2);
  bellyGeo.scale(0.9, 0.55, 1);
  const bellyMesh = addMesh(waistPivot, bellyGeo, matBelly);
  bellyMesh.position.set(0, -0.11, 0.18);

  const stripeCount = detailLevel === 'ultra-low' ? 1 : 2;
  for (let i = 0; i < stripeCount; i++) {
    const st = addMesh(waistPivot, new THREE.BoxGeometry(0.36, 0.045, 0.065), matStripe);
    st.position.set(0, 0.155, 0.09 + i * 0.17);
  }

  // --- PECHO Y OMÓPLATOS ---
  const chestPivot = new THREE.Group();
  chestPivot.name = 'chestPivot';
  chestPivot.position.set(0, 0.02, 0.36);
  chestPivot.rotation.set(0.08, 0, 0);
  waistPivot.add(chestPivot);

  const chestBreathPivot = new THREE.Group();
  chestBreathPivot.name = 'chestBreathPivot';
  chestPivot.add(chestBreathPivot);

  const chestGeo = new THREE.DodecahedronGeometry(0.30, bodyDetail);
  chestGeo.scale(0.98, 0.96, 1.18);
  chestGeo.computeVertexNormals();
  const chestMesh = addMesh(chestBreathPivot, chestGeo, matFur);
  chestMesh.position.set(0, 0.02, 0.14);

  const chestFrontGeo = new THREE.DodecahedronGeometry(0.19, 0);
  chestFrontGeo.scale(0.85, 0.95, 0.75);
  const chestFront = addMesh(chestBreathPivot, chestFrontGeo, matBelly);
  chestFront.position.set(0, -0.10, 0.34);

  const shStripe = addMesh(chestBreathPivot, new THREE.BoxGeometry(0.48, 0.055, 0.08), matStripe);
  shStripe.position.set(0, 0.24, 0.14);

  const scapGeo = new THREE.DodecahedronGeometry(0.135, 0);
  scapGeo.scale(0.62, 1.02, 1.28);
  scapGeo.rotateX(-0.22);
  scapGeo.computeVertexNormals();

  const scapulaL = new THREE.Group();
  scapulaL.name = 'scapulaL';
  scapulaL.position.set(0.18, 0.15, 0.15);
  addMesh(scapulaL, scapGeo, matFurDark);

  const scapulaR = new THREE.Group();
  scapulaR.name = 'scapulaR';
  scapulaR.position.set(-0.18, 0.15, 0.15);
  addMesh(scapulaR, scapGeo, matFurDark);
  chestPivot.add(scapulaL, scapulaR);

  // --- CUELLO Y CABEZA ---
  const neckPivot = new THREE.Group();
  neckPivot.name = 'neckPivot';
  neckPivot.position.set(0, 0.06, 0.36);
  neckPivot.rotation.set(0.16, 0, 0);
  chestPivot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.32, limbSegs);
  neckGeo.rotateX(Math.PI / 2);
  neckGeo.scale(0.95, 1.0, 1);
  const neckMesh = addMesh(neckPivot, neckGeo, matFur);
  neckMesh.position.set(0, 0.02, 0.12);

  const ruffGeo = new THREE.ConeGeometry(0.22, 0.24, limbSegs);
  ruffGeo.rotateX(-Math.PI / 2);
  const ruffMesh = addMesh(neckPivot, ruffGeo, matFurDark);
  ruffMesh.position.set(0, -0.04, 0.04);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.04, 0.25);
  headPivot.rotation.set(-0.18, 0, 0);
  neckPivot.add(headPivot);

  const skullGeo = new THREE.DodecahedronGeometry(0.195, bodyDetail);
  skullGeo.scale(1.02, 0.88, 1.15);
  const skullMesh = addMesh(headPivot, skullGeo, matFur);
  skullMesh.position.set(0, 0.02, 0.08);

  const browMesh = addMesh(headPivot, new THREE.BoxGeometry(0.26, 0.055, 0.11), matFurDark);
  browMesh.position.set(0, 0.09, 0.19);
  browMesh.rotation.x = 0.22;

  const headStripe = addMesh(headPivot, new THREE.BoxGeometry(0.06, 0.03, 0.18), matStripe);
  headStripe.position.set(0, 0.165, 0.08);

  const cheekGeo = new THREE.ConeGeometry(0.065, 0.14, 4);
  cheekGeo.rotateZ(Math.PI / 2);
  const cheekL = addMesh(headPivot, cheekGeo, matFurDark);
  cheekL.position.set(0.16, -0.025, 0.05);
  cheekL.rotation.y = -0.55;
  const cheekR = addMesh(headPivot, cheekGeo, matFurDark);
  cheekR.position.set(-0.16, -0.025, 0.05);
  cheekR.rotation.z = -Math.PI / 2;
  cheekR.rotation.y = 0.55;

  const snoutGeo = new THREE.CylinderGeometry(0.095, 0.135, 0.22, limbSegs);
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(1.1, 0.82, 1);
  const snoutMesh = addMesh(headPivot, snoutGeo, matFur);
  snoutMesh.position.set(0, -0.01, 0.26);

  const lipMesh = addMesh(headPivot, new THREE.BoxGeometry(0.19, 0.065, 0.13), matBelly);
  lipMesh.position.set(0, -0.055, 0.29);

  const noseGeo = new THREE.TetrahedronGeometry(0.052, 0);
  noseGeo.scale(1.25, 0.8, 0.8);
  const noseMesh = addMesh(headPivot, noseGeo, matNose);
  noseMesh.position.set(0, 0.01, 0.365);
  noseMesh.rotation.x = 0.3;

  const eyeGeo = new THREE.OctahedronGeometry(0.032, 0);
  eyeGeo.scale(1.1, 0.72, 0.7);
  const eyeL = addMesh(headPivot, eyeGeo, matEye, false);
  eyeL.position.set(0.105, 0.055, 0.215);
  eyeL.rotation.y = 0.35;
  const eyeR = addMesh(headPivot, eyeGeo, matEye, false);
  eyeR.position.set(-0.105, 0.055, 0.215);
  eyeR.rotation.y = -0.35;

  const pupilGeo = new THREE.BoxGeometry(0.012, 0.032, 0.015);
  const pupilL = addMesh(headPivot, pupilGeo, matPupil, false);
  pupilL.position.set(0.114, 0.055, 0.238);
  const pupilR = addMesh(headPivot, pupilGeo, matPupil, false);
  pupilR.position.set(-0.114, 0.055, 0.238);

  // Orejas articuladas
  const earGeo = new THREE.ConeGeometry(0.068, 0.13, 4);
  earGeo.scale(0.85, 1, 0.55);
  earGeo.translate(0, 0.06, 0);

  const earL = new THREE.Group();
  earL.name = 'earL';
  earL.position.set(0.13, 0.13, 0.02);
  addMesh(earL, earGeo, matFurDark);
  const earTipL = addMesh(earL, new THREE.ConeGeometry(0.038, 0.06, 4), matStripe);
  earTipL.position.set(0, 0.10, 0);
  headPivot.add(earL);

  const earR = new THREE.Group();
  earR.name = 'earR';
  earR.position.set(-0.13, 0.13, 0.02);
  addMesh(earR, earGeo, matFurDark);
  const earTipR = addMesh(earR, new THREE.ConeGeometry(0.038, 0.06, 4), matStripe);
  earTipR.position.set(0, 0.10, 0);
  headPivot.add(earR);

  // Colmillos de sable curvos
  const fangGeo = makeSaberFang(0.28, 0.032, fangRadial, fangHeight);
  const saberL = addMesh(headPivot, fangGeo, matFang);
  saberL.position.set(0.068, -0.065, 0.305);
  saberL.rotation.set(0.06, 0, -0.06);

  const saberR = addMesh(headPivot, fangGeo, matFang);
  saberR.position.set(-0.068, -0.065, 0.305);
  saberR.rotation.set(0.06, 0, 0.06);

  const mouthRoof = addMesh(headPivot, new THREE.BoxGeometry(0.14, 0.03, 0.18), matMouth, false);
  mouthRoof.position.set(0, -0.072, 0.24);

  // Mandíbula articulada
  const jawPivot = new THREE.Group();
  jawPivot.name = 'jawPivot';
  jawPivot.position.set(0, -0.075, 0.14);
  jawPivot.rotation.x = 0.22;
  headPivot.add(jawPivot);

  const jawMesh = addMesh(jawPivot, new THREE.BoxGeometry(0.14, 0.065, 0.21), matBelly);
  jawMesh.position.set(0, -0.02, 0.10);

  const tongueMesh = addMesh(jawPivot, new THREE.BoxGeometry(0.085, 0.022, 0.13), matMouth, false);
  tongueMesh.position.set(0, 0.014, 0.10);

  const lowerToothGeo = new THREE.ConeGeometry(0.015, 0.055, 4);
  const lToothL = addMesh(jawPivot, lowerToothGeo, matFang, false);
  lToothL.position.set(0.042, 0.03, 0.175);
  const lToothR = addMesh(jawPivot, lowerToothGeo, matFang, false);
  lToothR.position.set(-0.042, 0.03, 0.175);

  // --- COLA ARTICULADA (4 segmentos) ---
  const tailSegs: THREE.Group[] = [];
  let tailParent: THREE.Object3D = pelvisPivot;
  const tailLens = [0.22, 0.22, 0.20, 0.18];
  const tailRads = [0.068, 0.055, 0.044, 0.032];
  for (let i = 0; i < tailLens.length; i++) {
    const seg = new THREE.Group();
    seg.name = `tailSeg_${i}`;
    if (i === 0) seg.position.set(0, 0.08, -0.24);
    else seg.position.set(0, 0, -tailLens[i - 1] * 0.92);
    const tGeo = new THREE.CylinderGeometry(tailRads[i] * 0.82, tailRads[i], tailLens[i], subSegs);
    tGeo.rotateX(Math.PI / 2);
    tGeo.translate(0, 0, -tailLens[i] * 0.5);
    const tMat = i === tailLens.length - 1 ? matStripe : i % 2 === 0 ? matFur : matFurDark;
    addMesh(seg, tGeo, tMat);
    tailParent.add(seg);
    tailSegs.push(seg);
    tailParent = seg;
  }

  // --- PATAS (IK analítico) ---
  function createPaw(name: string, isFront: boolean): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    const pawW = isFront ? 0.15 : 0.13;
    const pawL = isFront ? 0.18 : 0.16;
    const pawH = 0.075;
    const pMesh = addMesh(g, new THREE.BoxGeometry(pawW, pawH, pawL), matBelly);
    pMesh.position.set(0, pawH * 0.5, 0.04);

    const clawGeo = new THREE.ConeGeometry(0.015, 0.06, 4);
    clawGeo.rotateX(Math.PI * 0.42);
    const offsets = clawCount === 2 ? [-0.035, 0.035] : [-0.042, 0, 0.042];
    for (const cx of offsets) {
      const claw = addMesh(g, clawGeo, matClaw, false);
      claw.position.set(cx, 0.025, 0.14);
    }
    group.add(g);
    return g;
  }

  function createCap(name: string, rad: number, mat: THREE.Material): THREE.Mesh {
    const m = addMesh(group, new THREE.DodecahedronGeometry(rad, 0), mat);
    m.name = name;
    return m;
  }

  function createFrontLeg(suffix: 'L' | 'R') {
    const upper = addMesh(group, makeTaperedSegment(0.115, 0.085, FRONT_UPPER, limbSegs, 0.9, 1.15), matFur);
    upper.name = `frontUpper_${suffix}`;
    const lower = addMesh(group, makeTaperedSegment(0.082, 0.062, FRONT_LOWER, subSegs, 0.95, 1.05), matFurDark);
    lower.name = `frontLower_${suffix}`;
    const shoulderCap = createCap(`frontShoulderCap_${suffix}`, 0.115, matFurDark);
    const elbowCap = createCap(`frontElbowCap_${suffix}`, 0.082, matFurDark);
    const paw = createPaw(`frontPaw_${suffix}`, true);
    return { upper, lower, shoulderCap, elbowCap, paw };
  }

  function createHindLeg(suffix: 'L' | 'R') {
    const thigh = addMesh(group, makeTaperedSegment(0.135, 0.095, HIND_THIGH, limbSegs, 0.85, 1.25), matFur);
    thigh.name = `hindThigh_${suffix}`;
    const shin = addMesh(group, makeTaperedSegment(0.088, 0.062, HIND_SHIN, subSegs, 0.9, 1.05), matFurDark);
    shin.name = `hindShin_${suffix}`;
    const meta = addMesh(group, makeTaperedSegment(0.058, 0.050, HIND_META, subSegs, 0.95, 1.0), matFur);
    meta.name = `hindMeta_${suffix}`;
    const hipCap = createCap(`hindHipCap_${suffix}`, 0.13, matFur);
    const kneeCap = createCap(`hindKneeCap_${suffix}`, 0.088, matFurDark);
    const hockCap = createCap(`hindHockCap_${suffix}`, 0.060, matFurDark);
    const paw = createPaw(`hindPaw_${suffix}`, false);
    return { thigh, shin, meta, hipCap, kneeCap, hockCap, paw };
  }

  const frontL = createFrontLeg('L');
  const frontR = createFrontLeg('R');
  const hindL = createHindLeg('L');
  const hindR = createHindLeg('R');

  const rig: Record<string, THREE.Object3D> = {
    root: group,
    pelvisPivot,
    waistPivot,
    chestPivot,
    chestBreathPivot,
    scapulaL,
    scapulaR,
    neckPivot,
    headPivot,
    jawPivot,
    earL,
    earR,
    tailSeg_0: tailSegs[0],
    tailSeg_1: tailSegs[1],
    tailSeg_2: tailSegs[2],
    tailSeg_3: tailSegs[3],
    frontUpper_L: frontL.upper,
    frontLower_L: frontL.lower,
    frontShoulderCap_L: frontL.shoulderCap,
    frontElbowCap_L: frontL.elbowCap,
    frontPaw_L: frontL.paw,
    frontUpper_R: frontR.upper,
    frontLower_R: frontR.lower,
    frontShoulderCap_R: frontR.shoulderCap,
    frontElbowCap_R: frontR.elbowCap,
    frontPaw_R: frontR.paw,
    hindThigh_L: hindL.thigh,
    hindShin_L: hindL.shin,
    hindMeta_L: hindL.meta,
    hindHipCap_L: hindL.hipCap,
    hindKneeCap_L: hindL.kneeCap,
    hindHockCap_L: hindL.hockCap,
    hindPaw_L: hindL.paw,
    hindThigh_R: hindR.thigh,
    hindShin_R: hindR.shin,
    hindMeta_R: hindR.meta,
    hindHipCap_R: hindR.hipCap,
    hindKneeCap_R: hindR.kneeCap,
    hindHockCap_R: hindR.hockCap,
    hindPaw_R: hindR.paw,
  };

  // Pose inicial agazapada en Y = 0
  frontL.paw.position.set(0.26, 0, 0.70);
  frontR.paw.position.set(-0.27, 0, 0.54);
  hindL.paw.position.set(0.23, 0, -0.74);
  hindR.paw.position.set(-0.23, 0, -0.60);

  return {
    group,
    rig,
    metadata: {
      id: 'smilodon-clasico',
      name: 'Smilodon Clásico Low-Poly',
      description: 'Tigre dientes de sable low-poly original con colmillos curvos, mandíbula articulada y patas IK.',
      tags: ['low-poly', 'felino', 'smilodon', 'personaje'],
      recommendedDurationSec: 4.8,
      hasFx: false,
      defaultCamera: {
        position: [2.25, 0.98, 2.55],
        target: [0, 0.52, 0.22],
        fov: 42,
      },
    },
  };
}

const smilodonClasicoAsset: ModelAssetDefinition = {
  id: 'smilodon-clasico',
  name: 'Smilodon Clásico Low-Poly',
  description: 'Tigre dientes de sable low-poly original con colmillos curvos, mandíbula articulada y patas IK.',
  tags: ['low-poly', 'felino', 'smilodon', 'personaje'],
  defaultAnimationId: 'smilodon-acecho-clasico',
  build: buildSmilodonClasico,
};

export default smilodonClasicoAsset;