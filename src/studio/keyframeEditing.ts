/**
 * Operaciones de edición del Dope Sheet sobre varios keyframes a la vez
 * (mover, borrar, interpolación, copiar/pegar). Todas son puras: reciben las
 * pistas y devuelven pistas nuevas, así el motor puede guardar el historial.
 */
import type { BoneKeyframe, KeyframeEasing, SkeletonKeyframeTrack } from '../assets/types';

/** Identificador de un keyframe dentro de la selección: "hueso|id". */
export type KeyframeRef = string;

export function keyframeRef(boneKey: string, keyframeId: string): KeyframeRef {
  return `${boneKey}|${keyframeId}`;
}

export function parseKeyframeRef(ref: KeyframeRef): { boneKey: string; keyframeId: string } {
  const sep = ref.indexOf('|');
  return { boneKey: ref.slice(0, sep), keyframeId: ref.slice(sep + 1) };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function roundTime(t: number): number {
  return Number(clamp01(t).toFixed(5));
}

function newKeyframeId(boneKey: string, time: number): string {
  return `kf_${boneKey}_${Math.round(time * 10000)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Limita el desplazamiento para que ningún keyframe seleccionado salga de [0, 1]. */
export function clampSelectionDelta(
  tracks: SkeletonKeyframeTrack[],
  selection: ReadonlySet<KeyframeRef>,
  delta: number
): number {
  let minT = Infinity;
  let maxT = -Infinity;
  for (const tr of tracks) {
    for (const k of tr.keyframes) {
      if (!selection.has(keyframeRef(tr.boneKey, k.id))) continue;
      minT = Math.min(minT, k.time);
      maxT = Math.max(maxT, k.time);
    }
  }
  if (minT === Infinity) return 0;
  return Math.min(1 - maxT, Math.max(-minT, delta));
}

/**
 * Mueve los keyframes seleccionados `delta` (tiempo normalizado). Si un keyframe
 * movido cae sobre uno no seleccionado del mismo hueso, lo reemplaza (como en AE).
 */
export function moveKeyframesBy(
  tracks: SkeletonKeyframeTrack[],
  selection: ReadonlySet<KeyframeRef>,
  delta: number,
  collisionTolerance = 1e-4
): SkeletonKeyframeTrack[] {
  return tracks.map((tr) => {
    let touched = false;
    const moved: BoneKeyframe[] = [];
    const rest: BoneKeyframe[] = [];
    for (const k of tr.keyframes) {
      if (selection.has(keyframeRef(tr.boneKey, k.id))) {
        touched = true;
        moved.push({ ...k, time: roundTime(k.time + delta) });
      } else {
        rest.push(k);
      }
    }
    if (!touched) return tr;
    const kept = rest.filter((k) => !moved.some((m) => Math.abs(m.time - k.time) <= collisionTolerance));
    return { ...tr, keyframes: [...kept, ...moved].sort((a, b) => a.time - b.time) };
  });
}

/** Borra los seleccionados. Cada hueso conserva al menos un keyframe (su pose). */
export function deleteKeyframes(
  tracks: SkeletonKeyframeTrack[],
  selection: ReadonlySet<KeyframeRef>
): SkeletonKeyframeTrack[] {
  return tracks.map((tr) => {
    const remaining = tr.keyframes.filter((k) => !selection.has(keyframeRef(tr.boneKey, k.id)));
    if (remaining.length === tr.keyframes.length) return tr;
    return { ...tr, keyframes: remaining.length > 0 ? remaining : [tr.keyframes[0]] };
  });
}

export function setKeyframesEasing(
  tracks: SkeletonKeyframeTrack[],
  selection: ReadonlySet<KeyframeRef>,
  easing: KeyframeEasing
): SkeletonKeyframeTrack[] {
  return tracks.map((tr) => {
    if (!tr.keyframes.some((k) => selection.has(keyframeRef(tr.boneKey, k.id)))) return tr;
    return {
      ...tr,
      keyframes: tr.keyframes.map((k) =>
        selection.has(keyframeRef(tr.boneKey, k.id)) ? { ...k, easing } : k
      ),
    };
  });
}

export interface CopiedKeyframe {
  boneKey: string;
  /** Distancia (tiempo normalizado) al primer keyframe copiado. */
  offset: number;
  keyframe: BoneKeyframe;
}

export function copyKeyframes(
  tracks: SkeletonKeyframeTrack[],
  selection: ReadonlySet<KeyframeRef>
): CopiedKeyframe[] {
  const picked: Array<{ boneKey: string; keyframe: BoneKeyframe }> = [];
  for (const tr of tracks) {
    for (const k of tr.keyframes) {
      if (selection.has(keyframeRef(tr.boneKey, k.id))) picked.push({ boneKey: tr.boneKey, keyframe: k });
    }
  }
  if (picked.length === 0) return [];
  const start = Math.min(...picked.map((p) => p.keyframe.time));
  return picked.map((p) => ({ boneKey: p.boneKey, offset: p.keyframe.time - start, keyframe: p.keyframe }));
}

/**
 * Pega los keyframes copiados empezando en `atTime`, en los mismos huesos.
 * Reemplaza keyframes existentes a menos de `tolerance`. Devuelve la nueva selección.
 */
export function pasteKeyframes(
  tracks: SkeletonKeyframeTrack[],
  copied: CopiedKeyframe[],
  atTime: number,
  tolerance: number
): { tracks: SkeletonKeyframeTrack[]; pasted: Set<KeyframeRef> } {
  const pasted = new Set<KeyframeRef>();
  const byBone = new Map<string, CopiedKeyframe[]>();
  for (const c of copied) {
    const list = byBone.get(c.boneKey) ?? [];
    list.push(c);
    byBone.set(c.boneKey, list);
  }

  const next = tracks.map((tr) => {
    const items = byBone.get(tr.boneKey);
    if (!items) return tr;
    let keyframes = [...tr.keyframes];
    for (const item of items) {
      const time = roundTime(atTime + item.offset);
      keyframes = keyframes.filter((k) => Math.abs(k.time - time) > tolerance);
      const id = newKeyframeId(tr.boneKey, time);
      keyframes.push({
        ...item.keyframe,
        id,
        time,
        position: [...item.keyframe.position],
        rotation: [...item.keyframe.rotation],
        scale: [...item.keyframe.scale],
      });
      pasted.add(keyframeRef(tr.boneKey, id));
    }
    return { ...tr, keyframes: keyframes.sort((a, b) => a.time - b.time) };
  });

  return { tracks: next, pasted };
}

/** Todos los keyframes de las pistas dadas (para "Seleccionar todo"). */
export function allKeyframeRefs(tracks: SkeletonKeyframeTrack[]): Set<KeyframeRef> {
  const refs = new Set<KeyframeRef>();
  for (const tr of tracks) for (const k of tr.keyframes) refs.add(keyframeRef(tr.boneKey, k.id));
  return refs;
}
