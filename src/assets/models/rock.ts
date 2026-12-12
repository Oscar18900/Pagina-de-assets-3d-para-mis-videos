import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

function getDetailParam(detailLevel: DetailLevel): number {
  switch (detailLevel) {
    case 'ultra-low':
      return 0;
    case 'low':
      return 1;
    case 'medium':
      return 2;
  }
}

function displaceVertices(geo: THREE.BufferGeometry, seed: number, amount: number): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hash = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    const n = (hash - Math.floor(hash)) * 2 - 1;
    const scale = 1 + n * amount;
    pos.setXYZ(i, x * scale, Math.max(-0.35, y * scale * 0.78), z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildRock({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'rock';

  const detail = getDetailParam(detailLevel);
  const rockGeo = displaceVertices(new THREE.DodecahedronGeometry(0.85, detail), 4.2, 0.22);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x626b75,
    roughness: 0.92,
    metalness: 0.05,
    flatShading: true,
  });

  const mainMesh = new THREE.Mesh(rockGeo, rockMat);
  mainMesh.name = 'rock_main';
  mainMesh.position.y = 0.42;
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  if (detailLevel !== 'ultra-low') {
    const smallGeo = displaceVertices(new THREE.DodecahedronGeometry(0.42, Math.max(0, detail - 1)), 9.7, 0.25);
    const smallMesh = new THREE.Mesh(smallGeo, rockMat);
    smallMesh.name = 'rock_side';
    smallMesh.position.set(0.68, 0.22, 0.25);
    smallMesh.castShadow = true;
    smallMesh.receiveShadow = true;
    group.add(smallMesh);
  }

  return {
    group,
    rig: {
      root: group,
      mainMesh,
    },
    metadata: {
      id: 'rock',
      name: 'Roca Facetada Low-Poly',
      description: 'Roca low-poly con desplazamiento determinista y flatShading.',
      tags: ['naturaleza', 'roca', 'prop'],
      hasFx: false,
      defaultCamera: {
        position: [2.6, 1.8, 3.0],
        target: [0, 0.45, 0],
        fov: 40,
      },
    },
  };
}

const rockAsset: ModelAssetDefinition = {
  id: 'rock',
  name: 'Roca Facetada Low-Poly',
  description: 'Roca facetada low-poly optimizada para escenarios exteriores.',
  tags: ['naturaleza', 'roca', 'prop'],
  build: buildRock,
};

export default rockAsset;
