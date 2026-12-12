import * as THREE from 'three';
import type { BoneKeyframe, KeyframeEasing, SkeletonKeyframeTrack } from '../assets/types';

const BONE_LABELS: Record<string, string> = {
  bodyPivot: 'Cuerpo / Torso',
  pelvisPivot: 'Pelvis / Cadera',
  neckPivot: 'Cuello',
  headPivot: 'Cabeza',
  jawPivot: 'Mandíbula',
  ear_L: 'Oreja Izq.',
  ear_R: 'Oreja Der.',
  tailSeg_0: 'Cola Seg. 1',
  tailSeg_1: 'Cola Seg. 2',
  tailSeg_2: 'Cola Seg. 3',
  tailSeg_3: 'Cola Seg. 4',
  frontShoulder_L: 'Hombro Del. Izq.',
  frontElbow_L: 'Codo Del. Izq.',
  frontPaw_L: 'Pata Del. Izq.',
  frontShoulder_R: 'Hombro Del. Der.',
  frontElbow_R: 'Codo Del. Der.',
  frontPaw_R: 'Pata Del. Der.',
  rearHip_L: 'Cadera Tras. Izq.',
  rearKnee_L: 'Rodilla Tras. Izq.',
  rearHock_L: 'Tobillo Tras. Izq.',
  rearPaw_L: 'Pata Tras. Izq.',
  rearHip_R: 'Cadera Tras. Der.',
  rearKnee_R: 'Rodilla Tras. Der.',
  rearHock_R: 'Tobillo Tras. Der.',
  rearPaw_R: 'Pata Tras. Der.',
  canopyPivot: 'Copa del Árbol',
  trunk: 'Tronco',
};

export function getBoneFriendlyLabel(boneKey: string): string {
  return BONE_LABELS[boneKey] ?? boneKey;
}

function roundTuple3(x: number, y: number, z: number): [number, number, number] {
  return [
    Math.round(x * 10000) / 10000,
    Math.round(y * 10000) / 10000,
    Math.round(z * 10000) / 10000,
  ];
}

function tuplesDiffer(
  a: [number, number, number],
  b: [number, number, number],
  eps = 1e-3
): boolean {
  return (
    Math.abs(a[0] - b[0]) > eps ||
    Math.abs(a[1] - b[1]) > eps ||
    Math.abs(a[2] - b[2]) > eps
  );
}

