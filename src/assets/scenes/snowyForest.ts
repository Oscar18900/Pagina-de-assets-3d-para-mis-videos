import * as THREE from 'three';
import smilodonStalkAnimation from '../animations/smilodonStalk';
import { buildPineTree } from '../models/pineTree';
import { buildRock } from '../models/rock';
import { buildSmilodon } from '../models/smilodon';
import type {
  DetailLevel,
  SceneAssetDefinition,
  SceneBuildOptions,
  SceneBuildResult,
  SceneObjectEntry,
} from '../types';

function createSnowTerrain(detailLevel: DetailLevel): THREE.Mesh {
  const segs = detailLevel === 'ultra-low' ? 14 : detailLevel === 'low' ? 24 : 38;
  const geo = new THREE.PlaneGeometry(28, 28, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.sqrt(x * x + z * z);
    // Keep center clearing flat at Y = 0 so Smilodon paws rest cleanly on ground
    const clearingMask = THREE.MathUtils.smoothstep(dist, 2.8, 7.5);
    const hill =
      (Math.sin(x * 0.38) * Math.cos(z * 0.34) * 0.85 +
        Math.sin(x * 0.85 + z * 0.65) * 0.28) *
      clearingMask;
    pos.setY(i, hill);
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xdce8f5,
    roughness: 0.92,
    flatShading: true,
  });

  const terrain = new THREE.Mesh(geo, mat);
  terrain.name = 'snowy_terrain';
  terrain.receiveShadow = true;
  return terrain;
}

function createSnowParticles(detailLevel: DetailLevel): {
  points: THREE.Points;
  basePositions: Float32Array;
  speeds: Float32Array;
} {
  const count = detailLevel === 'ultra-low' ? 180 : detailLevel === 'low' ? 420 : 850;
  const positions = new Float32Array(count * 3);
  const basePositions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Deterministic pseudo-random distribution
    const h1 = Math.sin(i * 12.9898 + 1.2) * 43758.5453;
    const h2 = Math.sin(i * 78.233 + 3.4) * 43758.5453;
    const h3 = Math.sin(i * 39.425 + 5.6) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const r2 = h2 - Math.floor(h2);
    const r3 = h3 - Math.floor(h3);

    const x = (r1 - 0.5) * 20;
    const y = r2 * 9.5;
    const z = (r3 - 0.5) * 20;

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    speeds[i] = 1 + (i % 3); // Integer loops per cycle for seamless wrap
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: detailLevel === 'ultra-low' ? 0.14 : 0.1,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'falling_snow_fx';
  return { points, basePositions, speeds };
}

