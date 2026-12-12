import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { StudioEngine } from './StudioEngine';

export interface GlbBakeOptions {
  fps: number;
  durationSec: number;
  clipName?: string;
  onProgress?: (progress: number) => void;
}

function ensureUniqueNodeNames(root: THREE.Object3D): Map<THREE.Object3D, string> {
  const used = new Set<string>();
  const map = new Map<THREE.Object3D, string>();
  let counter = 0;

  root.traverse((obj) => {
    let base = (obj.name || `node_${counter}`).replace(/[^a-zA-Z0-9_.-]/g, '_');
    if (!base) base = `node_${counter}`;
    let candidate = base;
    let suffix = 1;
    while (used.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    used.add(candidate);
    obj.name = candidate;
    map.set(obj, candidate);
    counter++;
  });

  return map;
}

function arraysDiffer(values: number[], stride: number, eps = 1e-4): boolean {
  if (values.length <= stride) return false;
  for (let i = stride; i < values.length; i += stride) {
    for (let k = 0; k < stride; k++) {
      if (Math.abs(values[i + k] - values[k]) > eps) {
        return true;
      }
    }
  }
  return false;
}

export async function bakeWorldToGlb(
  engine: StudioEngine,
  options: GlbBakeOptions
): Promise<ArrayBuffer> {
  const { fps, durationSec, clipName = 'EstudioAnim', onProgress } = options;
  const wasPlaying = false;
  engine.setPlaying(wasPlaying);

  const totalFrames = Math.max(2, Math.round(fps * durationSec));
  const times: number[] = [];

  const nodeNames = ensureUniqueNodeNames(engine.worldGroup);
  const nodes = Array.from(nodeNames.keys()).filter((obj) => obj !== engine.worldGroup);

  const posSamples = new Map<THREE.Object3D, number[]>();
  const quatSamples = new Map<THREE.Object3D, number[]>();
  const scaleSamples = new Map<THREE.Object3D, number[]>();

  for (const node of nodes) {
    posSamples.set(node, []);
    quatSamples.set(node, []);
    scaleSamples.set(node, []);
  }

  for (let f = 0; f <= totalFrames; f++) {
    const normalized = f / totalFrames;
    const timeSec = normalized * durationSec;
    times.push(timeSec);

    engine.applyFrame(normalized);

    for (const node of nodes) {
      posSamples.get(node)!.push(node.position.x, node.position.y, node.position.z);
      quatSamples.get(node)!.push(
        node.quaternion.x,
        node.quaternion.y,
        node.quaternion.z,
        node.quaternion.w
      );
      scaleSamples.get(node)!.push(node.scale.x, node.scale.y, node.scale.z);
    }

    onProgress?.(0.5 * (f / totalFrames));
    if (f % 10 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // Restore frame 0 before exporting
  engine.applyFrame(0);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const node of nodes) {
    const name = nodeNames.get(node)!;
    const pos = posSamples.get(node)!;
    const quat = quatSamples.get(node)!;
    const scl = scaleSamples.get(node)!;

    if (arraysDiffer(pos, 3)) {
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, pos));
    }
    if (arraysDiffer(quat, 4)) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quat));
    }
    if (arraysDiffer(scl, 3)) {
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`, times, scl));
    }
  }

  const animations: THREE.AnimationClip[] = [];
  if (tracks.length > 0) {
    animations.push(new THREE.AnimationClip(clipName, durationSec, tracks));
  }

  onProgress?.(0.75);

  const exporter = new GLTFExporter();
  const glbBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      engine.worldGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      {
        binary: true,
        animations,
        onlyVisible: true,
      }
    );
  });

  onProgress?.(1);
  return glbBuffer;
}
