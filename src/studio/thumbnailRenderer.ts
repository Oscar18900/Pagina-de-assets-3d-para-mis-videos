import * as THREE from 'three';
import { getAnimationById, getModelById, getSceneById } from '../assets/registry';
import type { AssetMetadata } from '../assets/types';
import type { AssetKind } from '../types/project';

/**
 * Miniaturas de assets para los listados (Hub / Proyecto / Vincular).
 *
 * - Un solo WebGLRenderer fuera de pantalla para todas las fotos.
 * - Cola secuencial: una foto por "frame libre" para no trabar la interfaz.
 * - Caché en memoria + localStorage. La clave incluye un hash del código
 *   del asset, así que si cambias el modelo la foto se regenera sola.
 * - Solo LEE los assets (llama a build/update); no modifica nada del registro.
 */

const SIZE_W = 320;
const SIZE_H = 240;
const CACHE_PREFIX = 'thumb:v4:';

// Limpia miniaturas de versiones anteriores del generador.
try {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k.startsWith('thumb:') && !k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
  }
} catch {
  /* localStorage no disponible */
}

const memoryCache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
const queue: Array<() => Promise<void>> = [];
let running = false;

let renderer: THREE.WebGLRenderer | null = null;
let disposeTimer: number | undefined;

function hashString(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(36);
}

function getRenderer(): THREE.WebGLRenderer {
  window.clearTimeout(disposeTimer);
  if (!renderer) {
    const canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE_W, SIZE_H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
  }
  return renderer;
}

/** Libera el contexto WebGL cuando la cola lleva un rato vacía. */
function scheduleDispose() {
  window.clearTimeout(disposeTimer);
  disposeTimer = window.setTimeout(() => {
    if (running || queue.length > 0 || !renderer) return;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null;
  }, 4000);
}

function disposeObject(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose?.();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose?.();
  });
}

function buildStage(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2420, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc58a, 0.9);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  return scene;
}

function frameCamera(
  camera: THREE.PerspectiveCamera,
  subject: THREE.Object3D,
  preset?: AssetMetadata['defaultCamera']
) {
  if (preset) {
    camera.fov = preset.fov ?? 40;
    camera.position.set(...preset.position);
    camera.lookAt(new THREE.Vector3(...preset.target));
    camera.updateProjectionMatrix();
    return;
  }
  // Encuadre automático: vista 3/4 desde el frente (+Z) y algo arriba.
  // Solo mallas visibles: ignora targets de IK, helpers o grupos vacíos.
  subject.updateMatrixWorld(true);
  const box = new THREE.Box3();
  subject.traverseVisible((obj) => {
    if ((obj as THREE.Mesh).isMesh) box.expandByObject(obj);
  });
  if (box.isEmpty()) return;
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  camera.fov = 35;
  camera.updateProjectionMatrix();
  const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.8;
  const dir = new THREE.Vector3(0.75, 0.45, 1).normalize();
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.lookAt(sphere.center);
}

function snapshot(subject: THREE.Object3D, preset?: AssetMetadata['defaultCamera']): string {
  const r = getRenderer();
  const scene = buildStage();
  scene.add(subject);
  const camera = new THREE.PerspectiveCamera(40, SIZE_W / SIZE_H, 0.05, 500);
  frameCamera(camera, subject, preset);
  r.render(scene, camera);
  const url = r.domElement.toDataURL('image/webp', 0.85);
  scene.remove(subject);
  disposeObject(subject);
  return url;
}

function renderAsset(kind: AssetKind, id: string): string | null {
  if (kind === 'model') {
    const def = getModelById(id);
    if (!def) return null;
    const built = def.build({ detailLevel: 'low' });
    if (built.fxGroup) disposeObject(built.fxGroup);
    // Algunos rigs (IK) solo se acomodan al aplicar su animación por defecto.
    const defaultAnim = def.defaultAnimationId ? getAnimationById(def.defaultAnimationId) : undefined;
    try {
      defaultAnim?.update(built.rig, 0);
      built.group.updateMatrixWorld(true);
    } catch {
      /* pose de reposo */
    }
    return snapshot(built.group);
  }
  if (kind === 'animation') {
    const anim = getAnimationById(id);
    const def = anim ? getModelById(anim.targetModelId) : undefined;
    if (!anim || !def) return null;
    const built = def.build({ detailLevel: 'low' });
    if (built.fxGroup) disposeObject(built.fxGroup);
    try {
      // Pose a mitad de la animación para que se distinga del modelo en reposo.
      anim.update(built.rig, 0.35);
      built.group.updateMatrixWorld(true);
    } catch {
      /* si la animación falla fuera del estudio, usamos la pose de reposo */
    }
    return snapshot(built.group);
  }
  const def = getSceneById(id);
  if (!def) return null;
  const built = def.build({ detailLevel: 'low' });
  disposeObject(built.fxGroup);
  return snapshot(built.worldGroup, built.metadata?.defaultCamera);
}

function cacheKey(kind: AssetKind, id: string): string | null {
  let source = '';
  if (kind === 'model') {
    const def = getModelById(id);
    const anim = def?.defaultAnimationId ? getAnimationById(def.defaultAnimationId) : undefined;
    source = (def?.build.toString() ?? '') + (anim?.update.toString() ?? '');
  }
  else if (kind === 'animation') {
    const anim = getAnimationById(id);
    source = anim
      ? anim.update.toString() + (getModelById(anim.targetModelId)?.build.toString() ?? '')
      : '';
  } else source = getSceneById(id)?.build.toString() ?? '';
  if (!source) return null;
  return `${CACHE_PREFIX}${kind}:${id}:${hashString(source)}`;
}

async function pump() {
  if (running) return;
  running = true;
  while (queue.length > 0) {
    const job = queue.shift()!;
    // Cede el hilo entre fotos para que la UI siga respondiendo.
    await new Promise((res) => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => res(null), { timeout: 300 });
      } else {
        setTimeout(res, 16);
      }
    });
    await job();
  }
  running = false;
  scheduleDispose();
}

/** Devuelve la miniatura (data URL) o null si el asset no existe en código. */
export function getAssetThumbnail(kind: AssetKind, id: string): Promise<string | null> {
  const key = cacheKey(kind, id);
  if (!key) return Promise.resolve(null);

  const mem = memoryCache.get(key);
  if (mem) return Promise.resolve(mem);
  try {
    const stored = localStorage.getItem(key);
    if (stored) {
      memoryCache.set(key, stored);
      return Promise.resolve(stored);
    }
  } catch {
    /* localStorage no disponible */
  }

  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const promise = new Promise<string | null>((resolve) => {
    queue.push(async () => {
      let url: string | null = null;
      try {
        url = renderAsset(kind, id);
      } catch (err) {
        console.warn(`[miniaturas] No se pudo generar ${kind}:${id}`, err);
      }
      if (url) {
        memoryCache.set(key, url);
        try {
          // Borra versiones viejas del mismo asset antes de guardar la nueva.
          const stale = `${CACHE_PREFIX}${kind}:${id}:`;
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith(stale) && k !== key) localStorage.removeItem(k);
          }
          localStorage.setItem(key, url);
        } catch {
          /* cuota llena: nos quedamos solo con la caché en memoria */
        }
      }
      pending.delete(key);
      resolve(url);
    });
    void pump();
  });
  pending.set(key, promise);
  return promise;
}
