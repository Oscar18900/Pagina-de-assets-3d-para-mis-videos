import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getAnimationById,
  getAnimationsForModel,
  getModelById,
  getSceneById,
} from '../assets/registry';
import type {
  AspectRatioId,
  CameraBookmark,
  DetailLevel,
  KeyframeEasing,
  LightingPresetId,
  SavedKeyframeClip,
  SavedSceneObjectTransform,
  SavedSceneState,
  SceneObjectEntry,
  SkeletonKeyframeTrack,
} from '../assets/types';
import type { AssetKind } from '../types/project';
import {
  fetchKeyframeClip,
  fetchSceneState,
  saveKeyframeClip,
  saveSceneState,
} from './apiClient';
import {
  createBaselineTracksFromRig,
  deleteKeyframe as deleteKeyframeFromTracks,
  evaluateKeyframeTracks,
  moveKeyframe as moveKeyframeInTracks,
  sampleProceduralToKeyframes,
  setKeyframeEasing as setKeyframeEasingInTracks,
  upsertKeyframeAtTime,
} from './keyframeTrackSystem';
import { applyLightingPreset, type StudioLightsRig } from './lightingPresets';

export type TransformMode = 'translate' | 'rotate' | 'scale';
export type AnimationMode = 'procedural' | 'keyframes';
export type CameraNavMode = 'orbit' | 'first-person';
/**
 * Cómo se sombrea la geometría en el viewport (y en lo que se exporta):
 * - original: lo que decidió cada asset (flatShading o no).
 * - flat: todo facetado (look low-poly).
 * - smooth: normales suavizadas por ángulo (las aristas de más de 60° siguen duras).
 */
export type ShadingMode = 'original' | 'flat' | 'smooth';

/** Ángulo a partir del cual una arista se mantiene dura en el modo "Suave". */
const SMOOTH_CREASE_ANGLE = Math.PI / 3;

export interface BoneTransformReadout {
  boneKey: string;
  position: [number, number, number];
  rotationDeg: [number, number, number];
}

export interface StudioTelemetry {
  triangles: number;
  drawCalls: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  fov: number;
  hasFx: boolean;
  hasFog: boolean;
}

export interface LoadedTargetSpec {
  kind: AssetKind;
  id: string;
  sceneStateId?: string;
}

export interface StudioEngineCallbacks {
  onTelemetry?: (t: StudioTelemetry) => void;
  onTimeUpdate?: (normalizedTime: number) => void;
  onObjectsChanged?: (objects: SceneObjectEntry[]) => void;
  onSelectionChanged?: (selectedInstanceId: string | null) => void;
  onPlayStateChanged?: (playing: boolean) => void;
  onLoaded?: (info: {
    name: string;
    durationSec: number;
    animationId: string | null;
    /** true si hay algo que animar: un rig, una animación, una escena animada o un .glb con clips. */
    canAnimate: boolean;
  }) => void;
  onAnimationModeChanged?: (mode: AnimationMode) => void;
  onKeyframeTracksChanged?: (tracks: SkeletonKeyframeTrack[]) => void;
  onBoneSelected?: (boneKey: string | null, readout: BoneTransformReadout | null) => void;
  onBoneTransformChanged?: (readout: BoneTransformReadout) => void;
  onTransformModeChanged?: (mode: TransformMode) => void;
  onCameraNavModeChanged?: (mode: CameraNavMode) => void;
  onAnimationEnabledChanged?: (enabled: boolean) => void;
  onKeyframeHistoryChanged?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  onDurationChanged?: (durationSec: number) => void;
}

export interface ExportHookOptions {
  format: 'glb' | 'png-sequence' | 'fx-pass' | 'video';
  fps?: number;
  durationSec?: number;
  resolution?: '720p' | '1080p';
  holdout?: boolean;
  aspectRatio?: '16:9' | '9:16' | '1:1' | 'free';
}

export interface GlobalStudioApi {
  ready: boolean;
  setFrame: (normalizedTime: number) => void;
  setDetailLevel: (level: DetailLevel) => void;
  setCamera: (pos: [number, number, number], target: [number, number, number], fov?: number) => void;
  setLighting: (preset: LightingPresetId) => void;
  getTelemetry: () => StudioTelemetry;
  inspectAsset: (kind: AssetKind, id: string) => Record<string, unknown>;
  exportAsset?: (options: ExportHookOptions) => Promise<{
    filename: string;
    mimeType: string;
    dataBase64: string;
  }>;
}

declare global {
  interface Window {
    __STUDIO_API__?: GlobalStudioApi;
  }
}