function makeKeyframeId(boneKey: string, time: number): string {
  return `kf_${boneKey}_${Math.round(time * 10000)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Samples a procedural animation over [0, 1] into editable skeleton keyframe tracks.
 */
export function sampleProceduralToKeyframes(
  rig: Record<string, THREE.Object3D>,
  applyFrameFn: (normalizedTime: number) => void,
  sampleCount = 9
): SkeletonKeyframeTrack[] {
  const count = Math.max(2, sampleCount);
  const boneKeys = Object.keys(rig).filter((k) => k !== 'root');
  const sampledPerBone = new Map<string, BoneKeyframe[]>();

  for (const key of boneKeys) {
    sampledPerBone.set(key, []);
  }

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    applyFrameFn(t);

    for (const key of boneKeys) {
      const obj = rig[key];
      if (!obj) continue;
      sampledPerBone.get(key)!.push({
        id: makeKeyframeId(key, t),
        time: Number(t.toFixed(4)),
        position: roundTuple3(obj.position.x, obj.position.y, obj.position.z),
        rotation: roundTuple3(obj.rotation.x, obj.rotation.y, obj.rotation.z),
        scale: roundTuple3(obj.scale.x, obj.scale.y, obj.scale.z),
        easing: 'ease-in-out',
      });
    }
  }

  const tracks: SkeletonKeyframeTrack[] = [];
  for (const key of boneKeys) {
    const samples = sampledPerBone.get(key)!;
    if (samples.length === 0) continue;

    const first = samples[0];
    const isAnimated = samples.some(
      (s) =>
        tuplesDiffer(s.position, first.position) ||
        tuplesDiffer(s.rotation, first.rotation) ||
        tuplesDiffer(s.scale, first.scale)
    );

    tracks.push({
      boneKey: key,
      label: getBoneFriendlyLabel(key),
      keyframes: isAnimated ? samples : [first],
    });
  }

  return tracks;
}

/**
 * Builds baseline tracks (1 keyframe at t=0 per bone) from the rig's current pose.
 */
export function createBaselineTracksFromRig(
  rig: Record<string, THREE.Object3D>
): SkeletonKeyframeTrack[] {
  const boneKeys = Object.keys(rig).filter((k) => k !== 'root');
  return boneKeys.map((key) => {
    const obj = rig[key];
    return {
      boneKey: key,
      label: getBoneFriendlyLabel(key),
      keyframes: [
        {
          id: makeKeyframeId(key, 0),
          time: 0,
          position: roundTuple3(obj.position.x, obj.position.y, obj.position.z),
          rotation: roundTuple3(obj.rotation.x, obj.rotation.y, obj.rotation.z),
          scale: roundTuple3(obj.scale.x, obj.scale.y, obj.scale.z),
          easing: 'ease-in-out',
        },
      ],
    };
  });
}

function applyEasing(alpha: number, easing: KeyframeEasing): number {
  const u = THREE.MathUtils.clamp(alpha, 0, 1);
  if (easing === 'hold') return 0;
  if (easing === 'ease-in-out') {
    return u * u * (3 - 2 * u);
  }
  return u;
}

const _eulerA = new THREE.Euler();
const _eulerB = new THREE.Euler();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _quatOut = new THREE.Quaternion();

/**
 * Evaluates skeleton keyframe tracks onto `rig` at `normalizedTime` in [0, 1].
 */
export function evaluateKeyframeTracks(
  rig: Record<string, THREE.Object3D>,
  tracks: SkeletonKeyframeTrack[],
  normalizedTime: number
): void {
  const t = THREE.MathUtils.clamp(((normalizedTime % 1) + 1) % 1, 0, 1);

  for (const track of tracks) {
    const obj = rig[track.boneKey];
    if (!obj || track.keyframes.length === 0) continue;

    const kfs = track.keyframes;
    if (kfs.length === 1 || t <= kfs[0].time) {
      const k = kfs[0];
      obj.position.set(...k.position);
      obj.rotation.set(...k.rotation);
      obj.scale.set(...k.scale);
      continue;
    }

    const last = kfs[kfs.length - 1];
    if (t >= last.time) {
      obj.position.set(...last.position);
      obj.rotation.set(...last.rotation);
      obj.scale.set(...last.scale);
      continue;
    }

    // Find bracketing keyframes k0 <= t <= k1
    let k0 = kfs[0];
    let k1 = last;
    for (let i = 0; i < kfs.length - 1; i++) {
      if (t >= kfs[i].time && t <= kfs[i + 1].time) {
        k0 = kfs[i];
        k1 = kfs[i + 1];
        break;
      }
    }

    const span = Math.max(1e-6, k1.time - k0.time);
    const rawAlpha = (t - k0.time) / span;
    const u = applyEasing(rawAlpha, k0.easing);

    obj.position.set(
      THREE.MathUtils.lerp(k0.position[0], k1.position[0], u),
      THREE.MathUtils.lerp(k0.position[1], k1.position[1], u),
      THREE.MathUtils.lerp(k0.position[2], k1.position[2], u)
    );

    _eulerA.set(k0.rotation[0], k0.rotation[1], k0.rotation[2], 'XYZ');
    _eulerB.set(k1.rotation[0], k1.rotation[1], k1.rotation[2], 'XYZ');
    _quatA.setFromEuler(_eulerA);
    _quatB.setFromEuler(_eulerB);
    _quatOut.slerpQuaternions(_quatA, _quatB, u);
    obj.quaternion.copy(_quatOut);

    obj.scale.set(
      THREE.MathUtils.lerp(k0.scale[0], k1.scale[0], u),
      THREE.MathUtils.lerp(k0.scale[1], k1.scale[1], u),
      THREE.MathUtils.lerp(k0.scale[2], k1.scale[2], u)
    );
  }
}

export function upsertKeyframeAtTime(
  tracks: SkeletonKeyframeTrack[],
  boneKey: string,
  time: number,
  obj: THREE.Object3D,
  easing: KeyframeEasing = 'ease-in-out',
  snapThreshold = 0.015
): SkeletonKeyframeTrack[] {
  const clampedTime = Number(THREE.MathUtils.clamp(time, 0, 1).toFixed(4));
  const pos = roundTuple3(obj.position.x, obj.position.y, obj.position.z);
  const rot = roundTuple3(obj.rotation.x, obj.rotation.y, obj.rotation.z);
  const scl = roundTuple3(obj.scale.x, obj.scale.y, obj.scale.z);

  const existingIdx = tracks.findIndex((tr) => tr.boneKey === boneKey);
  if (existingIdx === -1) {
    return [
      ...tracks,
      {
        boneKey,
        label: getBoneFriendlyLabel(boneKey),
        keyframes: [
          {
            id: makeKeyframeId(boneKey, clampedTime),
            time: clampedTime,
            position: pos,
            rotation: rot,
            scale: scl,
            easing,
          },
        ],
      },
    ];
  }

  return tracks.map((tr, idx) => {
    if (idx !== existingIdx) return tr;
    const nearIdx = tr.keyframes.findIndex((k) => Math.abs(k.time - clampedTime) <= snapThreshold);
    let nextKfs: BoneKeyframe[];
    if (nearIdx >= 0) {
      nextKfs = tr.keyframes.map((k, ki) =>
        ki === nearIdx
          ? { ...k, position: pos, rotation: rot, scale: scl }
          : k
      );
    } else {
      nextKfs = [
        ...tr.keyframes,
        {
          id: makeKeyframeId(boneKey, clampedTime),
          time: clampedTime,
          position: pos,
          rotation: rot,
          scale: scl,
          easing,
        },
      ].sort((a, b) => a.time - b.time);
    }
    return { ...tr, keyframes: nextKfs };
  });
}

export function moveKeyframe(
  tracks: SkeletonKeyframeTrack[],
  boneKey: string,
  keyframeId: string,
  newTime: number
): SkeletonKeyframeTrack[] {
  const clamped = Number(THREE.MathUtils.clamp(newTime, 0, 1).toFixed(4));
  return tracks.map((tr) => {
    if (tr.boneKey !== boneKey) return tr;
    const nextKfs = tr.keyframes
      .map((k) => (k.id === keyframeId ? { ...k, time: clamped } : k))
      .sort((a, b) => a.time - b.time);
    return { ...tr, keyframes: nextKfs };
  });
}

export function deleteKeyframe(
  tracks: SkeletonKeyframeTrack[],
  boneKey: string,
  keyframeId: string
): SkeletonKeyframeTrack[] {
  return tracks.map((tr) => {
    if (tr.boneKey !== boneKey) return tr;
    if (tr.keyframes.length <= 1) return tr; // Keep at least 1 pose keyframe
    return { ...tr, keyframes: tr.keyframes.filter((k) => k.id !== keyframeId) };
  });
}

export function setKeyframeEasing(
  tracks: SkeletonKeyframeTrack[],
  boneKey: string,
  keyframeId: string,
  easing: KeyframeEasing
): SkeletonKeyframeTrack[] {
  return tracks.map((tr) => {
    if (tr.boneKey !== boneKey) return tr;
    return {
      ...tr,
      keyframes: tr.keyframes.map((k) => (k.id === keyframeId ? { ...k, easing } : k)),
    };
  });
}
