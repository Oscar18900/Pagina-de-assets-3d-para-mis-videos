import type * as THREE from 'three';

export type DetailLevel = 'ultra-low' | 'low' | 'medium';

export type LightingPresetId =
  | 'dark-studio'
  | 'sunset'
  | 'interior'
  | 'day'
  | 'chroma-green'
  | 'chroma-blue'
  | 'transparent';

export type AspectRatioId = '16:9' | '9:16' | '1:1' | 'free';

export interface ModelBuildOptions {
  detailLevel: DetailLevel;
}

export interface AssetMetadata {
  id: string;
  name: string;
  description: string;
  author?: string;
  tags?: string[];
  recommendedDurationSec?: number;
  hasFx?: boolean;
  defaultCamera?: {
    position: [number, number, number];
    target: [number, number, number];
    fov?: number;
  };
}

export interface ModelBuildResult {
  group: THREE.Group;
  fxGroup?: THREE.Group;
  rig: Record<string, THREE.Object3D>;
  metadata: AssetMetadata;
}

export interface ModelAssetDefinition {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  defaultAnimationId?: string;
  build: (options: ModelBuildOptions) => ModelBuildResult;
}

export interface AnimationControlOption {
  key: string;
  label: string;
  type: 'boolean' | 'number';
  defaultValue: boolean | number;
  min?: number;
  max?: number;
  step?: number;
}

export interface AnimationAssetDefinition {
  id: string;
  name: string;
  description: string;
  targetModelId: string;
  defaultDurationSec: number;
  controls?: AnimationControlOption[];
  update: (
    rig: Record<string, THREE.Object3D>,
    normalizedTime: number,
    options?: Record<string, unknown>
  ) => void;
}

export interface SceneObjectEntry {
  instanceId: string;
  name: string;
  assetId?: string;
  assetType?: 'model' | 'external-glb' | 'terrain' | 'prop';
  object: THREE.Object3D;
  removable?: boolean;
  rig?: Record<string, THREE.Object3D>;
  animationId?: string;
}

export interface SceneBuildOptions {
  detailLevel: DetailLevel;
}

export interface SceneBuildResult {
  worldGroup: THREE.Group;
  fxGroup: THREE.Group;
  objects: SceneObjectEntry[];
  update: (normalizedTime: number, options?: Record<string, unknown>) => void;
  metadata: AssetMetadata;
}

export interface SceneAssetDefinition {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  defaultLighting?: LightingPresetId;
  defaultDurationSec?: number;
  /** Controles propios de la escena (panel Animación); llegan a `update` como `options`. */
  controls?: AnimationControlOption[];
  build: (options: SceneBuildOptions) => SceneBuildResult;
}

export interface SavedSceneObjectTransform {
  instanceId: string;
  name: string;
  assetId?: string;
  assetType?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  visible?: boolean;
  animationId?: string;
}

export interface CameraBookmark {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface SavedSceneState {
  id: string;
  detailLevel: DetailLevel;
  lightingPreset: LightingPresetId;
  objects: SavedSceneObjectTransform[];
  cameraBookmarks: CameraBookmark[];
  updatedAt: string;
}

export type KeyframeEasing = 'linear' | 'ease-in-out' | 'hold';

export interface BoneKeyframe {
  id: string;
  time: number; // normalized [0..1]
  position: [number, number, number];
  rotation: [number, number, number]; // Euler XYZ in radians
  scale: [number, number, number];
  easing: KeyframeEasing;
}

export interface SkeletonKeyframeTrack {
  boneKey: string;
  label: string;
  keyframes: BoneKeyframe[];
}

export interface SavedKeyframeClip {
  id: string;
  durationSec: number;
  tracks: SkeletonKeyframeTrack[];
  updatedAt: string;
}