export class StudioEngine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  public readonly transformControls: TransformControls;
  public readonly worldGroup: THREE.Group;
  public readonly fxGroup: THREE.Group;
  public readonly skeletonHelperGroup: THREE.Group;
  public readonly lightsRig: StudioLightsRig;

  private container: HTMLElement;
  private callbacks: StudioEngineCallbacks;
  private target: LoadedTargetSpec | null = null;
  // El nivel de detalle es solo una opción: por defecto se ve todo el detalle que trae el asset.
  private detailLevel: DetailLevel = 'medium';
  private shadingMode: ShadingMode = 'original';
  // original -> suavizada y suavizada -> original (también sirve para objetos clonados).
  private smoothGeometryCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private smoothToOriginalGeometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private lightingPreset: LightingPresetId = 'dark-studio';
  private objects: SceneObjectEntry[] = [];
  private selectedInstanceId: string | null = null;
  private cameraBookmarks: CameraBookmark[] = [];

  private sceneUpdater: ((t: number, opts?: Record<string, unknown>) => void) | null = null;
  private singleModelRig: Record<string, THREE.Object3D> | null = null;
  private activeAnimationId: string | null = null;
  private animationOptions: Record<string, unknown> = {};
  private externalMixers: THREE.AnimationMixer[] = [];
  private durationSec = 3.2;
  /** true si la duración viene de un clip guardado o la cambió el usuario: no se pisa al reconstruir. */
  private durationFromUser = false;

  private animationMode: AnimationMode = 'procedural';
  private keyframeTracks: SkeletonKeyframeTrack[] = [];
  // Historial de edición de keyframes (Ctrl+Z / Ctrl+Shift+Z). Las pistas son inmutables,
  // así que basta con guardar referencias.
  private keyframeUndo: SkeletonKeyframeTrack[][] = [];
  private keyframeRedo: SkeletonKeyframeTrack[][] = [];
  private selectedBoneKey: string | null = null;
  private autoKey = true;
  private showSkeleton = false;
  private skeletonJointMeshes = new Map<string, THREE.Mesh>();
  private skeletonLines: THREE.LineSegments | null = null;
  private boneChangedDuringDrag = false;

  /**
   * Modo "Ver": la animación se apaga y el asset queda quieto (modelos en su pose de
   * reposo, escenas en el primer cuadro). Lo exportado también sale estático.
   */
  private animationEnabled = true;
  private restPoses = new WeakMap<
    THREE.Object3D,
    { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }
  >();

  private playing = true;
  private playbackSpeed = 1;
  private normalizedTime = 0;
  private lastTimestamp = 0;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver;
  private pressedKeys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  private cameraNavMode: CameraNavMode = 'orbit';
  private fpsSpeed = 4.5;
  private fpsYaw = 0;
  private fpsPitch = 0;
  private fpsLooking = false;
  private fpsLastPointer = { x: 0, y: 0 };
  private fpsVelocity = new THREE.Vector3();
  private fpsTargetDist = 3.0;

  constructor(container: HTMLElement, callbacks: StudioEngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.worldGroup = new THREE.Group();
    this.worldGroup.name = 'worldGroup';
    this.fxGroup = new THREE.Group();
    this.fxGroup.name = 'fxGroup';
    this.skeletonHelperGroup = new THREE.Group();
    this.skeletonHelperGroup.name = 'skeletonHelperGroup';
    this.skeletonHelperGroup.visible = false;
    this.scene.add(this.worldGroup);
    this.scene.add(this.fxGroup);
    this.scene.add(this.skeletonHelperGroup);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    this.camera.position.set(4, 2.2, 5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.7, 0);

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.addEventListener('dragging-changed', (event) => {
      if (event.value) {
        this.fpsLooking = false;
      }
      this.controls.enabled = this.cameraNavMode === 'orbit' && !event.value;
      if (!event.value && this.boneChangedDuringDrag && this.selectedBoneKey) {
        this.boneChangedDuringDrag = false;
        if (this.autoKey && this.animationMode === 'keyframes') {
          this.upsertBoneKeyframe(this.selectedBoneKey);
        }
      }
    });
    this.transformControls.addEventListener('objectChange', () => {
      if (this.selectedBoneKey) {
        this.boneChangedDuringDrag = true;
        this.worldGroup.updateMatrixWorld(true);
        this.updateSkeletonOverlay();
        const readout = this.getBoneReadout(this.selectedBoneKey);
        if (readout) {
          this.callbacks.onBoneTransformChanged?.(readout);
        }
      }
    });
    this.scene.add(this.transformControls.getHelper());

    // Studio lights & reference floor
    const hemiLight = new THREE.HemisphereLight(0xc2d4f0, 0x20242c, 0.9);
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.0);
    keyLight.position.set(5, 8, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 35;
    const d = 10;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;

    const rimLight = new THREE.DirectionalLight(0x6fa8ff, 1.0);
    rimLight.position.set(-5, 4, -6);

    const floorGeo = new THREE.CircleGeometry(14, 24);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x1b1e27,
      roughness: 0.95,
      flatShading: true,
    });
    const studioFloor = new THREE.Mesh(floorGeo, floorMat);
    studioFloor.name = 'studioFloor';
    studioFloor.receiveShadow = true;
    studioFloor.position.y = -0.002;

    const studioGrid = new THREE.GridHelper(16, 16, 0x3b4252, 0x242834);
    studioGrid.position.y = 0.001;

    this.scene.add(hemiLight, keyLight, rimLight, studioFloor, studioGrid);
    this.lightsRig = { hemiLight, keyLight, rimLight, studioFloor, studioGrid };

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.bindEvents();
    this.installGlobalApi();
    this.startLoop();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private onContextMenu = (e: MouseEvent) => {
    if (this.cameraNavMode === 'first-person') {
      e.preventDefault();
    }
  };

  private onWindowBlur = () => {
    this.pressedKeys.clear();
    this.fpsLooking = false;
    this.fpsVelocity.set(0, 0, 0);
  };

  private onPointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    if (this.cameraNavMode === 'first-person' && !this.transformControls.dragging) {
      this.fpsLooking = true;
      this.fpsLastPointer = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.fpsLooking || this.cameraNavMode !== 'first-person' || this.transformControls.dragging) {
      return;
    }
    const dx = e.clientX - this.fpsLastPointer.x;
    const dy = e.clientY - this.fpsLastPointer.y;
    this.fpsLastPointer = { x: e.clientX, y: e.clientY };

    const sensitivity = 0.0032;
    this.fpsYaw -= dx * sensitivity;
    this.fpsPitch = THREE.MathUtils.clamp(this.fpsPitch - dy * sensitivity, -1.48, 1.48);

    const euler = new THREE.Euler(this.fpsPitch, this.fpsYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
    this.syncControlsTargetFromCamera();
  };

  private onWindowPointerUp = () => {
    this.fpsLooking = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.cameraNavMode !== 'first-person') return;
    e.preventDefault();
    const step = -Math.sign(e.deltaY) * (this.fpsSpeed * 0.16);
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.camera.position.addScaledVector(forward, step);
    this.controls.target.addScaledVector(forward, step);
  };

  private onPointerUp = (e: PointerEvent) => {
    this.fpsLooking = false;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return; // Was dragging orbit/transform/fps look
    if (this.transformControls.dragging) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // Check skeleton joints first when skeleton overlay is visible
    if (this.showSkeleton && this.skeletonHelperGroup.visible) {
      const jointMeshes = Array.from(this.skeletonJointMeshes.values());
      const jointHits = this.raycaster.intersectObjects(jointMeshes, false);
      if (jointHits.length > 0) {
        const boneKey = jointHits[0].object.userData.boneKey as string | undefined;
        if (boneKey) {
          this.selectBone(boneKey);
          return;
        }
      }
    }

    const hits = this.raycaster.intersectObjects(this.worldGroup.children, true);
    if (hits.length === 0) {
      this.selectObject(null);
      return;
    }

    // Walk up hierarchy to find matching SceneObjectEntry
    let hitObj: THREE.Object3D | null = hits[0].object;
    while (hitObj && hitObj !== this.worldGroup) {
      const match = this.objects.find((o) => o.object === hitObj);
      if (match) {
        this.selectObject(match.instanceId);
        return;
      }
      hitObj = hitObj.parent;
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const key = e.key.toLowerCase();
    this.pressedKeys.add(key);

    if (e.code === 'Space') {
      e.preventDefault();
      this.setPlaying(!this.playing);
    } else if (key === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      this.setCameraNavMode(this.cameraNavMode === 'orbit' ? 'first-person' : 'orbit');
    } else if (key === '1') {
      this.setTransformMode('translate');
    } else if (key === '2') {
      this.setTransformMode('rotate');
    } else if (key === '3') {
      this.setTransformMode('scale');
    } else if (key === 'w' && !e.shiftKey && this.cameraNavMode === 'orbit') {
      this.setTransformMode('translate');
    } else if (key === 'e' && !e.shiftKey && this.cameraNavMode === 'orbit') {
      this.setTransformMode('rotate');
    } else if (key === 'r' && !e.shiftKey && this.cameraNavMode === 'orbit') {
      this.setTransformMode('scale');
    } else if (key === 'escape') {
      this.selectObject(null);
    } else if ((key === 'delete' || key === 'backspace') && this.selectedInstanceId) {
      this.deleteSelectedObject();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.pressedKeys.delete(e.key.toLowerCase());
  };

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public async loadTarget(target: LoadedTargetSpec, detailLevel?: DetailLevel): Promise<void> {
    this.target = target;
    if (detailLevel) this.detailLevel = detailLevel;

    // Check if there is saved state on disk for this scene
    const stateKey = target.sceneStateId ?? (target.kind === 'scene' ? target.id : null);
    const savedState = stateKey ? await fetchSceneState(stateKey).catch(() => null) : null;

    if (savedState) {
      this.detailLevel = savedState.detailLevel;
      this.lightingPreset = savedState.lightingPreset;
      this.cameraBookmarks = savedState.cameraBookmarks ?? [];
    }

    // Load saved skeleton keyframe clip if present
    const clipKey = this.getKeyframeClipKey();
    const savedClip = clipKey ? await fetchKeyframeClip(clipKey).catch(() => null) : null;
    this.durationFromUser = false;
    if (savedClip && Array.isArray(savedClip.tracks) && savedClip.tracks.length > 0) {
      this.keyframeTracks = savedClip.tracks;
      if (savedClip.durationSec > 0) {
        this.durationSec = savedClip.durationSec;
        this.durationFromUser = true;
      }
      this.animationMode = 'keyframes';
    } else {
      this.keyframeTracks = [];
      this.animationMode = 'procedural';
    }
    this.keyframeUndo = [];
    this.keyframeRedo = [];
    this.emitKeyframeHistory();

    this.rebuildActiveTarget(savedState);
  }

  private getKeyframeClipKey(): string | null {
    if (!this.target) return null;
    return this.target.sceneStateId ?? `${this.target.kind}_${this.target.id}`;
  }

  private clearGroups(): void {
    this.transformControls.detach();
    this.selectedInstanceId = null;
    this.selectedBoneKey = null;
    this.callbacks.onSelectionChanged?.(null);
    this.callbacks.onBoneSelected?.(null, null);
    this.worldGroup.clear();
    this.fxGroup.clear();
    this.skeletonHelperGroup.clear();
    this.skeletonJointMeshes.clear();
    this.skeletonLines = null;
    this.objects = [];
    this.sceneUpdater = null;
    this.singleModelRig = null;
    this.externalMixers = [];
  }

  private rebuildActiveTarget(savedState: SavedSceneState | null = null): void {
    if (!this.target) return;

    // Preserve current transforms if rebuilding due to detailLevel change
    const preservedTransforms = savedState
      ? savedState.objects
      : this.captureCurrentObjectTransforms();

    this.clearGroups();

    let displayName = this.target.id;

    if (this.target.kind === 'scene') {
      const sceneDef = getSceneById(this.target.id);
      if (sceneDef) {
        const built = sceneDef.build({ detailLevel: this.detailLevel });
        displayName = sceneDef.name;
        if (!this.durationFromUser) {
          this.durationSec = built.metadata.recommendedDurationSec ?? sceneDef.defaultDurationSec ?? 3.2;
        }

        // Transfer children cleanly into engine's persistent worldGroup & fxGroup
        while (built.worldGroup.children.length > 0) {
          this.worldGroup.add(built.worldGroup.children[0]);
        }
        while (built.fxGroup.children.length > 0) {
          this.fxGroup.add(built.fxGroup.children[0]);
        }
        this.objects = [...built.objects];
        this.sceneUpdater = built.update;

        if (!savedState && built.metadata.defaultCamera) {
          this.setCamera(
            built.metadata.defaultCamera.position,
            built.metadata.defaultCamera.target,
            built.metadata.defaultCamera.fov
          );
        }
        if (!savedState && sceneDef.defaultLighting) {
          this.lightingPreset = sceneDef.defaultLighting;
        }
      }
    } else if (this.target.kind === 'model' || this.target.kind === 'animation') {
      let modelId = this.target.id;
      let animId: string | null = null;

      if (this.target.kind === 'animation') {
        const animDef = getAnimationById(this.target.id);
        if (animDef) {
          modelId = animDef.targetModelId;
          animId = animDef.id;
          if (!this.durationFromUser) this.durationSec = animDef.defaultDurationSec;
        }
      }

      const modelDef = getModelById(modelId);
      if (modelDef) {
        const built = modelDef.build({ detailLevel: this.detailLevel });
        displayName = modelDef.name;
        this.worldGroup.add(built.group);
        if (built.fxGroup) {
          this.fxGroup.add(built.fxGroup);
        }
        this.singleModelRig = built.rig;

        if (!animId) {
          animId = modelDef.defaultAnimationId ?? getAnimationsForModel(modelId)[0]?.id ?? null;
        }
        this.activeAnimationId = animId;
        const animDef = animId ? getAnimationById(animId) : undefined;
        if (animDef && !this.durationFromUser) {
          this.durationSec = animDef.defaultDurationSec;
        }

        this.objects = [
          {
            instanceId: modelDef.id,
            name: modelDef.name,
            assetId: modelDef.id,
            assetType: 'model',
            object: built.group,
            rig: built.rig,
            animationId: animId ?? undefined,
            removable: false,
          },
        ];

        if (!savedState && built.metadata.defaultCamera) {
          this.setCamera(
            built.metadata.defaultCamera.position,
            built.metadata.defaultCamera.target,
            built.metadata.defaultCamera.fov
          );
        }
      }
    }

    // Re-apply saved or preserved transforms & added library objects
    if (preservedTransforms.length > 0) {
      this.applySavedObjectTransforms(preservedTransforms);
    }

    this.captureRestPoses();
    this.applyShading(this.worldGroup);
    this.applyLighting();
    this.buildSkeletonOverlay();
    this.applyFrame(this.normalizedTime);

    // Initialize baseline keyframe tracks if rig exists and none loaded yet
    const rig = this.getActiveRig();
    if (rig && this.keyframeTracks.length === 0) {
      this.keyframeTracks = createBaselineTracksFromRig(rig);
    }

    this.callbacks.onObjectsChanged?.([...this.objects]);
    this.callbacks.onAnimationModeChanged?.(this.animationMode);
    this.callbacks.onKeyframeTracksChanged?.([...this.keyframeTracks]);
    this.callbacks.onLoaded?.({
      name: displayName,
      durationSec: this.durationSec,
      animationId: this.activeAnimationId,
      canAnimate: this.canAnimate(),
    });
    this.emitTelemetry();
  }

  /** ¿Tiene sentido el modo "Animar" para lo que está cargado? */
  public canAnimate(): boolean {
    const rig = this.getActiveRig();
    const hasRig = Boolean(rig && Object.keys(rig).some((k) => k !== 'root'));
    return (
      hasRig ||
      this.activeAnimationId !== null ||
      this.sceneUpdater !== null ||
      this.externalMixers.length > 0
    );
  }

  /** Guarda la pose de construcción de cada hueso (solo los que aún no la tienen). */
  private captureRestPoses(): void {
    const rigs = [this.singleModelRig, ...this.objects.map((o) => o.rig)];
    for (const rig of rigs) {
      if (!rig) continue;
      for (const bone of Object.values(rig)) {
        if (this.restPoses.has(bone)) continue;
        this.restPoses.set(bone, {
          position: bone.position.clone(),
          quaternion: bone.quaternion.clone(),
          scale: bone.scale.clone(),
        });
      }
    }
  }

  /** Devuelve los huesos a su pose de reposo sin tocar la posición de los objetos en la escena. */
  private restoreRestPoses(): void {
    const sceneObjects = new Set(this.objects.map((o) => o.object));
    const rigs = [this.singleModelRig, ...this.objects.map((o) => o.rig)];
    for (const rig of rigs) {
      if (!rig) continue;
      for (const bone of Object.values(rig)) {
        if (sceneObjects.has(bone)) continue;
        const rest = this.restPoses.get(bone);
        if (!rest) continue;
        bone.position.copy(rest.position);
        bone.quaternion.copy(rest.quaternion);
        bone.scale.copy(rest.scale);
      }
    }
  }

  public isAnimationEnabled(): boolean {
    return this.animationEnabled;
  }

  /** Cambia entre "Ver" (false: quieto) y "Animar" (true). */
  public setAnimationEnabled(enabled: boolean): void {
    if (this.animationEnabled === enabled) return;
    this.animationEnabled = enabled;
    if (!enabled) {
      this.setPlaying(false);
      if (this.selectedBoneKey) this.selectBone(null);
      this.setShowSkeleton(false);
    }
    this.applyFrame(enabled ? this.normalizedTime : 0);
    this.callbacks.onTimeUpdate?.(this.normalizedTime);
    this.callbacks.onAnimationEnabledChanged?.(enabled);
  }

  private captureCurrentObjectTransforms(): SavedSceneObjectTransform[] {
    return this.objects.map((o) => ({
      instanceId: o.instanceId,
      name: o.name,
      assetId: o.assetId,
      assetType: o.assetType,
      position: [o.object.position.x, o.object.position.y, o.object.position.z],
      rotation: [o.object.rotation.x, o.object.rotation.y, o.object.rotation.z],
      scale: [o.object.scale.x, o.object.scale.y, o.object.scale.z],
      visible: o.object.visible,
      animationId: o.animationId,
    }));
  }

  private applySavedObjectTransforms(saved: SavedSceneObjectTransform[]): void {
    const savedMap = new Map(saved.map((s) => [s.instanceId, s]));
    const existingIds = new Set(this.objects.map((o) => o.instanceId));

    // Remove built-in removable objects that were deleted in saved state (only if saved list is non-empty)
    if (saved.length > 0) {
      this.objects = this.objects.filter((obj) => {
        if (!obj.removable) return true;
        if (savedMap.has(obj.instanceId)) return true;
        this.worldGroup.remove(obj.object);
        return false;
      });
    }

    for (const obj of this.objects) {
      const tr = savedMap.get(obj.instanceId);
      if (tr) {
        obj.object.position.set(...tr.position);
        obj.object.rotation.set(...tr.rotation);
        obj.object.scale.set(...tr.scale);
        if (typeof tr.visible === 'boolean') obj.object.visible = tr.visible;
      }
    }

    // Instantiate any user-added library models present in saved state
    for (const tr of saved) {
      if (!existingIds.has(tr.instanceId) && tr.assetId) {
        const modelDef = getModelById(tr.assetId);
        if (modelDef) {
          const built = modelDef.build({ detailLevel: this.detailLevel });
          built.group.position.set(...tr.position);
          built.group.rotation.set(...tr.rotation);
          built.group.scale.set(...tr.scale);
          this.worldGroup.add(built.group);
          this.objects.push({
            instanceId: tr.instanceId,
            name: tr.name,
            assetId: tr.assetId,
            assetType: 'model',
            object: built.group,
            rig: built.rig,
            animationId: tr.animationId,
            removable: true,
          });
        }
      }
    }
  }

  public addModelObject(modelId: string): SceneObjectEntry | null {
    const modelDef = getModelById(modelId);
    if (!modelDef) return null;

    const built = modelDef.build({ detailLevel: this.detailLevel });
    const count = this.objects.filter((o) => o.assetId === modelId).length + 1;
    const instanceId = `${modelId}-${Date.now().toString().slice(-4)}-${count}`;
    built.group.name = instanceId;
    built.group.position.set((Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 2.2);

    this.worldGroup.add(built.group);
    this.applyShading(built.group);
    if (built.fxGroup) {
      this.fxGroup.add(built.fxGroup);
    }

    const entry: SceneObjectEntry = {
      instanceId,
      name: `${modelDef.name} #${count}`,
      assetId: modelId,
      assetType: 'model',
      object: built.group,
      rig: built.rig,
      animationId: modelDef.defaultAnimationId,
      removable: true,
    };

    this.objects.push(entry);
    this.captureRestPoses();
    this.selectObject(instanceId);
    this.callbacks.onObjectsChanged?.([...this.objects]);
    this.emitTelemetry();
    return entry;
  }

  public addExternalObject(
    name: string,
    object: THREE.Object3D,
    clips: THREE.AnimationClip[] = []
  ): SceneObjectEntry {
    const instanceId = `glb-${Date.now().toString().slice(-5)}`;
    object.name = instanceId;
    this.worldGroup.add(object);
    this.applyShading(object);

    if (clips.length > 0) {
      const mixer = new THREE.AnimationMixer(object);
      const action = mixer.clipAction(clips[0]);
      action.play();
      this.externalMixers.push(mixer);
    }

    const entry: SceneObjectEntry = {
      instanceId,
      name,
      assetType: 'external-glb',
      object,
      removable: true,
    };
    this.objects.push(entry);
    this.selectObject(instanceId);
    this.callbacks.onObjectsChanged?.([...this.objects]);
    this.emitTelemetry();
    return entry;
  }

  public selectObject(instanceId: string | null): void {
    this.selectedInstanceId = instanceId;
    if (instanceId !== null && this.selectedBoneKey !== null) {
      this.selectedBoneKey = null;
      this.callbacks.onBoneSelected?.(null, null);
    }
    if (!instanceId) {
      if (!this.selectedBoneKey) {
        this.transformControls.detach();
      }
    } else {
      const entry = this.objects.find((o) => o.instanceId === instanceId);
      if (entry) {
        this.transformControls.attach(entry.object);
      } else {
        this.transformControls.detach();
      }
    }
    this.callbacks.onSelectionChanged?.(this.selectedInstanceId);
    this.updateSkeletonOverlay();
  }

  public duplicateSelectedObject(): void {
    if (!this.selectedInstanceId) return;
    const src = this.objects.find((o) => o.instanceId === this.selectedInstanceId);
    if (!src) return;

    if (src.assetId) {
      const modelDef = getModelById(src.assetId);
      if (modelDef) {
        const built = modelDef.build({ detailLevel: this.detailLevel });
        const instanceId = `${src.assetId}-copy-${Date.now().toString().slice(-4)}`;
        built.group.name = instanceId;
        built.group.position.copy(src.object.position).add(new THREE.Vector3(0.8, 0, 0.4));
        built.group.rotation.copy(src.object.rotation);
        built.group.scale.copy(src.object.scale);
        this.worldGroup.add(built.group);
        this.applyShading(built.group);

        const copyEntry: SceneObjectEntry = {
          instanceId,
          name: `${src.name} (Copia)`,
          assetId: src.assetId,
          assetType: 'model',
          object: built.group,
          rig: built.rig,
          animationId: src.animationId,
          removable: true,
        };
        this.objects.push(copyEntry);
        this.captureRestPoses();
        this.selectObject(instanceId);
        this.callbacks.onObjectsChanged?.([...this.objects]);
        this.emitTelemetry();
        return;
      }
    }

    const cloned = src.object.clone(true);
    const instanceId = `${src.instanceId}-copy-${Date.now().toString().slice(-4)}`;
    cloned.name = instanceId;
    cloned.position.add(new THREE.Vector3(0.8, 0, 0.4));
    this.worldGroup.add(cloned);
    this.applyShading(cloned);
    this.objects.push({
      instanceId,
      name: `${src.name} (Copia)`,
      assetType: src.assetType ?? 'prop',
      object: cloned,
      removable: true,
    });
    this.selectObject(instanceId);
    this.callbacks.onObjectsChanged?.([...this.objects]);
    this.emitTelemetry();
  }

  public deleteSelectedObject(): void {
    if (!this.selectedInstanceId) return;
    const idx = this.objects.findIndex((o) => o.instanceId === this.selectedInstanceId);
    if (idx === -1) return;
    const entry = this.objects[idx];
    if (entry.removable === false) return;

    this.transformControls.detach();
    this.worldGroup.remove(entry.object);
    this.objects.splice(idx, 1);
    this.selectedInstanceId = null;
    this.callbacks.onSelectionChanged?.(null);
    this.callbacks.onObjectsChanged?.([...this.objects]);
    this.emitTelemetry();
  }

  public setTransformMode(mode: TransformMode): void {
    this.transformControls.setMode(mode);
    this.callbacks.onTransformModeChanged?.(mode);
  }

  public setDetailLevel(level: DetailLevel): void {
    if (this.detailLevel === level) return;
    this.detailLevel = level;
    this.rebuildActiveTarget(null);
  }

  public getDetailLevel(): DetailLevel {
    return this.detailLevel;
  }

  public getShadingMode(): ShadingMode {
    return this.shadingMode;
  }

  public setShadingMode(mode: ShadingMode): void {
    if (this.shadingMode === mode) return;
    this.shadingMode = mode;
    this.applyShading(this.worldGroup);
    this.emitTelemetry();
  }

  /**
   * Aplica el modo de sombreado a un subárbol. Guarda la geometría y el flatShading
   * originales para poder volver a "Original" sin reconstruir el asset.
   */
  private applyShading(root: THREE.Object3D): void {
    const mode = this.shadingMode;
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.isSkeletonHelper) return;

      // Geometría: en "Suave" se usan normales por ángulo de pliegue (no se tocan mallas con skin/morphs).
      const canSmoothGeometry =
        !(mesh as THREE.SkinnedMesh).isSkinnedMesh && !mesh.morphTargetInfluences;
      const current = mesh.geometry;
      const original = this.smoothToOriginalGeometry.get(current) ?? current;
      if (mode === 'smooth' && canSmoothGeometry) {
        let smooth = this.smoothGeometryCache.get(original);
        if (!smooth) {
          smooth = toCreasedNormals(original, SMOOTH_CREASE_ANGLE);
          this.smoothGeometryCache.set(original, smooth);
          this.smoothToOriginalGeometry.set(smooth, original);
        }
        mesh.geometry = smooth;
      } else if (original !== current) {
        mesh.geometry = original;
      }

      // Materiales: forzar o restaurar flatShading.
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material || !('flatShading' in material)) continue;
        const mat = material as THREE.MeshStandardMaterial;
        if (mat.userData.originalFlatShading === undefined) {
          mat.userData.originalFlatShading = mat.flatShading;
        }
        const next =
          mode === 'flat' ? true : mode === 'smooth' ? false : Boolean(mat.userData.originalFlatShading);
        if (mat.flatShading !== next) {
          mat.flatShading = next;
          mat.needsUpdate = true;
        }
      }
    });
  }

  public setLightingPreset(preset: LightingPresetId): void {
    this.lightingPreset = preset;
    this.applyLighting();
    this.emitTelemetry();
  }

  public getLightingPreset(): LightingPresetId {
    return this.lightingPreset;
  }

  private applyLighting(): void {
    const isSingleModel = this.target?.kind !== 'scene';
    applyLightingPreset(
      this.lightingPreset,
      this.scene,
      this.renderer,
      this.lightsRig,
      isSingleModel
    );
  }

  public setFov(fov: number): void {
    this.camera.fov = THREE.MathUtils.clamp(fov, 18, 85);
    this.camera.updateProjectionMatrix();
    this.emitTelemetry();
  }

  private syncFpsEulerFromCamera(): void {
    const euler = new THREE.Euler(0, 0, 0, 'YXZ').setFromQuaternion(this.camera.quaternion);
    this.fpsYaw = euler.y;
    this.fpsPitch = THREE.MathUtils.clamp(euler.x, -1.48, 1.48);
  }

  private syncControlsTargetFromCamera(): void {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    this.controls.target.copy(this.camera.position).addScaledVector(forward, this.fpsTargetDist);
  }

  public getCameraNavMode(): CameraNavMode {
    return this.cameraNavMode;
  }

  public setCameraNavMode(mode: CameraNavMode): void {
    if (this.cameraNavMode === mode) return;
    this.cameraNavMode = mode;
    this.fpsVelocity.set(0, 0, 0);
    this.fpsLooking = false;

    if (mode === 'first-person') {
      this.fpsTargetDist = Math.max(1.0, this.camera.position.distanceTo(this.controls.target));
      this.controls.enabled = false;
      this.camera.lookAt(this.controls.target);
      this.syncFpsEulerFromCamera();
      this.syncControlsTargetFromCamera();
    } else {
      this.syncControlsTargetFromCamera();
      this.controls.enabled = true;
      this.controls.update();
    }

    this.callbacks.onCameraNavModeChanged?.(mode);
    this.emitTelemetry();
  }

  public getFpsSpeed(): number {
    return this.fpsSpeed;
  }

  public setFpsSpeed(speed: number): void {
    this.fpsSpeed = THREE.MathUtils.clamp(speed, 0.5, 20);
  }

  public setCamera(
    position: [number, number, number],
    target: [number, number, number],
    fov?: number
  ): void {
    this.camera.position.set(...position);
    this.controls.target.set(...target);
    this.fpsTargetDist = Math.max(1.0, this.camera.position.distanceTo(this.controls.target));
    if (typeof fov === 'number') {
      this.camera.fov = THREE.MathUtils.clamp(fov, 18, 85);
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.controls.target);
    this.syncFpsEulerFromCamera();
    if (this.cameraNavMode === 'orbit') {
      this.controls.update();
    }
    this.emitTelemetry();
  }

  public getCameraBookmarks(): CameraBookmark[] {
    return [...this.cameraBookmarks];
  }

  public addCameraBookmark(name: string): CameraBookmark[] {
    const bm: CameraBookmark = {
      id: `cam-${Date.now().toString().slice(-5)}`,
      name,
      position: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      target: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
      fov: Math.round(this.camera.fov),
    };
    this.cameraBookmarks.push(bm);
    return this.getCameraBookmarks();
  }

  public deleteCameraBookmark(id: string): CameraBookmark[] {
    this.cameraBookmarks = this.cameraBookmarks.filter((b) => b.id !== id);
    return this.getCameraBookmarks();
  }

  public getThreeJsCameraSnippet(): string {
    const p = this.camera.position;
    const t = this.controls.target;
    return `camera.fov = ${Math.round(this.camera.fov)};\ncamera.position.set(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)});\ncontrols.target.set(${t.x.toFixed(2)}, ${t.y.toFixed(2)}, ${t.z.toFixed(2)});\ncamera.updateProjectionMatrix();\ncontrols.update();`;
  }

  public setPlaying(playing: boolean): void {
    this.playing = playing && this.animationEnabled;
    this.callbacks.onPlayStateChanged?.(this.playing);
  }

  public setPlaybackSpeed(speed: number): void {
    this.playbackSpeed = speed;
  }

  public setActiveAnimation(animationId: string | null): void {
    this.activeAnimationId = animationId;
    if (animationId) {
      const anim = getAnimationById(animationId);
      if (anim) {
        this.durationSec = anim.defaultDurationSec;
        this.callbacks.onDurationChanged?.(this.durationSec);
      }
    }
    this.applyFrame(this.normalizedTime);
  }

  public setAnimationOptions(opts: Record<string, unknown>): void {
    this.animationOptions = { ...this.animationOptions, ...opts };
    this.applyFrame(this.normalizedTime);
  }

  public getDurationSec(): number {
    return this.durationSec;
  }

  /** Cambia la duración del clip. Los keyframes están en tiempo normalizado, así que se estiran. */
  public setDurationSec(seconds: number): void {
    const next = THREE.MathUtils.clamp(Number(seconds) || this.durationSec, 0.1, 600);
    if (next === this.durationSec) return;
    this.durationSec = next;
    this.durationFromUser = true;
    this.callbacks.onDurationChanged?.(next);
  }

  public applyFrame(normalizedTime: number): void {
    let t = ((normalizedTime % 1) + 1) % 1;

    if (!this.animationEnabled) {
      if (this.target?.kind !== 'scene') {
        // Modo "Ver" en un modelo: pose de reposo, sin animación.
        this.normalizedTime = 0;
        this.restoreRestPoses();
        for (const mixer of this.externalMixers) mixer.setTime(0);
        this.worldGroup.updateMatrixWorld(true);
        this.fxGroup.updateMatrixWorld(true);
        this.updateSkeletonOverlay();
        return;
      }
      t = 0; // Modo "Ver" en una escena: congelada en el primer cuadro.
    }

    this.normalizedTime = t;

    const useKeyframes = this.animationMode === 'keyframes' && this.keyframeTracks.length > 0;

    if (this.sceneUpdater) {
      this.sceneUpdater(t, this.animationOptions);
    }

    if (this.singleModelRig) {
      if (useKeyframes) {
        evaluateKeyframeTracks(this.singleModelRig, this.keyframeTracks, t);
      } else if (this.activeAnimationId) {
        const anim = getAnimationById(this.activeAnimationId);
        anim?.update(this.singleModelRig, t, this.animationOptions);
      }
    }

    // Also update any extra added animated models or scene hero rig in keyframe mode
    for (const obj of this.objects) {
      if (useKeyframes && obj.rig && obj.rig === this.getActiveRig() && obj.rig !== this.singleModelRig) {
        evaluateKeyframeTracks(obj.rig, this.keyframeTracks, t);
      } else if (obj.rig && obj.animationId && obj.rig !== this.singleModelRig && this.target?.kind !== 'scene') {
        const anim = getAnimationById(obj.animationId);
        anim?.update(obj.rig, t, this.animationOptions);
      } else if (obj.rig && obj.animationId && obj.instanceId !== 'smilodon-hero' && this.target?.kind === 'scene') {
        const anim = getAnimationById(obj.animationId);
        anim?.update(obj.rig, t, this.animationOptions);
      }
    }

    for (const mixer of this.externalMixers) {
      mixer.setTime(t * this.durationSec);
    }

    this.worldGroup.updateMatrixWorld(true);
    this.fxGroup.updateMatrixWorld(true);
    this.updateSkeletonOverlay();

    if (this.selectedBoneKey) {
      const readout = this.getBoneReadout(this.selectedBoneKey);
      if (readout) {
        this.callbacks.onBoneTransformChanged?.(readout);
      }
    }
  }

  // ---- Skeleton & Keyframe Dope Sheet Controls ----

  public getActiveRig(): Record<string, THREE.Object3D> | null {
    if (this.singleModelRig) return this.singleModelRig;
    if (this.selectedInstanceId) {
      const selected = this.objects.find((o) => o.instanceId === this.selectedInstanceId);
      if (selected?.rig) return selected.rig;
    }
    const firstRigged = this.objects.find((o) => o.rig && Object.keys(o.rig).length > 1);
    return firstRigged?.rig ?? null;
  }

  public getAnimationMode(): AnimationMode {
    return this.animationMode;
  }

  public setAnimationMode(mode: AnimationMode): void {
    this.animationMode = mode;
    if (mode === 'keyframes' && this.keyframeTracks.length === 0) {
      const rig = this.getActiveRig();
      if (rig) {
        this.keyframeTracks = createBaselineTracksFromRig(rig);
        this.callbacks.onKeyframeTracksChanged?.([...this.keyframeTracks]);
      }
    }
    this.applyFrame(this.normalizedTime);
    this.callbacks.onAnimationModeChanged?.(mode);
  }

  public setAutoKey(enabled: boolean): void {
    this.autoKey = enabled;
  }

  public setShowSkeleton(show: boolean): void {
    this.showSkeleton = show;
    this.skeletonHelperGroup.visible = show;
    if (show) {
      this.buildSkeletonOverlay();
      this.updateSkeletonOverlay();
    }
  }

  public selectBone(boneKey: string | null): void {
    this.selectedBoneKey = boneKey;
    if (!boneKey) {
      this.transformControls.detach();
      this.callbacks.onBoneSelected?.(null, null);
      this.updateSkeletonOverlay();
      return;
    }

    const rig = this.getActiveRig();
    const bone = rig?.[boneKey];
    if (!bone) {
      this.selectedBoneKey = null;
      this.callbacks.onBoneSelected?.(null, null);
      return;
    }

    this.selectedInstanceId = null;
    this.callbacks.onSelectionChanged?.(null);
    this.transformControls.attach(bone);
    this.setTransformMode('rotate');
    this.callbacks.onBoneSelected?.(boneKey, this.getBoneReadout(boneKey));
    this.updateSkeletonOverlay();
  }

  public getBoneReadout(boneKey: string): BoneTransformReadout | null {
    const rig = this.getActiveRig();
    const bone = rig?.[boneKey];
    if (!bone) return null;
    const radToDeg = 180 / Math.PI;
    return {
      boneKey,
      position: [
        Number(bone.position.x.toFixed(3)),
        Number(bone.position.y.toFixed(3)),
        Number(bone.position.z.toFixed(3)),
      ],
      rotationDeg: [
        Number((bone.rotation.x * radToDeg).toFixed(1)),
        Number((bone.rotation.y * radToDeg).toFixed(1)),
        Number((bone.rotation.z * radToDeg).toFixed(1)),
      ],
    };
  }

  public bakeProceduralToKeyframes(sampleCount = 9): void {
    const rig = this.getActiveRig();
    if (!rig) return;

    const prevPlaying = this.playing;
    const prevTime = this.normalizedTime;
    this.setPlaying(false);

    const tracks = sampleProceduralToKeyframes(
      rig,
      (t) => {
        if (this.sceneUpdater) {
          this.sceneUpdater(t, this.animationOptions);
        }
        if (this.singleModelRig && this.activeAnimationId) {
          getAnimationById(this.activeAnimationId)?.update(
            this.singleModelRig,
            t,
            this.animationOptions
          );
        }
      },
      sampleCount
    );

    this.pushKeyframeHistory();
    this.keyframeTracks = tracks;
    this.animationMode = 'keyframes';
    this.applyFrame(prevTime);
    this.callbacks.onKeyframeTracksChanged?.([...this.keyframeTracks]);
    this.callbacks.onAnimationModeChanged?.('keyframes');
    if (prevPlaying) this.setPlaying(true);
  }

  public upsertBoneKeyframe(boneKey: string, easing: KeyframeEasing = 'ease-in-out'): void {
    const rig = this.getActiveRig();
    const bone = rig?.[boneKey];
    if (!bone) return;

    // Sin applyFrame: el hueso ya está en la pose que se acaba de grabar.
    this.pushKeyframeHistory();
    this.keyframeTracks = upsertKeyframeAtTime(
      this.keyframeTracks,
      boneKey,
      this.normalizedTime,
      bone,
      easing
    );
    this.callbacks.onKeyframeTracksChanged?.([...this.keyframeTracks]);
  }

  public moveBoneKeyframe(boneKey: string, keyframeId: string, newTime: number): void {
    this.commitKeyframeTracks(moveKeyframeInTracks(this.keyframeTracks, boneKey, keyframeId, newTime));
  }

  public deleteBoneKeyframe(boneKey: string, keyframeId: string): void {
    this.commitKeyframeTracks(deleteKeyframeFromTracks(this.keyframeTracks, boneKey, keyframeId));
  }

  public setBoneKeyframeEasing(
    boneKey: string,
    keyframeId: string,
    easing: KeyframeEasing
  ): void {
    this.commitKeyframeTracks(
      setKeyframeEasingInTracks(this.keyframeTracks, boneKey, keyframeId, easing)
    );
  }

  public getKeyframeTracks(): SkeletonKeyframeTrack[] {
    return this.keyframeTracks;
  }

  /** Guarda el estado actual en el historial (al empezar un arrastre). */
  public beginKeyframeEdit(): void {
    this.pushKeyframeHistory();
  }

  /** Aplica pistas sin tocar el historial (mientras se arrastra). */
  public previewKeyframeTracks(tracks: SkeletonKeyframeTrack[]): void {
    this.setTracksAndRefresh(tracks);
  }

  /** Aplica pistas como un paso que se puede deshacer. */
  public commitKeyframeTracks(tracks: SkeletonKeyframeTrack[]): void {
    this.pushKeyframeHistory();
    this.setTracksAndRefresh(tracks);
  }

  public undoKeyframes(): boolean {
    const prev = this.keyframeUndo.pop();
    if (!prev) return false;
    this.keyframeRedo.push(this.keyframeTracks);
    this.setTracksAndRefresh(prev);
    this.emitKeyframeHistory();
    return true;
  }

  public redoKeyframes(): boolean {
    const next = this.keyframeRedo.pop();
    if (!next) return false;
    this.keyframeUndo.push(this.keyframeTracks);
    this.setTracksAndRefresh(next);
    this.emitKeyframeHistory();
    return true;
  }

  private pushKeyframeHistory(): void {
    this.keyframeUndo.push(this.keyframeTracks);
    if (this.keyframeUndo.length > 200) this.keyframeUndo.shift();
    this.keyframeRedo = [];
    this.emitKeyframeHistory();
  }

  private emitKeyframeHistory(): void {
    this.callbacks.onKeyframeHistoryChanged?.({
      canUndo: this.keyframeUndo.length > 0,
      canRedo: this.keyframeRedo.length > 0,
    });
  }

  /** Editar keyframes implica usarlos: si estaba en "Código", pasa a "Keyframes". */
  private setTracksAndRefresh(tracks: SkeletonKeyframeTrack[]): void {
    this.keyframeTracks = tracks;
    if (this.animationMode !== 'keyframes') {
      this.animationMode = 'keyframes';
      this.callbacks.onAnimationModeChanged?.('keyframes');
    }
    this.applyFrame(this.normalizedTime);
    this.callbacks.onKeyframeTracksChanged?.([...this.keyframeTracks]);
  }

  public updateBoneTransform(
    boneKey: string,
    position: [number, number, number],
    rotationDeg: [number, number, number]
  ): void {
    const rig = this.getActiveRig();
    const bone = rig?.[boneKey];
    if (!bone) return;

    const degToRad = Math.PI / 180;
    bone.position.set(...position);
    bone.rotation.set(
      rotationDeg[0] * degToRad,
      rotationDeg[1] * degToRad,
      rotationDeg[2] * degToRad
    );
    this.worldGroup.updateMatrixWorld(true);
    this.updateSkeletonOverlay();

    if (this.autoKey && this.animationMode === 'keyframes') {
      this.upsertBoneKeyframe(boneKey);
    }
    const readout = this.getBoneReadout(boneKey);
    if (readout) {
      this.callbacks.onBoneTransformChanged?.(readout);
    }
  }

  public async saveCurrentKeyframes(): Promise<string> {
    const clipKey = this.getKeyframeClipKey();
    if (!clipKey) throw new Error('No hay asset activo para guardar keyframes');
    const clip: SavedKeyframeClip = {
      id: clipKey,
      durationSec: this.durationSec,
      tracks: this.keyframeTracks,
      updatedAt: new Date().toISOString(),
    };
    await saveKeyframeClip(clipKey, clip);
    return `data/animations/${clipKey}.json`;
  }

  private buildSkeletonOverlay(): void {
    this.skeletonHelperGroup.clear();
    this.skeletonJointMeshes.clear();
    this.skeletonLines = null;

    const rig = this.getActiveRig();
    if (!rig) return;

    const sphereGeo = new THREE.SphereGeometry(0.036, 8, 8);
    const linePositions: number[] = [];

    for (const [boneKey, obj] of Object.entries(rig)) {
      if (boneKey === 'root') continue;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      });
      const joint = new THREE.Mesh(sphereGeo, mat);
      joint.name = `sk_joint_${boneKey}`;
      joint.renderOrder = 999;
      joint.userData.boneKey = boneKey;
      joint.userData.isSkeletonHelper = true;
      this.skeletonHelperGroup.add(joint);
      this.skeletonJointMeshes.set(boneKey, joint);

      if (obj.parent && obj.parent !== this.worldGroup) {
        linePositions.push(0, 0, 0, 0, 0, 0);
      }
    }

    if (linePositions.length > 0) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
      });
      this.skeletonLines = new THREE.LineSegments(lineGeo, lineMat);
      this.skeletonLines.renderOrder = 998;
      this.skeletonLines.userData.isSkeletonHelper = true;
      this.skeletonHelperGroup.add(this.skeletonLines);
    }
  }

  private updateSkeletonOverlay(): void {
    if (!this.showSkeleton || !this.skeletonHelperGroup.visible) return;
    const rig = this.getActiveRig();
    if (!rig) return;

    const worldPos = new THREE.Vector3();
    const parentPos = new THREE.Vector3();
    const lineCoords: number[] = [];

    for (const [boneKey, joint] of this.skeletonJointMeshes.entries()) {
      const obj = rig[boneKey];
      if (!obj) continue;
      obj.getWorldPosition(worldPos);
      joint.position.copy(worldPos);

      const isSelected = boneKey === this.selectedBoneKey;
      const mat = joint.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isSelected ? 0x22d3ee : 0xf59e0b);
      joint.scale.setScalar(isSelected ? 1.45 : 1.0);

      if (obj.parent && obj.parent !== this.worldGroup) {
        obj.parent.getWorldPosition(parentPos);
        lineCoords.push(parentPos.x, parentPos.y, parentPos.z, worldPos.x, worldPos.y, worldPos.z);
      }
    }

    if (this.skeletonLines && lineCoords.length > 0) {
      const attr = this.skeletonLines.geometry.attributes.position as THREE.BufferAttribute;
      if (attr.count * 3 === lineCoords.length) {
        for (let i = 0; i < lineCoords.length; i++) {
          attr.array[i] = lineCoords[i];
        }
        attr.needsUpdate = true;
      }
    }
  }

  public async saveCurrentScene(): Promise<string> {
    if (!this.target) throw new Error('No hay escena cargada');
    const saveId = this.target.sceneStateId ?? this.target.id;
    const state: SavedSceneState = {
      id: saveId,
      detailLevel: this.detailLevel,
      lightingPreset: this.lightingPreset,
      objects: this.captureCurrentObjectTransforms(),
      cameraBookmarks: this.cameraBookmarks,
      updatedAt: new Date().toISOString(),
    };
    await saveSceneState(saveId, state);
    return `data/scenes/${saveId}.json`;
  }

  public getTelemetry(): StudioTelemetry {
    let triangles = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (!mesh.visible || mesh.name === 'studioFloor' || mesh.userData.isSkeletonHelper) return;
        const geo = mesh.geometry;
        if (geo.index) {
          triangles += geo.index.count / 3;
        } else if (geo.attributes.position) {
          triangles += geo.attributes.position.count / 3;
        }
      }
    });

    return {
      triangles: Math.round(triangles),
      drawCalls: this.renderer.info.render.calls,
      cameraPos: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      cameraTarget: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
      fov: Math.round(this.camera.fov),
      hasFx: this.fxGroup.children.length > 0,
      hasFog: this.scene.fog !== null,
    };
  }

  private emitTelemetry(): void {
    this.callbacks.onTelemetry?.(this.getTelemetry());
  }

  private handleFlyControls(dt: number): void {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();

    if (this.cameraNavMode === 'first-person') {
      const moveDir = new THREE.Vector3();
      if (this.pressedKeys.has('w') || this.pressedKeys.has('arrowup')) moveDir.add(forward);
      if (this.pressedKeys.has('s') || this.pressedKeys.has('arrowdown')) moveDir.sub(forward);
      if (this.pressedKeys.has('d') || this.pressedKeys.has('arrowright')) moveDir.add(right);
      if (this.pressedKeys.has('a') || this.pressedKeys.has('arrowleft')) moveDir.sub(right);
      if (this.pressedKeys.has('e') || this.pressedKeys.has('pageup')) moveDir.y += 1;
      if (this.pressedKeys.has('q') || this.pressedKeys.has('pagedown')) moveDir.y -= 1;

      if (moveDir.lengthSq() > 0) {
        moveDir.normalize();
      }

      const mult = this.pressedKeys.has('shift') ? 2.4 : this.pressedKeys.has('alt') ? 0.35 : 1.0;
      const targetVel = moveDir.multiplyScalar(this.fpsSpeed * mult);
      this.fpsVelocity.lerp(targetVel, Math.min(1, dt * 12));

      if (this.fpsVelocity.lengthSq() > 1e-6) {
        this.camera.position.addScaledVector(this.fpsVelocity, dt);
        this.controls.target.addScaledVector(this.fpsVelocity, dt);
      }
      return;
    }

    // Orbit mode subtle fly fallback (Shift+W/E, A/S/D/Q)
    const moveSpeed = 4.5 * dt;
    const delta = new THREE.Vector3();

    if (this.pressedKeys.has('w') && this.pressedKeys.has('shift')) delta.addScaledVector(forward, moveSpeed);
    if (this.pressedKeys.has('s')) delta.addScaledVector(forward, -moveSpeed);
    if (this.pressedKeys.has('a')) delta.addScaledVector(right, -moveSpeed);
    if (this.pressedKeys.has('d')) delta.addScaledVector(right, moveSpeed);
    if (this.pressedKeys.has('q')) delta.y -= moveSpeed;
    if (this.pressedKeys.has('e') && this.pressedKeys.has('shift')) delta.y += moveSpeed;

    if (delta.lengthSq() > 0) {
      this.camera.position.add(delta);
      this.controls.target.add(delta);
    }
  }

  private startLoop(): void {
    let telemetryTimer = 0;
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = this.lastTimestamp ? Math.min(0.05, (now - this.lastTimestamp) / 1000) : 0.016;
      this.lastTimestamp = now;

      this.handleFlyControls(dt);
      if (this.cameraNavMode === 'orbit') {
        this.controls.update();
      }

      if (this.playing) {
        const nextT = (this.normalizedTime + (dt * this.playbackSpeed) / this.durationSec) % 1;
        this.applyFrame(nextT);
        this.callbacks.onTimeUpdate?.(this.normalizedTime);
      }

      this.renderer.render(this.scene, this.camera);

      telemetryTimer += dt;
      if (telemetryTimer >= 0.25) {
        telemetryTimer = 0;
        this.emitTelemetry();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public renderSingleFrame(): void {
    if (this.cameraNavMode === 'orbit') {
      this.controls.update();
    }
    this.renderer.render(this.scene, this.camera);
  }

  public async captureScreenshotPng(aspectRatio: AspectRatioId = 'free'): Promise<Blob> {
    const prevHelperVisible = this.transformControls.getHelper().visible;
    const prevSkeletonVisible = this.skeletonHelperGroup.visible;

    try {
      this.transformControls.getHelper().visible = false;
      this.skeletonHelperGroup.visible = false;
      this.renderSingleFrame();

      const srcCanvas = this.renderer.domElement;
      const srcW = srcCanvas.width;
      const srcH = srcCanvas.height;

      const targetRatio =
        aspectRatio === '16:9'
          ? 16 / 9
          : aspectRatio === '9:16'
          ? 9 / 16
          : aspectRatio === '1:1'
          ? 1
          : null;

      if (!targetRatio || srcW === 0 || srcH === 0) {
        return await new Promise<Blob>((resolve, reject) => {
          srcCanvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('No se pudo generar la captura PNG'))),
            'image/png'
          );
        });
      }

      const srcAspect = srcW / srcH;
      let cropW = srcW;
      let cropH = srcH;
      if (srcAspect > targetRatio) {
        cropW = Math.max(1, Math.round(srcH * targetRatio));
      } else {
        cropH = Math.max(1, Math.round(srcW / targetRatio));
      }
      const cropX = Math.floor((srcW - cropW) / 2);
      const cropY = Math.floor((srcH - cropH) / 2);

      const offscreen = document.createElement('canvas');
      offscreen.width = cropW;
      offscreen.height = cropH;
      const ctx = offscreen.getContext('2d');
      if (!ctx) {
        throw new Error('No se pudo crear el contexto 2D para la captura');
      }
      ctx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

      return await new Promise<Blob>((resolve, reject) => {
        offscreen.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('No se pudo generar la captura PNG'))),
          'image/png'
        );
      });
    } finally {
      this.transformControls.getHelper().visible = prevHelperVisible;
      this.skeletonHelperGroup.visible = prevSkeletonVisible;
      this.renderSingleFrame();
    }
  }

  private countTrianglesInGroup(group: THREE.Object3D): number {
    let tris = 0;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const geo = (obj as THREE.Mesh).geometry;
        if (geo.index) tris += geo.index.count / 3;
        else if (geo.attributes.position) tris += geo.attributes.position.count / 3;
      }
    });
    return Math.round(tris);
  }

  private installGlobalApi(): void {
    window.__STUDIO_API__ = {
      ready: true,
      setFrame: (t: number) => {
        // Las vistas previas por MCP piden un cuadro concreto: siempre con animación.
        this.setAnimationEnabled(true);
        this.setPlaying(false);
        this.applyFrame(t);
        this.renderSingleFrame();
        this.callbacks.onTimeUpdate?.(this.normalizedTime);
      },
      setDetailLevel: (level: DetailLevel) => {
        this.setDetailLevel(level);
        this.renderSingleFrame();
      },
      setCamera: (pos, target, fov) => {
        this.setCamera(pos, target, fov);
        this.renderSingleFrame();
      },
      setLighting: (preset) => {
        this.setLightingPreset(preset);
        this.renderSingleFrame();
      },
      getTelemetry: () => this.getTelemetry(),
      inspectAsset: (kind, id) => {
        const levels: DetailLevel[] = ['ultra-low', 'low', 'medium'];
        const trianglesByLevel: Record<string, number> = {};
        let flatShadingOk = true;
        let hasParticlesInWorld = false;
        let hasFxGroup = false;
        let groundOk = true;
        let minY = 0;

        for (const lvl of levels) {
          if (kind === 'scene') {
            const def = getSceneById(id);
            if (!def) return { ok: false, error: `Escena ${id} no encontrada` };
            const res = def.build({ detailLevel: lvl });
            trianglesByLevel[lvl] = this.countTrianglesInGroup(res.worldGroup);
            hasFxGroup = res.fxGroup.children.length > 0;
            res.worldGroup.traverse((o) => {
              if ((o as THREE.Points).isPoints) hasParticlesInWorld = true;
              if ((o as THREE.Mesh).isMesh) {
                const mat = (o as THREE.Mesh).material;
                const mats = Array.isArray(mat) ? mat : [mat];
                for (const m of mats) {
                  if (m instanceof THREE.MeshStandardMaterial && !m.flatShading) {
                    flatShadingOk = false;
                  }
                }
              }
            });
          } else {
            const modelId = kind === 'animation' ? getAnimationById(id)?.targetModelId ?? id : id;
            const def = getModelById(modelId);
            if (!def) return { ok: false, error: `Modelo ${modelId} no encontrado` };
            const res = def.build({ detailLevel: lvl });
            const animId = kind === 'animation' ? id : def.defaultAnimationId;
            if (animId) {
              getAnimationById(animId)?.update(res.rig, 0, {});
            }
            res.group.updateMatrixWorld(true);
            trianglesByLevel[lvl] = this.countTrianglesInGroup(res.group);
            hasFxGroup = Boolean(res.fxGroup && res.fxGroup.children.length > 0);
            const box = new THREE.Box3().setFromObject(res.group);
            minY = Number(box.min.y.toFixed(3));
            groundOk = Math.abs(box.min.y) < 0.25;
            res.group.traverse((o) => {
              if ((o as THREE.Points).isPoints) hasParticlesInWorld = true;
              if ((o as THREE.Mesh).isMesh) {
                const mat = (o as THREE.Mesh).material;
                const mats = Array.isArray(mat) ? mat : [mat];
                for (const m of mats) {
                  if (m instanceof THREE.MeshStandardMaterial && !m.flatShading) {
                    flatShadingOk = false;
                  }
                }
              }
            });
          }
        }

        // Informativo: el nivel de detalle y el facetado son opcionales, no hay límite de triángulos.
        const detailChangesGeometry =
          trianglesByLevel['ultra-low'] <= trianglesByLevel['low'] &&
          trianglesByLevel['low'] <= trianglesByLevel['medium'] &&
          trianglesByLevel['ultra-low'] < trianglesByLevel['medium'];

        return {
          // Solo bloquea lo que rompe el .glb: partículas dentro de worldGroup.
          ok: !hasParticlesInWorld,
          id,
          kind,
          trianglesByLevel,
          detailChangesGeometry,
          flatShadingOk,
          hasParticlesInWorld,
          hasFxGroup,
          groundOk,
          minY,
          glbCompatible: !hasParticlesInWorld,
        };
      },
    };
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.transformControls.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
