import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

/** Intensidad base de la luz del fuego (la animación la hace parpadear alrededor de este valor). */
export const FOGATA_LIGHT_INTENSITY = 70;

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function stoneCount(detailLevel: DetailLevel): number {
  return detailLevel === 'ultra-low' ? 8 : detailLevel === 'low' ? 11 : 14;
}

/** Piedra facetada: dodecaedro achatado con vértices movidos. */
function makeStoneGeometry(radius: number, rand: () => number, detail: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.82 + rand() * 0.32;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.62, pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fogata prehistórica: anillo de piedras, cama de ceniza, troncos cruzados, brasas,
 * llamas facetadas (cada una en su pivote) y una PointLight cálida.
 * Frente hacia +Z, base en Y = 0, diámetro ~1 m.
 */
export function buildFogataPrehistorica({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const rand = seeded(7331);
  const group = new THREE.Group();
  group.name = 'fogata_prehistorica';

  const detail = detailLevel === 'medium' ? 1 : 0;
  const segs = detailLevel === 'ultra-low' ? 7 : detailLevel === 'low' ? 9 : 12;

  const stoneLight = new THREE.MeshStandardMaterial({ color: 0x9a8f80, roughness: 0.9, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x6f665c, roughness: 0.92, flatShading: true });
  const sootMat = new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.95, flatShading: true });
  const ashMat = new THREE.MeshStandardMaterial({ color: 0x3d3733, roughness: 1, flatShading: true });
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.9, flatShading: true });
  const charMat = new THREE.MeshStandardMaterial({
    color: 0x1c1512,
    roughness: 0.8,
    emissive: 0xff4a10,
    emissiveIntensity: 0.35,
    flatShading: true,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff6a1f,
    roughness: 0.6,
    emissive: 0xff5410,
    emissiveIntensity: 2.2,
    flatShading: true,
  });
  const flameOuterMat = new THREE.MeshStandardMaterial({
    color: 0xff7a1c,
    emissive: 0xff5a0a,
    emissiveIntensity: 2.4,
    roughness: 0.5,
    transparent: true,
    opacity: 0.92,
    flatShading: true,
  });
  const flameInnerMat = new THREE.MeshStandardMaterial({
    color: 0xffd36b,
    emissive: 0xffc24a,
    emissiveIntensity: 2.8,
    roughness: 0.4,
    flatShading: true,
  });

  const root = new THREE.Group();
  root.name = 'fogata_root';
  group.add(root);

  // Cama de ceniza
  const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.04, segs), ashMat);
  ash.name = 'fogata_ceniza';
  ash.position.y = 0.02;
  ash.receiveShadow = true;
  root.add(ash);

  // Anillo de piedras (algunas con hollín del lado interior)
  const count = stoneCount(detailLevel);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.2;
    const r = 0.44 + rand() * 0.05;
    const radius = 0.1 + rand() * 0.05;
    const mat = i % 3 === 0 ? stoneDark : i % 5 === 0 ? sootMat : stoneLight;
    const stone = new THREE.Mesh(makeStoneGeometry(radius, rand, detail), mat);
    stone.name = `fogata_piedra_${i}`;
    stone.position.set(Math.cos(a) * r, radius * 0.5, Math.sin(a) * r);
    stone.rotation.set(rand() * 0.4, rand() * Math.PI, rand() * 0.4);
    stone.castShadow = false; // tan cerca de la luz harían un anillo de sombra negro
    stone.receiveShadow = true;
    root.add(stone);
  }

  // Troncos cruzados (con puntas carbonizadas que brillan un poco)
  const logSpecs: Array<{ yaw: number; tilt: number; len: number; y: number }> = [
    { yaw: 0.3, tilt: 0.12, len: 0.66, y: 0.07 },
    { yaw: 1.9, tilt: -0.1, len: 0.6, y: 0.1 },
    { yaw: 3.4, tilt: 0.2, len: 0.56, y: 0.12 },
    { yaw: 4.8, tilt: -0.16, len: 0.62, y: 0.09 },
  ];
  const logsToUse = detailLevel === 'ultra-low' ? logSpecs.slice(0, 3) : logSpecs;
  logsToUse.forEach((spec, i) => {
    const pivot = new THREE.Group();
    pivot.name = `fogata_tronco_${i}`;
    pivot.position.y = spec.y;
    pivot.rotation.set(0, spec.yaw, 0);

    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, spec.len, segs - 3), barkMat);
    log.name = `fogata_tronco_${i}_madera`;
    log.rotation.z = Math.PI / 2 + spec.tilt;
    log.castShadow = true;
    log.receiveShadow = true;
    pivot.add(log);

    const charred = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, spec.len * 0.32, segs - 3), charMat);
    charred.name = `fogata_tronco_${i}_brasa`;
    charred.rotation.z = Math.PI / 2 + spec.tilt;
    charred.position.x = -spec.len * 0.32;
    charred.position.y = Math.sin(spec.tilt) * spec.len * 0.32;
    pivot.add(charred);
    root.add(pivot);
  });

  // Brasas
  const emberPivot = new THREE.Group();
  emberPivot.name = 'emberPivot';
  root.add(emberPivot);
  const emberCount = detailLevel === 'ultra-low' ? 5 : detailLevel === 'low' ? 9 : 14;
  for (let i = 0; i < emberCount; i++) {
    const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.025 + rand() * 0.02, 0), emberMat);
    ember.name = `fogata_brasa_${i}`;
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.24;
    ember.position.set(Math.cos(a) * r, 0.05 + rand() * 0.03, Math.sin(a) * r);
    emberPivot.add(ember);
  }

  // Llamas: cada una en un pivote en su base para poder escalarla/inclinarla
  const flameSpecs: Array<{ x: number; z: number; r: number; h: number; inner: boolean }> = [
    { x: 0, z: 0, r: 0.15, h: 0.52, inner: false },
    { x: 0.08, z: 0.05, r: 0.1, h: 0.36, inner: false },
    { x: -0.09, z: -0.04, r: 0.11, h: 0.4, inner: false },
    { x: 0.02, z: -0.09, r: 0.09, h: 0.3, inner: false },
    { x: 0.01, z: 0.02, r: 0.08, h: 0.34, inner: true },
  ];
  const flameSegs = detailLevel === 'ultra-low' ? 5 : 6;
  const rig: Record<string, THREE.Object3D> = { root: group, emberPivot };
  flameSpecs.forEach((spec, i) => {
    if (detailLevel === 'ultra-low' && i === 3) return;
    const pivot = new THREE.Group();
    pivot.name = `flame_${i}`;
    pivot.position.set(spec.x, 0.1, spec.z);
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(spec.r, spec.h, flameSegs, 2),
      spec.inner ? flameInnerMat : flameOuterMat
    );
    cone.name = `flame_${i}_cono`;
    cone.position.y = spec.h / 2;
    cone.castShadow = false; // las llamas no deben tapar su propia luz
    pivot.add(cone);
    root.add(pivot);
    rig[`flame_${i}`] = pivot;
  });

  // Luz del fuego
  const fireLight = new THREE.PointLight(0xff8a3d, FOGATA_LIGHT_INTENSITY, 0, 2);
  fireLight.name = 'fireLight';
  fireLight.position.set(0, 0.75, 0);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(detailLevel === 'medium' ? 1024 : 512, detailLevel === 'medium' ? 1024 : 512);
  fireLight.shadow.bias = -0.002;
  fireLight.shadow.normalBias = 0.03;
  fireLight.shadow.camera.near = 0.1;
  fireLight.shadow.camera.far = 25;
  root.add(fireLight);
  rig.fireLight = fireLight;

  return {
    group,
    rig,
    metadata: {
      id: 'fogata-prehistorica',
      name: 'Fogata Prehistórica',
      description: 'Anillo de piedras, troncos, brasas, llamas facetadas y luz cálida que parpadea.',
      tags: ['prehistoria', 'fuego', 'prop'],
      recommendedDurationSec: 2,
      defaultCamera: { position: [1.3, 1.0, 1.6], target: [0, 0.25, 0], fov: 40 },
    },
  };
}

const fogataPrehistorica: ModelAssetDefinition = {
  id: 'fogata-prehistorica',
  name: 'Fogata Prehistórica',
  description: 'Fogata low-poly con anillo de piedras, troncos, brasas, llamas animables y luz de fuego.',
  tags: ['prehistoria', 'fuego', 'prop'],
  defaultAnimationId: 'fogata-llamas',
  build: buildFogataPrehistorica,
};

export default fogataPrehistorica;
