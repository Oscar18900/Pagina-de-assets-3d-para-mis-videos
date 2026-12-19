import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  Code2,
  Compass,
  Copy,
  Download,
  Eye,
  Film,
  Grid,
  Keyboard,
  Layers,
  Maximize2,
  Monitor,
  Move,
  Navigation,
  Plus,
  RotateCw,
  Save,
  Sliders,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getAnimationById, getAnimationsForModel, getModels, getSceneById } from '../assets/registry';
import type {
  AspectRatioId,
  CameraBookmark,
  DetailLevel,
  LightingPresetId,
  SceneObjectEntry,
  SkeletonKeyframeTrack,
} from '../assets/types';
import { LIGHTING_PRESETS } from '../studio/lightingPresets';
import { saveExportToDisk } from '../studio/apiClient';
import { bakeWorldToGlb } from '../studio/glbBaker';
import { importExternalGlbFile } from '../studio/glbImporter';
import { exportPngSequenceZip } from '../studio/pngExporter';
import {
  StudioEngine,
  type AnimationMode,
  type BoneTransformReadout,
  type CameraNavMode,
  type ExportHookOptions,
  type ShadingMode,
  type StudioTelemetry,
  type TransformMode,
} from '../studio/StudioEngine';
import { theatreManager } from '../studio/theatreManager';
import { exportVideoClip } from '../studio/videoExporter';
import type { AssetKind } from '../types/project';
import { PanelSection, SegmentedControl, type SegmentedOption } from './controls';
import { ExportModal } from './ExportModal';
import { KeyframeTimeline } from './KeyframeTimeline';
import { ShortcutsModal } from './ShortcutsModal';
import { ViewportOverlays } from './ViewportOverlays';

/** "Ver": el asset quieto, sin línea de tiempo. "Animar": línea de tiempo y keyframes. */
type Workspace = 'view' | 'animate';

const KIND_LABEL: Record<AssetKind, string> = {
  model: 'Modelo',
  animation: 'Animación',
  scene: 'Escena',
};

const SHADING_OPTIONS: readonly SegmentedOption<ShadingMode>[] = [
  { id: 'original', label: 'Original', title: 'Como lo definió cada asset' },
  { id: 'flat', label: 'Facetado', title: 'Caras planas, look low-poly' },
  { id: 'smooth', label: 'Suave', title: 'Normales suavizadas (las aristas marcadas se conservan)' },
];

const DETAIL_OPTIONS: readonly SegmentedOption<DetailLevel>[] = [
  { id: 'ultra-low', label: 'Bajo' },
  { id: 'low', label: 'Medio' },
  { id: 'medium', label: 'Alto' },
];

const ASPECT_OPTIONS: readonly SegmentedOption<AspectRatioId>[] = [
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: 'free', label: 'Libre' },
];

const STATS_STORAGE_KEY = 'studio.showStats';

interface StudioViewProps {
  target: {
    kind: AssetKind;
    id: string;
    sceneStateId?: string;
  };
  onBack: () => void;
}

