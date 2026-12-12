import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

function getSegments(detailLevel: DetailLevel): number {
  switch (detailLevel) {
    case 'ultra-low':
      return 5;
    case 'low':
      return 6;
    case 'medium':
      return 9;
  }
}

export function buildPineTree({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'pine-tree';

  const radialSegments = getSegments(detailLevel);
  const layers = detailLevel === 'ultra-low' ? 2 : detailLevel === 'low' ? 3 : 4;

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c24,
    roughness: 0.9,
    flatShading: true,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0x1e4d34,
    roughness: 0.85,
    flatShading: true,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xeef5fc,
    roughness: 0.7,
    flatShading: true,
  });

  const trunkHeight = 1.25;
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, trunkHeight, Math.max(5, radialSegments - 1));
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.name = 'trunk';
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  const canopyPivot = new THREE.Group();
  canopyPivot.name = 'canopyPivot';
  canopyPivot.position.y = 0.9;
  group.add(canopyPivot);

  for (let i = 0; i < layers; i++) {
    const t = i / Math.max(1, layers - 1);
    const radius = THREE.MathUtils.lerp(1.25, 0.52, t);
    const height = THREE.MathUtils.lerp(1.5, 1.05, t);
    const y = i * 0.82 + height / 2;

    const coneGeo = new THREE.ConeGeometry(radius, height, radialSegments);
    const cone = new THREE.Mesh(coneGeo, foliageMat);
    cone.name = `foliage_${i}`;
    cone.position.y = y;
    cone.rotation.y = i * 0.45;
    cone.castShadow = true;
    cone.receiveShadow = true;
    canopyPivot.add(cone);

    if (detailLevel !== 'ultra-low' || i === layers - 1) {
      const snowCapGeo = new THREE.ConeGeometry(radius * 0.72, height * 0.48, radialSegments);
      const snowCap = new THREE.Mesh(snowCapGeo, snowMat);
      snowCap.name = `snow_cap_${i}`;
      snowCap.position.y = y + height * 0.28;
      snowCap.rotation.y = cone.rotation.y;
      snowCap.castShadow = true;
      canopyPivot.add(snowCap);
    }
  }

  return {
    group,
    rig: {
      root: group,
      canopyPivot,
      trunk,
    },
    metadata: {
      id: 'pine-tree',
      name: 'Pino Nevado Low-Poly',
      description: 'Árbol de pino facetado con capas de nieve y pivote de copa para viento.',
      tags: ['naturaleza', 'bosque', 'nieve', 'prop'],
      hasFx: false,
      defaultCamera: {
        position: [4.2, 2.8, 5.2],
        target: [0, 1.8, 0],
        fov: 42,
      },
    },
  };
}

const pineTreeAsset: ModelAssetDefinition = {
  id: 'pine-tree',
  name: 'Pino Nevado Low-Poly',
  description: 'Árbol de pino facetado con copas nevadas y soporte de detailLevel.',
  tags: ['naturaleza', 'bosque', 'prop'],
  build: buildPineTree,
};

export default pineTreeAsset;
