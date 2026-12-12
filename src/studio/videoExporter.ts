import * as THREE from 'three';
import type { AspectRatioId } from '../assets/types';
import { getExportDimensions } from './pngExporter';
import type { StudioEngine } from './StudioEngine';

export interface VideoExportOptions {
  resolution: '720p' | '1080p';
  fps: number;
  durationSec: number;
  aspectRatio: AspectRatioId;
  onProgress?: (progress: number) => void;
}

export interface VideoExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
}

function pickSupportedMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

export async function exportVideoClip(
  engine: StudioEngine,
  options: VideoExportOptions
): Promise<VideoExportResult> {
  const { resolution, fps, durationSec, aspectRatio, onProgress } = options;
  engine.setPlaying(false);

  const renderer = engine.renderer;
  const camera = engine.camera;
  const prevSize = renderer.getSize(new THREE.Vector2());
  const prevPixelRatio = renderer.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevHelperVisible = engine.transformControls.getHelper().visible;
  const prevSkeletonVisible = engine.skeletonHelperGroup.visible;

  const { width, height } = getExportDimensions(resolution, aspectRatio, prevAspect);
  const { mimeType, extension } = pickSupportedMimeType();

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    engine.transformControls.getHelper().visible = false;
    engine.skeletonHelperGroup.visible = false;

    const stream = renderer.domElement.captureStream(fps);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: resolution === '1080p' ? 10_000_000 : 5_000_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const stoppedPromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start();

    const totalFrames = Math.max(1, Math.round(fps * durationSec));
    const frameMs = 1000 / fps;

    for (let f = 0; f < totalFrames; f++) {
      engine.applyFrame(f / totalFrames);
      engine.renderSingleFrame();
      onProgress?.((f + 1) / totalFrames);
      await new Promise((r) => setTimeout(r, frameMs));
    }

    recorder.stop();
    await stoppedPromise;

    return {
      blob: new Blob(chunks, { type: mimeType }),
      extension,
      mimeType,
    };
  } finally {
    engine.transformControls.getHelper().visible = prevHelperVisible;
    engine.skeletonHelperGroup.visible = prevSkeletonVisible;
    renderer.setPixelRatio(prevPixelRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    engine.renderSingleFrame();
  }
}
