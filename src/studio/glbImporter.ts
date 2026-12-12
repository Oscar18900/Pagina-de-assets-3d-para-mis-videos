import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { StudioEngine } from './StudioEngine';

export async function importExternalGlbFile(engine: StudioEngine, file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const loader = new GLTFLoader();

  const gltf = await new Promise<{
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (parsed) => resolve(parsed),
      (err) => reject(err instanceof Error ? err : new Error(String(err)))
    );
  });

  const root = gltf.scene;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  // Align base on Y = 0 if hovering or sunken
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    root.position.y -= box.min.y;
  }

  const cleanName = file.name.replace(/\.(glb|gltf)$/i, '');
  engine.addExternalObject(cleanName, root, gltf.animations);
  return cleanName;
}