export function StudioView({ target, onBack }: StudioViewProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StudioEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [assetName, setAssetName] = useState(target.id);
  const [workspace, setWorkspace] = useState<Workspace>(target.kind === 'model' ? 'view' : 'animate');
  const [canAnimate, setCanAnimate] = useState(true);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('medium');
  const [shadingMode, setShadingMode] = useState<ShadingMode>('original');
  const [lighting, setLighting] = useState<LightingPresetId>('dark-studio');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>('16:9');
  const [showRuleOfThirds, setShowRuleOfThirds] = useState(false);
  const [showStats, setShowStats] = useState(
    () => window.localStorage.getItem(STATS_STORAGE_KEY) === '1'
  );

  const [objects, setObjects] = useState<SceneObjectEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');

  const [playing, setPlaying] = useState(true);
  const [normalizedTime, setNormalizedTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [durationSec, setDurationSec] = useState(3.2);
  const [fps, setFps] = useState(30);
  const [keyframeHistory, setKeyframeHistory] = useState({ canUndo: false, canRedo: false });

  const [activeAnimId, setActiveAnimId] = useState<string | null>(null);
  const [animValues, setAnimValues] = useState<Record<string, unknown>>({
    lunge: false,
    snarlIntensity: 1,
  });

  const [telemetry, setTelemetry] = useState<StudioTelemetry>({
    triangles: 0,
    drawCalls: 0,
    cameraPos: [0, 0, 0],
    cameraTarget: [0, 0, 0],
    fov: 45,
    hasFx: false,
    hasFog: true,
  });

  const [bookmarks, setBookmarks] = useState<CameraBookmark[]>([]);
  const [bookmarkName, setBookmarkName] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [theatreVisible, setTheatreVisible] = useState(false);

  const [animationMode, setAnimationMode] = useState<AnimationMode>('procedural');
  const [keyframeTracks, setKeyframeTracks] = useState<SkeletonKeyframeTrack[]>([]);
  const [selectedBoneKey, setSelectedBoneKey] = useState<string | null>(null);
  const [boneReadout, setBoneReadout] = useState<BoneTransformReadout | null>(null);
  const [autoKey, setAutoKey] = useState(true);
  // Apagado al inicio para ver el modelo limpio; se enciende al elegir un hueso u hornear.
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [cameraNavMode, setCameraNavMode] = useState<CameraNavMode>('orbit');
  const [fpsSpeed, setFpsSpeed] = useState(4.5);

  const availableModels = useMemo(() => getModels(), []);
  const modelAnimations = useMemo(() => {
    if (target.kind === 'model') return getAnimationsForModel(target.id);
    if (target.kind === 'animation') {
      const anim = getAnimationById(target.id);
      return anim ? getAnimationsForModel(anim.targetModelId) : [];
    }
    return getAnimationsForModel('smilodon');
  }, [target]);

  // Las escenas antiguas sin controles propios usan los del Smilodon; un modelo sin animación no muestra ninguno.
  const activeAnimDef = useMemo(
    () =>
      activeAnimId
        ? getAnimationById(activeAnimId)
        : target.kind === 'scene'
        ? getAnimationById('smilodon-stalk')
        : undefined,
    [activeAnimId, target.kind]
  );

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    // Un modelo se abre quieto (modo Ver); animaciones y escenas se abren en Animar.
    const initialWorkspace: Workspace = target.kind === 'model' ? 'view' : 'animate';
    setWorkspace(initialWorkspace);

    const engine = new StudioEngine(container, {
      onTelemetry: (t) => setTelemetry(t),
      onTimeUpdate: (t) => setNormalizedTime(t),
      onObjectsChanged: (list) => {
        setObjects(list);
        setCanAnimate(engine.canAnimate());
      },
      onSelectionChanged: (id) => setSelectedId(id),
      onPlayStateChanged: (p) => setPlaying(p),
      onAnimationModeChanged: (m) => setAnimationMode(m),
      onKeyframeTracksChanged: (tracks) => setKeyframeTracks(tracks),
      onBoneSelected: (boneKey, readout) => {
        setSelectedBoneKey(boneKey);
        setBoneReadout(readout);
      },
      onBoneTransformChanged: (readout) => setBoneReadout(readout),
      onTransformModeChanged: (m) => setTransformMode(m),
      onCameraNavModeChanged: (mode) => setCameraNavMode(mode),
      onAnimationEnabledChanged: (enabled) => setWorkspace(enabled ? 'animate' : 'view'),
      onKeyframeHistoryChanged: (state) => setKeyframeHistory(state),
      onDurationChanged: (sec) => setDurationSec(sec),
      onLoaded: (info) => {
        setAssetName(info.name);
        setDurationSec(info.durationSec);
        setActiveAnimId(info.animationId);
        setCanAnimate(info.canAnimate);
        if (!info.canAnimate) engine.setAnimationEnabled(false);
        setDetailLevel(engine.getDetailLevel());
        setShadingMode(engine.getShadingMode());
        setLighting(engine.getLightingPreset());
        setBookmarks(engine.getCameraBookmarks());
        engine.setShowSkeleton(false);
        setShowSkeleton(false);
      },
    });
    engineRef.current = engine;
    engine.setAnimationEnabled(initialWorkspace === 'animate');

    void engine.loadTarget(target).then(() => {
      if (window.__STUDIO_API__) {
        window.__STUDIO_API__.exportAsset = async (opts: ExportHookOptions) => {
          // Las exportaciones por MCP siempre llevan la animación.
          engine.setAnimationEnabled(true);
          const fps = opts.fps ?? 30;
          const dur = opts.durationSec ?? engine.getDurationSec();
          const res = opts.resolution ?? '1080p';
          const ar = opts.aspectRatio ?? '16:9';
          const safeId = target.id.replace(/[^a-zA-Z0-9._-]/g, '_');

          let bytes: Uint8Array;
          let filename: string;
          let mimeType: string;

          if (opts.format === 'glb') {
            const buf = await bakeWorldToGlb(engine, { fps, durationSec: dur, clipName: `${safeId}_anim` });
            bytes = new Uint8Array(buf);
            filename = `${safeId}.glb`;
            mimeType = 'model/gltf-binary';
          } else if (opts.format === 'fx-pass') {
            const blob = await exportPngSequenceZip(engine, {
              mode: 'fx-pass',
              resolution: res,
              fps,
              durationSec: dur,
              aspectRatio: ar,
              holdout: opts.holdout ?? true,
            });
            bytes = new Uint8Array(await blob.arrayBuffer());
            filename = `${safeId}_fx_alpha_${res}.zip`;
            mimeType = 'application/zip';
          } else if (opts.format === 'png-sequence') {
            const blob = await exportPngSequenceZip(engine, {
              mode: 'full',
              resolution: res,
              fps,
              durationSec: dur,
              aspectRatio: ar,
            });
            bytes = new Uint8Array(await blob.arrayBuffer());
            filename = `${safeId}_full_${res}.zip`;
            mimeType = 'application/zip';
          } else {
            const vid = await exportVideoClip(engine, {
              resolution: res,
              fps,
              durationSec: dur,
              aspectRatio: ar,
            });
            bytes = new Uint8Array(await vid.blob.arrayBuffer());
            filename = `${safeId}_${res}.${vid.extension}`;
            mimeType = vid.mimeType;
          }

          let binary = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          return {
            filename,
            mimeType,
            dataBase64: btoa(binary),
          };
        };
      }

      void theatreManager.attachToAsset(
        target.sceneStateId ?? target.id,
        {
          normalizedTime: 0,
          speed: 1,
          intensity: 1,
          fov: engine.camera.fov,
        },
        (vals) => {
          engine.setPlaybackSpeed(vals.speed);
          setSpeed(vals.speed);
          engine.setFov(vals.fov);
          engine.setAnimationOptions({ snarlIntensity: vals.intensity });
          if (theatreManager.isUiVisible()) {
            engine.setPlaying(false);
            engine.applyFrame(vals.normalizedTime);
            setNormalizedTime(vals.normalizedTime);
          }
        }
      );
    });

    return () => {
      theatreManager.detach();
      engine.dispose();
      engineRef.current = null;
    };
  }, [target]);

  const switchWorkspace = (next: Workspace) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setAnimationEnabled(next === 'animate');
    if (next === 'animate') {
      engine.setPlaying(true);
    } else {
      setShowSkeleton(false);
      if (theatreManager.isUiVisible()) setTheatreVisible(theatreManager.toggleUi());
    }
  };

  /** Un solo "Guardar": escena (objetos, luz, cámaras) + keyframes del esqueleto + Theatre.js. */
  const handleSaveAll = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      await engine.saveCurrentScene();
      if (keyframeTracks.length > 0) await engine.saveCurrentKeyframes();
      await theatreManager.saveCurrentState().catch(() => false);
      showToast('Guardado');
    } catch (err) {
      showToast(err instanceof Error ? `No se pudo guardar: ${err.message}` : 'No se pudo guardar');
    }
  };

  // Ctrl/Cmd + S guarda todo (siempre con la versión más reciente del handler).
  const saveAllRef = useRef(handleSaveAll);
  saveAllRef.current = handleSaveAll;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveAllRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleCopyCameraCode = async () => {
    if (!engineRef.current) return;
    const code = engineRef.current.getThreeJsCameraSnippet();
    await navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleImportGlbClick = () => {
    fileInputRef.current?.click();
  };

  const handleGlbFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !engineRef.current) return;
    try {
      const name = await importExternalGlbFile(engineRef.current, file);
      showToast(`Importado .glb: ${name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al importar .glb');
    }
  };

  const handleCaptureScreenshot = async () => {
    if (!engineRef.current) return;
    try {
      const blob = await engineRef.current.captureScreenshotPng(aspectRatio);
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const stamp = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const safeId = target.id.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filename = `${safeId}_captura_${stamp}.png`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      void saveExportToDisk(filename, blob).catch(() => null);
      showToast(`Captura descargada: ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al capturar pantalla');
    }
  };

  const toggleStats = () => {
    setShowStats((prev) => {
      window.localStorage.setItem(STATS_STORAGE_KEY, prev ? '0' : '1');
      return !prev;
    });
  };

  const selectedObj = objects.find((o) => o.instanceId === selectedId) ?? null;
  const isAnimating = workspace === 'animate';
  const showAnimationPicker = modelAnimations.length > 0 && target.kind !== 'scene';
  const sceneControls = target.kind === 'scene' ? getSceneById(target.id)?.controls : undefined;
  const animationControls = sceneControls ?? activeAnimDef?.controls ?? [];
  const showAnimationSection = isAnimating && (showAnimationPicker || animationControls.length > 0);

  return (
    <div className="h-screen w-screen overflow-hidden bg-zinc-950 text-zinc-100 flex flex-col select-none">
      {/* Barra superior */}
      <header className="h-13 shrink-0 border-b border-zinc-800 bg-zinc-950 px-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-zinc-100 truncate">{assetName}</h1>
            <p className="text-[11px] text-zinc-500 truncate">
              {KIND_LABEL[target.kind]} · <span className="font-mono">{target.id}</span>
            </p>
          </div>
        </div>

        {/* Modo de trabajo */}
        <div className="flex justify-center">
          {canAnimate && (
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
              <button
                type="button"
                onClick={() => switchWorkspace('view')}
                title="Ver el asset quieto, sin línea de tiempo"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  workspace === 'view' ? 'bg-zinc-700 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Ver
              </button>
              <button
                type="button"
                onClick={() => switchWorkspace('animate')}
                title="Línea de tiempo, keyframes y animación"
                className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  workspace === 'animate' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                Animar
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          {isAnimating && (
            <button
              type="button"
              onClick={() => setTheatreVisible(theatreManager.toggleUi())}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                theatreVisible
                  ? 'border-purple-500/60 bg-purple-500/20 text-purple-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
              title="Abrir / ocultar el editor de Theatre.js (cámara, velocidad, intensidad)"
            >
              <Sliders className="w-3.5 h-3.5" />
              Theatre.js
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowShortcuts(true)}
            className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
            title="Atajos de teclado"
          >
            <Keyboard className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
            title="Guarda la escena, las cámaras y los keyframes (Ctrl+S)"
          >
            <Save className="w-3.5 h-3.5" />
            Guardar
          </button>

          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Panel izquierdo: objetos y herramientas */}
        <aside className="w-64 shrink-0 border-r border-zinc-800 bg-zinc-950/95 flex flex-col min-h-0">
          <div className="p-3 border-b border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Objetos
              </span>
              <button
                type="button"
                onClick={() => setShowAddDrawer((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 px-2 py-1 text-[11px] font-medium cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Añadir
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { mode: 'translate', label: 'Mover', key: 'W', icon: Move },
                  { mode: 'rotate', label: 'Rotar', key: 'E', icon: RotateCw },
                  { mode: 'scale', label: 'Escalar', key: 'R', icon: Maximize2 },
                ] as const
              ).map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.mode}
                    type="button"
                    title={`${tool.label} (${tool.key})`}
                    onClick={() => {
                      setTransformMode(tool.mode);
                      engineRef.current?.setTransformMode(tool.mode);
                    }}
                    className={`flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[10px] border cursor-pointer ${
                      transformMode === tool.mode
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tool.label}
                  </button>
                );
              })}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf"
              className="hidden"
              onChange={(e) => void handleGlbFileSelected(e)}
            />
            <button
              type="button"
              onClick={handleImportGlbClick}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-xs text-zinc-300 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              Importar .glb
            </button>
          </div>

          {showAddDrawer && (
            <div className="p-3 border-b border-zinc-800 bg-zinc-900/70 space-y-2 max-h-72 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-amber-300">Insertar desde la biblioteca</span>
                <button
                  type="button"
                  onClick={() => setShowAddDrawer(false)}
                  className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1.5">
                {availableModels.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      engineRef.current?.addModelObject(m.id);
                      showToast(`Añadido: ${m.name}`);
                    }}
                    className="w-full text-left rounded-lg border border-zinc-800 bg-zinc-950/70 hover:border-amber-500/50 px-2.5 py-1.5 text-xs text-zinc-200 flex items-center justify-between cursor-pointer"
                  >
                    <span className="truncate">{m.name}</span>
                    <Plus className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="p-3 flex-1 min-h-0 space-y-1.5 overflow-y-auto">
            {objects.map((obj) => {
              const isSelected = obj.instanceId === selectedId;
              return (
                <button
                  key={obj.instanceId}
                  type="button"
                  onClick={() => engineRef.current?.selectObject(obj.instanceId)}
                  className={`w-full text-left rounded-lg px-2.5 py-2 text-xs flex items-center justify-between border transition cursor-pointer ${
                    isSelected
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                      : 'border-transparent bg-zinc-900/60 text-zinc-300 hover:bg-zinc-900'
                  }`}
                >
                  <span className="truncate">{obj.name}</span>
                  {obj.assetType === 'external-glb' && (
                    <span className="text-[10px] font-mono text-zinc-500 ml-2">.glb</span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedObj && (
            <div className="p-3 border-t border-zinc-800 bg-zinc-900/50 space-y-2">
              <div className="text-[11px] font-medium text-zinc-300 truncate">
                Seleccionado: <span className="text-amber-300">{selectedObj.name}</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => engineRef.current?.duplicateSelectedObject()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 py-1.5 text-[11px] text-zinc-200 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Duplicar
                </button>
                <button
                  type="button"
                  disabled={selectedObj.removable === false}
                  onClick={() => engineRef.current?.deleteSelectedObject()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 disabled:opacity-40 py-1.5 text-[11px] text-red-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Eliminar
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Centro: viewport 3D + línea de tiempo */}
        <main className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          <div
            className={`relative flex-1 min-h-0 ${
              lighting === 'transparent' ? 'checkerboard-bg' : 'bg-zinc-950'
            }`}
          >
            <div ref={viewportRef} className="w-full h-full" />
            <ViewportOverlays aspectRatio={aspectRatio} showRuleOfThirds={showRuleOfThirds} />

            {showStats && (
              <div className="pointer-events-none absolute top-3 left-3 rounded-lg bg-zinc-950/75 border border-zinc-800/80 backdrop-blur px-2.5 py-1.5 text-[10px] font-mono text-zinc-300 space-y-0.5">
                <div>
                  Triángulos: <span className="text-zinc-100">{telemetry.triangles.toLocaleString()}</span> ·
                  Draw calls: <span className="text-zinc-100">{telemetry.drawCalls}</span>
                </div>
                <div>
                  Cámara: [{telemetry.cameraPos.join(', ')}] → [{telemetry.cameraTarget.join(', ')}]
                </div>
                <div>
                  FOV: {telemetry.fov}° · FX: {telemetry.hasFx ? 'Sí' : 'No'} · Niebla:{' '}
                  {telemetry.hasFog ? 'Sí' : 'No'}
                </div>
              </div>
            )}

            <div className="absolute top-3 right-3 flex flex-col items-end gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCaptureScreenshot()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/85 hover:bg-zinc-900 hover:border-amber-500/50 backdrop-blur px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 shadow-lg transition cursor-pointer"
                  title="Guardar captura PNG de lo que ves (sin gizmos y respetando encuadre/alpha)"
                >
                  <Camera className="w-3.5 h-3.5 text-amber-400" />
                  Captura
                </button>

                <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-950/85 backdrop-blur p-0.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.setCameraNavMode('orbit')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      cameraNavMode === 'orbit'
                        ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                    title="Girar alrededor del objetivo (F)"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Órbita
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.setCameraNavMode('first-person')}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      cameraNavMode === 'first-person'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                    title="Volar por la escena como en Sketchfab (F)"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    1ª Persona
                  </button>
                </div>
              </div>

              {statusToast && (
                <div className="rounded-lg bg-zinc-900 border border-amber-500/40 px-3 py-2 text-xs text-amber-200 shadow-lg">
                  {statusToast}
                </div>
              )}
            </div>

            {cameraNavMode === 'first-person' && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-zinc-950/85 border border-amber-500/40 backdrop-blur px-3.5 py-1 text-[11px] text-zinc-200 shadow-lg whitespace-nowrap">
                <span className="text-amber-400 font-semibold">1ª Persona</span> · Arrastra para
                mirar · <code className="text-zinc-300">WASD / Flechas</code> ·{' '}
                <code className="text-zinc-300">Q / E</code> bajar/subir · Rueda avanzar ·{' '}
                <code className="text-zinc-300">Shift</code> turbo ·{' '}
                <code className="text-zinc-300">F</code> Órbita
              </div>
            )}
          </div>

          {isAnimating && (
            <KeyframeTimeline
              playing={playing}
              normalizedTime={normalizedTime}
              durationSec={durationSec}
              fps={fps}
              speed={speed}
              animationMode={animationMode}
              tracks={keyframeTracks}
              selectedBoneKey={selectedBoneKey}
              boneReadout={boneReadout}
              autoKey={autoKey}
              showSkeleton={showSkeleton}
              canBake={activeAnimId !== null || target.kind === 'scene'}
              canUndo={keyframeHistory.canUndo}
              canRedo={keyframeHistory.canRedo}
              defaultExpanded={target.kind !== 'scene'}
              onTogglePlay={() => engineRef.current?.setPlaying(!playing)}
              onScrub={(val) => {
                engineRef.current?.setPlaying(false);
                engineRef.current?.applyFrame(val);
                setNormalizedTime(val);
              }}
              onSpeedChange={(s) => {
                setSpeed(s);
                engineRef.current?.setPlaybackSpeed(s);
              }}
              onDurationChange={(sec) => engineRef.current?.setDurationSec(sec)}
              onFpsChange={setFps}
              onModeChange={(m) => engineRef.current?.setAnimationMode(m)}
              onBakeProcedural={(count) => {
                engineRef.current?.bakeProceduralToKeyframes(count);
                engineRef.current?.setShowSkeleton(true);
                setShowSkeleton(true);
                showToast(`Animación convertida en ${count} poses editables por hueso`);
              }}
              onToggleAutoKey={() => {
                const next = !autoKey;
                setAutoKey(next);
                engineRef.current?.setAutoKey(next);
              }}
              onToggleSkeleton={() => {
                const next = !showSkeleton;
                setShowSkeleton(next);
                engineRef.current?.setShowSkeleton(next);
              }}
              onSelectBone={(boneKey) => {
                engineRef.current?.selectBone(boneKey);
                if (boneKey && !showSkeleton) {
                  setShowSkeleton(true);
                  engineRef.current?.setShowSkeleton(true);
                }
              }}
              onUpsertKeyframe={(boneKey) => {
                engineRef.current?.setAnimationMode('keyframes');
                engineRef.current?.upsertBoneKeyframe(boneKey);
              }}
              onUpdateBoneTransform={(boneKey, pos, rotDeg) => {
                engineRef.current?.setAnimationMode('keyframes');
                engineRef.current?.updateBoneTransform(boneKey, pos, rotDeg);
              }}
              onBeginEdit={() => engineRef.current?.beginKeyframeEdit()}
              onPreviewTracks={(tracks) => engineRef.current?.previewKeyframeTracks(tracks)}
              onCommitTracks={(tracks) => engineRef.current?.commitKeyframeTracks(tracks)}
              onUndo={() => engineRef.current?.undoKeyframes()}
              onRedo={() => engineRef.current?.redoKeyframes()}
            />
          )}
        </main>

        {/* Panel derecho: animación, luz, cámara y vista */}
        <aside className="w-72 shrink-0 border-l border-zinc-800 bg-zinc-950/95 overflow-y-auto">
          {showAnimationSection && (
            <PanelSection id="animation" title="Animación" icon={<Film className="w-3.5 h-3.5" />}>
              {showAnimationPicker && (
                <select
                  value={activeAnimId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value || null;
                    setActiveAnimId(id);
                    engineRef.current?.setActiveAnimation(id);
                  }}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  {modelAnimations.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}

              {animationControls.map((ctrl) => {
                const val = animValues[ctrl.key] ?? ctrl.defaultValue;
                if (ctrl.type === 'boolean') {
                  return (
                    <label
                      key={ctrl.key}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-200 cursor-pointer"
                    >
                      <span>{ctrl.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(val)}
                        onChange={(e) => {
                          setAnimValues({ ...animValues, [ctrl.key]: e.target.checked });
                          engineRef.current?.setAnimationOptions({ [ctrl.key]: e.target.checked });
                        }}
                        className="accent-amber-500"
                      />
                    </label>
                  );
                }
                return (
                  <div key={ctrl.key}>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>{ctrl.label}</span>
                      <span className="font-mono text-zinc-200">{Number(val).toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min ?? 0}
                      max={ctrl.max ?? 2}
                      step={ctrl.step ?? 0.1}
                      value={Number(val)}
                      onChange={(e) => {
                        const num = parseFloat(e.target.value);
                        setAnimValues({ ...animValues, [ctrl.key]: num });
                        engineRef.current?.setAnimationOptions({ [ctrl.key]: num });
                      }}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </div>
                );
              })}
            </PanelSection>
          )}

          <PanelSection id="lighting" title="Fondo e iluminación" icon={<Sun className="w-3.5 h-3.5" />}>
            <div className="grid grid-cols-2 gap-1.5">
              {LIGHTING_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setLighting(p.id);
                    engineRef.current?.setLightingPreset(p.id);
                  }}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] text-left cursor-pointer ${
                    lighting === p.id
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-sm shrink-0 border border-white/20 ${
                      p.swatch === 'transparent' ? 'checkerboard-bg' : ''
                    }`}
                    style={p.swatch === 'transparent' ? undefined : { backgroundColor: p.swatch }}
                  />
                  <span className="truncate">{p.label}</span>
                </button>
              ))}
            </div>
          </PanelSection>

          <PanelSection id="camera" title="Cámara y encuadre" icon={<Camera className="w-3.5 h-3.5" />}>
            <div>
              <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                <span>Campo de visión (FOV)</span>
                <span className="font-mono text-zinc-200">{telemetry.fov}°</span>
              </div>
              <input
                type="range"
                min={18}
                max={85}
                step={1}
                value={telemetry.fov}
                onChange={(e) => engineRef.current?.setFov(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            {cameraNavMode === 'first-person' && (
              <div>
                <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                  <span>Velocidad en 1ª persona</span>
                  <span className="font-mono text-amber-300">{fpsSpeed.toFixed(1)} m/s</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={fpsSpeed}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setFpsSpeed(val);
                    engineRef.current?.setFpsSpeed(val);
                  }}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            )}

            <div>
              <span className="block text-[11px] text-zinc-400 mb-1.5">Relación de aspecto</span>
              <SegmentedControl value={aspectRatio} options={ASPECT_OPTIONS} onChange={setAspectRatio} />
            </div>

            <ToggleRow
              icon={<Grid className="w-3.5 h-3.5" />}
              label="Regla de tercios"
              checked={showRuleOfThirds}
              onChange={() => setShowRuleOfThirds((v) => !v)}
            />

            <div className="space-y-2">
              <span className="block text-[11px] text-zinc-400">Ángulos guardados</span>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={bookmarkName}
                  onChange={(e) => setBookmarkName(e.target.value)}
                  placeholder="Nombre del ángulo..."
                  className="flex-1 min-w-0 rounded-md bg-zinc-900 border border-zinc-800 px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!engineRef.current) return;
                    const name = bookmarkName.trim() || `Ángulo ${bookmarks.length + 1}`;
                    setBookmarks(engineRef.current.addCameraBookmark(name));
                    setBookmarkName('');
                  }}
                  className="rounded-md bg-sky-500/20 border border-sky-500/40 text-sky-300 px-2 py-1 text-xs cursor-pointer"
                  title="Guardar el ángulo actual"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                </button>
              </div>
              {bookmarks.length > 0 && (
                <div className="space-y-1">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between rounded-md bg-zinc-900 border border-zinc-800 px-2 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => engineRef.current?.setCamera(bm.position, bm.target, bm.fov)}
                        className="text-left text-zinc-200 hover:text-amber-300 truncate flex-1 cursor-pointer"
                      >
                        {bm.name} ({bm.fov}°)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!engineRef.current) return;
                          setBookmarks(engineRef.current.deleteCameraBookmark(bm.id));
                        }}
                        className="text-zinc-500 hover:text-red-400 ml-1 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleCopyCameraCode()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-1.5 text-xs text-zinc-300 cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Código copiado
                </>
              ) : (
                <>
                  <Code2 className="w-3.5 h-3.5 text-zinc-400" />
                  Copiar cámara (código Three.js)
                </>
              )}
            </button>
          </PanelSection>

          <PanelSection id="view" title="Vista" icon={<Monitor className="w-3.5 h-3.5" />}>
            <div>
              <span className="block text-[11px] text-zinc-400 mb-1.5">Sombreado</span>
              <SegmentedControl
                value={shadingMode}
                options={SHADING_OPTIONS}
                onChange={(mode) => {
                  setShadingMode(mode);
                  engineRef.current?.setShadingMode(mode);
                }}
              />
            </div>
            <div>
              <span className="block text-[11px] text-zinc-400 mb-1.5">Nivel de detalle</span>
              <SegmentedControl
                value={detailLevel}
                options={DETAIL_OPTIONS}
                onChange={(lvl) => {
                  setDetailLevel(lvl);
                  engineRef.current?.setDetailLevel(lvl);
                }}
              />
              <p className="mt-1.5 text-[10px] text-zinc-500 leading-snug">
                Opcional. Solo cambia los modelos que traen versiones más ligeras.
              </p>
            </div>
            <ToggleRow
              icon={<Code2 className="w-3.5 h-3.5" />}
              label="Datos técnicos (triángulos, cámara)"
              checked={showStats}
              onChange={toggleStats}
            />
          </PanelSection>
        </aside>
      </div>

      <ExportModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        engine={engineRef.current}
        assetId={target.id}
        aspectRatio={aspectRatio}
        lightingPreset={lighting}
        defaultDurationSec={durationSec}
        defaultFps={fps}
        hasFx={telemetry.hasFx}
        hasFog={telemetry.hasFog}
        staticPose={workspace === 'view' && canAnimate}
        onSwitchToAnimate={() => switchWorkspace('animate')}
      />
      <ShortcutsModal open={showShortcuts} onClose={() => setShowShortcuts(false)} />
    </div>
  );
}

function ToggleRow({
  icon,
  label,
  checked,
  onChange,
}: {
  icon: React.ReactNode;
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className="w-full inline-flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 cursor-pointer"
    >
      <span className="inline-flex items-center gap-1.5 text-left">
        {icon}
        {label}
      </span>
      <span
        className={`relative h-4 w-7 shrink-0 rounded-full transition ${checked ? 'bg-amber-500' : 'bg-zinc-700'}`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
            checked ? 'left-3.5' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}