export function buildSnowyForest({ detailLevel }: SceneBuildOptions): SceneBuildResult {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'snowy-forest-world';

  const fxGroup = new THREE.Group();
  fxGroup.name = 'snowy-forest-fx';

  const objects: SceneObjectEntry[] = [];

  // 1. Low-Poly Terrain (inside worldGroup)
  const terrain = createSnowTerrain(detailLevel);
  worldGroup.add(terrain);
  objects.push({
    instanceId: 'terrain-snow',
    name: 'Terreno Nevado',
    assetType: 'terrain',
    object: terrain,
    removable: false,
  });

  // 2. Placed Smilodon in center clearing
  const smilodonBuild = buildSmilodon({ detailLevel });
  smilodonBuild.group.name = 'smilodon_hero';
  smilodonBuild.group.position.set(0, 0, 0.25);
  smilodonBuild.group.rotation.y = 0.25;
  worldGroup.add(smilodonBuild.group);
  objects.push({
    instanceId: 'smilodon-hero',
    name: 'Smilodon (Acechando)',
    assetId: 'smilodon',
    assetType: 'model',
    object: smilodonBuild.group,
    rig: smilodonBuild.rig,
    animationId: 'smilodon-stalk',
    removable: true,
  });

  // 3. Pine Trees (each selectable & movable via TransformControls, with gentle wind sway)
  const treeSpecs: Array<{ pos: [number, number, number]; scale: number; rotY: number }> = [
    { pos: [-3.4, 0, -2.5], scale: 1.15, rotY: 0.3 },
    { pos: [3.2, 0, -3.1], scale: 1.28, rotY: 1.1 },
    { pos: [-5.1, 0.1, 1.4], scale: 0.95, rotY: 2.2 },
    { pos: [4.6, 0.05, 1.8], scale: 1.05, rotY: 0.8 },
    { pos: [-1.8, 0.05, -5.6], scale: 1.38, rotY: 1.9 },
    { pos: [1.9, 0.08, -6.2], scale: 1.22, rotY: 2.7 },
    { pos: [-6.4, 0.15, -4.5], scale: 1.4, rotY: 0.4 },
    { pos: [6.0, 0.18, -5.0], scale: 1.3, rotY: 1.5 },
  ];

  const treeCanopies: Array<{ pivot: THREE.Object3D; phaseOffset: number }> = [];

  treeSpecs.forEach((spec, idx) => {
    const tree = buildPineTree({ detailLevel });
    tree.group.name = `pine_tree_${idx + 1}`;
    tree.group.position.set(...spec.pos);
    tree.group.scale.setScalar(spec.scale);
    tree.group.rotation.y = spec.rotY;
    worldGroup.add(tree.group);

    if (tree.rig.canopyPivot) {
      treeCanopies.push({ pivot: tree.rig.canopyPivot, phaseOffset: idx * 0.9 });
    }

    objects.push({
      instanceId: `pine-${idx + 1}`,
      name: `Pino Nevado #${idx + 1}`,
      assetId: 'pine-tree',
      assetType: 'model',
      object: tree.group,
      rig: tree.rig,
      removable: true,
    });
  });

  // 4. Low-Poly Rocks
  const rockSpecs: Array<{ pos: [number, number, number]; scale: number; rotY: number }> = [
    { pos: [-2.1, 0, 1.4], scale: 0.72, rotY: 0.5 },
    { pos: [2.4, 0, -1.2], scale: 0.9, rotY: 1.7 },
    { pos: [-3.9, 0.05, -0.7], scale: 1.15, rotY: 2.5 },
  ];

  rockSpecs.forEach((spec, idx) => {
    const rock = buildRock({ detailLevel });
    rock.group.name = `rock_${idx + 1}`;
    rock.group.position.set(...spec.pos);
    rock.group.scale.setScalar(spec.scale);
    rock.group.rotation.y = spec.rotY;
    worldGroup.add(rock.group);

    objects.push({
      instanceId: `rock-${idx + 1}`,
      name: `Roca #${idx + 1}`,
      assetId: 'rock',
      assetType: 'model',
      object: rock.group,
      removable: true,
    });
  });

  // 5. Falling Snow FX strictly inside fxGroup (NEVER in worldGroup)
  const snow = createSnowParticles(detailLevel);
  fxGroup.add(snow.points);

  const update = (normalizedTime: number, options: Record<string, unknown> = {}) => {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;

    // Update Smilodon stalk animation
    smilodonStalkAnimation.update(smilodonBuild.rig, t, options);

    // Gentle wind sway on pine tree canopies
    for (const item of treeCanopies) {
      item.pivot.rotation.z = Math.sin(phase + item.phaseOffset) * 0.032;
      item.pivot.rotation.x = Math.cos(phase * 2 + item.phaseOffset) * 0.015;
    }

    // Deterministic wrapping snow fall over [0, 1]
    const posAttr = snow.points.geometry.attributes.position as THREE.BufferAttribute;
    const heightSpan = 9.5;
    for (let i = 0; i < snow.speeds.length; i++) {
      const bx = snow.basePositions[i * 3];
      const by = snow.basePositions[i * 3 + 1];
      const bz = snow.basePositions[i * 3 + 2];

      const fallOffset = t * heightSpan * snow.speeds[i];
      const y = (((by - fallOffset) % heightSpan) + heightSpan) % heightSpan;
      const driftX = Math.sin(phase + i * 0.37) * 0.25;
      const driftZ = Math.cos(phase + i * 0.29) * 0.2;

      posAttr.setXYZ(i, bx + driftX, y, bz + driftZ);
    }
    posAttr.needsUpdate = true;
  };

  // Initialize frame 0
  update(0, {});

  return {
    worldGroup,
    fxGroup,
    objects,
    update,
    metadata: {
      id: 'snowy-forest',
      name: 'Bosque Nevando Low-Poly',
      description:
        'Escenario invernal con terreno low-poly, pinos con balanceo de viento, rocas y Smilodon en worldGroup; nieve en fxGroup.',
      tags: ['bosque', 'nieve', 'prehistoria', 'escenario'],
      recommendedDurationSec: 3.2,
      hasFx: true,
      defaultCamera: {
        position: [4.2, 2.2, 5.4],
        target: [0, 0.75, 0],
        fov: 45,
      },
    },
  };
}

const snowyForestAsset: SceneAssetDefinition = {
  id: 'snowy-forest',
  name: 'Bosque Nevando Low-Poly',
  description:
    'Terreno low-poly, pinos facetados movibles, rocas y Smilodon en worldGroup + nieve en fxGroup.',
  tags: ['escenario', 'nieve', 'prehistoria'],
  defaultLighting: 'dark-studio',
  defaultDurationSec: 3.2,
  build: buildSnowyForest,
};

export default snowyForestAsset;
