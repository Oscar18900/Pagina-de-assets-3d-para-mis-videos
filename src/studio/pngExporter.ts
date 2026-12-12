import JSZip from 'jszip';
import * as THREE from 'three';
import type { AspectRatioId } from '../assets/types';
import type { StudioEngine } from './StudioEngine';

export interface PngSequenceOptions {
  mode: 'full' | 'fx-pass';
  resolution: '720p' | '1080p';
  fps: number;
  durationSec: number;
  aspectRatio: AspectRatioId;
  holdout?: boolean;
  onProgress?: (progress: number) => void;
}

export function getExportDimensions(
  resolution: '720p' | '1080p',
  aspectRatio: AspectRatioId,
  fallbackAspect: number
): { width: number; height: number } {
  const baseShort = resolution === '1080p' ? 1080 : 720;
  switch (aspectRatio) {
    case '16:9':
      return resolution === '1080p'
        ? { width: 1920, height: 1080 }
        : { width: 1280, height: 720 };
    case '9:16':
      return resolution === '1080p'
        ? { width: 1080, height: 1920 }
        : { width: 720, height: 1280 };
    case '1:1':
      return { width: baseShort, height: baseShort };
    case 'free': {
      const h = baseShort;
      const w = Math.round((h * fallbackAspect) / 2) * 2;
      return { width: Math.max(320, w), height: h };
    }
  }
}

export async function exportPngSequenceZip(
  engine: StudioEngine,
  options: PngSequenceOptions
): Promise<Blob> {
  const { mode, resolution, fps, durationSec, aspectRatio, holdout = true, onProgress } = options;

  engine.setPlaying(false);

  const renderer = engine.renderer;
  const camera = engine.camera;
  const scene = engine.scene;

  const prevSize = renderer.getSize(new THREE.Vector2());
  const prevPixelRatio = renderer.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  const prevClearAlpha = renderer.getClearAlpha();
  const prevClearColor = renderer.getClearColor(new THREE.Color());
  const prevWorldVisible = engine.worldGroup.visible;
  const prevFloorVisible = engine.lightsRig.studioFloor.visible;
  const prevGridVisible = engine.lightsRig.studioGrid.visible;
  const prevHelperVisible = engine.transformControls.getHelper().visible;
  const prevSkeletonVisible = engine.skeletonHelperGroup.visible;

  const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const holdoutMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
  });

  const { width, height } = getExportDimensions(resolution, aspectRatio, prevAspect);

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    // Hide transform gizmo and skeleton overlay during render
    engine.transformControls.getHelper().visible = false;
    engine.skeletonHelperGroup.visible = false;

    if (mode === 'fx-pass') {
      scene.background = null;
      scene.fog = null;
      renderer.setClearColor(0x000000, 0);
      engine.lightsRig.studioFloor.visible = false;
      engine.lightsRig.studioGrid.visible = false;

      if (holdout) {
        engine.worldGroup.visible = true;
        engine.worldGroup.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            originalMaterials.set(mesh, mesh.material);
            mesh.material = holdoutMat;
          }
        });
      } else {
        engine.worldGroup.visible = false;
      }
    }

    const totalFrames = Math.max(1, Math.round(fps * durationSec));
    const zip = new JSZip();

    for (let f = 0; f < totalFrames; f++) {
      const normalized = totalFrames === 1 ? 0 : f / totalFrames;
      engine.applyFrame(normalized);
      renderer.render(scene, camera);

      const blob = await new Promise<Blob>((resolve, reject) => {
        renderer.domElement.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('No se pudo capturar frame PNG'))),
          'image/png'
        );
      });

      const frameName = `frame_${String(f + 1).padStart(4, '0')}.png`;
      zip.file(frameName, blob);
      onProgress?.(0.85 * ((f + 1) / totalFrames));

      if (f % 4 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const zipBlob = await zip.generateAsync({ type: 'blob' }, (meta) => {
      onProgress?.(0.85 + 0.15 * (meta.percent / 100));
    });

    return zipBlob;
  } finally {
    // Always restore original scene state, materials, size, and gizmo
    for (const [mesh, mat] of originalMaterials.entries()) {
      mesh.material = mat;
    }
    holdoutMat.dispose();

    engine.worldGroup.visible = prevWorldVisible;
    engine.lightsRig.studioFloor.visible = prevFloorVisible;
    engine.lightsRig.studioGrid.visible = prevGridVisible;
    engine.transformControls.getHelper().visible = prevHelperVisible;
    engine.skeletonHelperGroup.visible = prevSkeletonVisible;

    scene.background = prevBackground;
    scene.fog = prevFog;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    engine.renderSingleFrame();
  }
}
