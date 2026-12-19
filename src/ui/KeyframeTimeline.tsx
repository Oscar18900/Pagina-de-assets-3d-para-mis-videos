import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Flame,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  SkipBack,
  SkipForward,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { BoneKeyframe, KeyframeEasing, SkeletonKeyframeTrack } from '../assets/types';
import {
  allKeyframeRefs,
  clampSelectionDelta,
  copyKeyframes,
  deleteKeyframes,
  keyframeRef,
  moveKeyframesBy,
  pasteKeyframes,
  setKeyframesEasing,
  type CopiedKeyframe,
  type KeyframeRef,
} from '../studio/keyframeEditing';
import { getBoneFriendlyLabel } from '../studio/keyframeTrackSystem';
import type { AnimationMode, BoneTransformReadout } from '../studio/StudioEngine';

// Medidas del Dope Sheet (px).
const NAME_W = 232;
const ROW_H = 24;
const RULER_H = 26;
const PAD_L = 10; // margen para que el keyframe del cuadro 0 no quede tapado
const PAD_R = 16;
const MIN_ZOOM = 1;
const MAX_ZOOM = 40;

export const TIMELINE_FPS_OPTIONS = [24, 30, 60] as const;

const EASING_LABEL: Record<KeyframeEasing, string> = {
  'ease-in-out': 'Suave (Easy Ease)',
  linear: 'Lineal',
  hold: 'Mantener (Hold)',
};

// Forma de cada keyframe según su interpolación (como en After Effects).
const EASING_SHAPE: Record<KeyframeEasing, React.CSSProperties> = {
  'ease-in-out': { clipPath: 'polygon(0 0, 100% 0, 50% 50%, 100% 100%, 0 100%, 50% 50%)' }, // reloj de arena
  linear: { clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' }, // rombo
  hold: { clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' }, // cuadrado
};

/** Portapapeles compartido entre aperturas del estudio (copiar en un asset, pegar en otro). */
let keyframeClipboard: CopiedKeyframe[] = [];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Timecode estilo After Effects: h:mm:ss:ff */
function formatTimecode(frame: number, fps: number): string {
  const totalSec = Math.floor(frame / fps);
  const ff = frame % fps;
  return `${Math.floor(totalSec / 3600)}:${pad2(Math.floor(totalSec / 60) % 60)}:${pad2(totalSec % 60)}:${pad2(ff)}`;
}

/** Etiqueta de la regla: segundos enteros como "1s", cuadros intermedios como "15f". */
function formatRulerLabel(frame: number, fps: number): string {
  const ff = frame % fps;
  return ff === 0 ? `${frame / fps}s` : `${ff}f`;
}

function pickLabelStep(pxPerFrame: number, fps: number): number {
  const candidates = [1, 2, 5, 10, Math.round(fps / 2), fps, fps * 2, fps * 5, fps * 10, fps * 30, fps * 60]
    .filter((v, i, arr) => v > 0 && arr.indexOf(v) === i)
    .sort((a, b) => a - b);
  return candidates.find((step) => step * pxPerFrame >= 56) ?? candidates[candidates.length - 1];
}

interface MenuState {
  x: number;
  y: number;
  kind: 'key' | 'lane';
  boneKey?: string;
  time?: number;
}

interface KeyframeTimelineProps {
  playing: boolean;
  normalizedTime: number;
  durationSec: number;
  fps: number;
  speed: number;
  animationMode: AnimationMode;
  tracks: SkeletonKeyframeTrack[];
  selectedBoneKey: string | null;
  boneReadout: BoneTransformReadout | null;
  autoKey: boolean;
  showSkeleton: boolean;
  /** Hay una animación por código que se puede convertir a keyframes. */
  canBake: boolean;
  canUndo: boolean;
  canRedo: boolean;
  defaultExpanded?: boolean;
  onTogglePlay: () => void;
  onScrub: (t: number) => void;
  onSpeedChange: (speed: number) => void;
  onDurationChange: (seconds: number) => void;
  onFpsChange: (fps: number) => void;
  onModeChange: (mode: AnimationMode) => void;
  onBakeProcedural: (sampleCount: number) => void;
  onToggleAutoKey: () => void;
  onToggleSkeleton: () => void;
  onSelectBone: (boneKey: string | null) => void;
  onUpsertKeyframe: (boneKey: string) => void;
  onUpdateBoneTransform: (
    boneKey: string,
    pos: [number, number, number],
    rotDeg: [number, number, number]
  ) => void;
  /** Al empezar a arrastrar keyframes (guarda un paso de deshacer). */
  onBeginEdit: () => void;
  /** Cambio en vivo mientras se arrastra (sin historial). */
  onPreviewTracks: (tracks: SkeletonKeyframeTrack[]) => void;
  /** Cambio terminado (se puede deshacer). */
  onCommitTracks: (tracks: SkeletonKeyframeTrack[]) => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function KeyframeTimeline(props: KeyframeTimelineProps) {
  const {
    playing,
    normalizedTime,
    durationSec,
    fps,
    speed,
    animationMode,
    tracks,
    selectedBoneKey,
    boneReadout,
    autoKey,
    showSkeleton,
    canBake,
    canUndo,
    canRedo,
    defaultExpanded = false,
    onTogglePlay,
    onScrub,
    onSpeedChange,
    onDurationChange,
    onFpsChange,
    onModeChange,
    onBakeProcedural,
    onToggleAutoKey,
    onToggleSkeleton,
    onSelectBone,
    onUpsertKeyframe,
    onUpdateBoneTransform,
    onBeginEdit,
    onPreviewTracks,
    onCommitTracks,
    onUndo,
    onRedo,
  } = props;

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [boneFilter, setBoneFilter] = useState<'animated' | 'all'>('animated');
  const [sampleCount, setSampleCount] = useState<number>(9);
  const [selection, setSelection] = useState<Set<KeyframeRef>>(() => new Set());
  const [zoom, setZoom] = useState(1);
  const [laneBaseW, setLaneBaseW] = useState(600);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [dragTime, setDragTime] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [durationDraft, setDurationDraft] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  /** true si lo último que se clicó fue la línea de tiempo (activa Ctrl+C/V/A, Re Pág...). */
  const activeRef = useRef(false);
  const pendingScrollRef = useRef<number | null>(null);

  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const lastFrame = Math.max(0, totalFrames - 1);
  const laneW = Math.max(240, laneBaseW * zoom);
  const pxPerFrame = laneW / totalFrames;
  const halfFrame = 0.5 / totalFrames;
  const currentFrame = Math.min(lastFrame, Math.round(normalizedTime * totalFrames));
  const labelStep = pickLabelStep(pxPerFrame, fps);
  const minorStep = pxPerFrame >= 6 ? 1 : Math.max(1, Math.round(labelStep / 5));

  const visibleTracks = useMemo(() => {
    if (boneFilter === 'all') return tracks;
    const animated = tracks.filter((tr) => tr.keyframes.length > 1);
    return animated.length > 0 ? animated : tracks;
  }, [tracks, boneFilter]);

  // Tiempos con keyframe en cualquier hueso visible (fila "Resumen" y saltos J/K).
  const summaryTimes = useMemo(() => {
    const map = new Map<number, KeyframeRef[]>();
    for (const tr of visibleTracks) {
      for (const k of tr.keyframes) {
        const t = Number(k.time.toFixed(4));
        const list = map.get(t) ?? [];
        list.push(keyframeRef(tr.boneKey, k.id));
        map.set(t, list);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [visibleTracks]);

  // Si un keyframe deja de existir (borrado, deshacer...), sale de la selección.
  useEffect(() => {
    setSelection((prev) => {
      if (prev.size === 0) return prev;
      const valid = allKeyframeRefs(tracks);
      const next = new Set<KeyframeRef>();
      prev.forEach((ref) => {
        if (valid.has(ref)) next.add(ref);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [tracks]);

  // Ancho disponible para los carriles.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setLaneBaseW(Math.max(200, el.clientWidth - NAME_W - PAD_L - PAD_R));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded]);

  // Al hacer zoom, mantener fijo el punto bajo el ratón / cabezal.
  useLayoutEffect(() => {
    if (pendingScrollRef.current !== null && scrollRef.current) {
      scrollRef.current.scrollLeft = Math.max(0, pendingScrollRef.current);
      pendingScrollRef.current = null;
    }
  }, [zoom]);

  // Seguir al cabezal mientras reproduce con zoom.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom <= 1 || !playing) return;
    const x = PAD_L + normalizedTime * laneW;
    const visibleW = el.clientWidth - NAME_W;
    if (x < el.scrollLeft || x > el.scrollLeft + visibleW - 20) {
      el.scrollLeft = Math.max(0, x - 40);
    }
  }, [normalizedTime, playing, zoom, laneW]);

  // ---- Utilidades de tiempo ----
  const snapTime = (t: number) => Math.round(Math.min(1, Math.max(0, t)) * totalFrames) / totalFrames;
  const scrubTo = (t: number) => onScrub(Math.min(snapTime(t), lastFrame / totalFrames));
  const scrubFrame = (frame: number) => scrubTo(Math.min(lastFrame, Math.max(0, frame)) / totalFrames);

  const contentXToTime = (clientX: number): number => {
    const el = rowsRef.current ?? scrollRef.current;
    if (!el) return normalizedTime;
    const rect = el.getBoundingClientRect();
    return (clientX - rect.left - NAME_W - PAD_L) / laneW;
  };

  const zoomTo = (nextZoom: number, anchorTime: number, anchorOffsetPx: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    if (z === zoom) return;
    const nextLaneW = Math.max(240, laneBaseW * z);
    pendingScrollRef.current = PAD_L + anchorTime * nextLaneW - anchorOffsetPx;
    setZoom(z);
  };

  const zoomAroundPlayhead = (factor: number) => {
    const el = scrollRef.current;
    const offset = el ? PAD_L + normalizedTime * laneW - el.scrollLeft : 0;
    zoomTo(zoom * factor, normalizedTime, offset);
  };

  // ---- Operaciones sobre la selección ----
  const commit = (next: SkeletonKeyframeTrack[]) => onCommitTracks(next);

  const deleteSelected = () => {
    if (selection.size === 0) return;
    commit(deleteKeyframes(tracks, selection));
    setSelection(new Set());
  };

  const applyEasing = (easing: KeyframeEasing) => {
    if (selection.size === 0) return;
    commit(setKeyframesEasing(tracks, selection, easing));
  };

  const copySelected = () => {
    if (selection.size === 0) return;
    keyframeClipboard = copyKeyframes(tracks, selection);
  };

  const pasteAtPlayhead = () => {
    if (keyframeClipboard.length === 0) return;
    const { tracks: next, pasted } = pasteKeyframes(
      tracks,
      keyframeClipboard,
      snapTime(normalizedTime),
      halfFrame
    );
    if (pasted.size === 0) return;
    commit(next);
    setSelection(pasted);
  };

  const selectAll = () => setSelection(allKeyframeRefs(visibleTracks));

  const jumpToKeyframe = (dir: -1 | 1, track?: SkeletonKeyframeTrack) => {
    const times = track ? track.keyframes.map((k) => k.time) : summaryTimes.map(([t]) => t);
    const frames = Array.from(new Set(times.map((t) => Math.round(t * totalFrames)))).sort((a, b) => a - b);
    const target =
      dir < 0 ? [...frames].reverse().find((f) => f < currentFrame) : frames.find((f) => f > currentFrame);
    if (target !== undefined) scrubFrame(target);
  };

  const keyAtPlayhead = (tr: SkeletonKeyframeTrack): BoneKeyframe | undefined =>
    tr.keyframes.find((k) => Math.abs(k.time - currentFrame / totalFrames) <= halfFrame);

  /** Navegador de keyframes de la fila (como el ◆ de AE): añade o quita el keyframe en el cabezal. */
  const toggleKeyAtPlayhead = (tr: SkeletonKeyframeTrack) => {
    const existing = keyAtPlayhead(tr);
    if (existing && tr.keyframes.length > 1) {
      commit(deleteKeyframes(tracks, new Set([keyframeRef(tr.boneKey, existing.id)])));
    } else {
      onSelectBone(tr.boneKey);
      onUpsertKeyframe(tr.boneKey);
    }
  };

  // ---- Arrastre de keyframes ----
  const normalizedTimeRef = useRef(normalizedTime);
  normalizedTimeRef.current = normalizedTime;

  const startKeyDrag = (
    e: React.PointerEvent,
    primaryTime: number,
    dragSelection: Set<KeyframeRef>,
    onClickWithoutMove: () => void
  ) => {
    const base = tracks;
    const startX = e.clientX;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) {
        moved = true;
        onBeginEdit();
      }
      let delta = Math.round(dx / pxPerFrame) / totalFrames;
      // Imán: si pasa cerca del cabezal, se pega a él.
      const playhead = normalizedTimeRef.current;
      if (Math.abs(primaryTime + dx / laneW - playhead) * laneW < 6) delta = playhead - primaryTime;
      delta = clampSelectionDelta(base, dragSelection, delta);
      onPreviewTracks(moveKeyframesBy(base, dragSelection, delta, halfFrame * 0.999));
      setDragTime(primaryTime + delta);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragTime(null);
      if (!moved) onClickWithoutMove();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onKeyPointerDown = (e: React.PointerEvent, boneKey: string, kf: BoneKeyframe) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setMenu(null);
    const ref = keyframeRef(boneKey, kf.id);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    let next = new Set(selection);
    let removeOnClick = false;
    if (additive) {
      if (next.has(ref)) removeOnClick = true;
      else next.add(ref);
    } else if (!next.has(ref)) {
      next = new Set([ref]);
    }
    setSelection(next);
    if (boneKey !== selectedBoneKey) onSelectBone(boneKey);

    startKeyDrag(e, kf.time, next, () => {
      if (removeOnClick) {
        const reduced = new Set(next);
        reduced.delete(ref);
        setSelection(reduced);
      } else if (!additive) {
        setSelection(new Set([ref]));
      }
    });
  };

  const onSummaryPointerDown = (e: React.PointerEvent, time: number, refs: KeyframeRef[]) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setMenu(null);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const allSelected = refs.every((r) => selection.has(r));
    const next = additive || allSelected ? new Set([...selection, ...refs]) : new Set(refs);
    setSelection(next);
    startKeyDrag(e, time, next, () => {
      if (!additive) setSelection(new Set(refs));
    });
  };

  const onKeyContextMenu = (e: React.MouseEvent, boneKey: string, kf: BoneKeyframe) => {
    e.preventDefault();
    e.stopPropagation();
    const ref = keyframeRef(boneKey, kf.id);
    if (!selection.has(ref)) setSelection(new Set([ref]));
    setMenu({ x: e.clientX, y: e.clientY, kind: 'key', boneKey, time: kf.time });
  };

  // ---- Selección por recuadro (arrastrar en vacío) ----
  const onLanesPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const rows = rowsRef.current;
    if (!rows) return;
    const rect = rows.getBoundingClientRect();
    const x0 = e.clientX - rect.left - NAME_W - PAD_L;
    const y0 = e.clientY - rect.top;
    if (e.clientX - rect.left < NAME_W) return; // columna de nombres
    e.preventDefault();
    setMenu(null);

    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const initial = additive ? new Set(selection) : new Set<KeyframeRef>();
    const tracksAtStart = visibleTracks;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const r = rows.getBoundingClientRect();
      const x1 = ev.clientX - r.left - NAME_W - PAD_L;
      const y1 = ev.clientY - r.top;
      if (!moved && Math.hypot(x1 - x0, y1 - y0) < 3) return;
      moved = true;
      setMarquee({ x0, y0, x1, y1 });
      const minX = Math.min(x0, x1) - 5;
      const maxX = Math.max(x0, x1) + 5;
      const minY = Math.min(y0, y1) - 5;
      const maxY = Math.max(y0, y1) + 5;
      const next = new Set(initial);
      tracksAtStart.forEach((tr, i) => {
        const cy = (i + 1) * ROW_H + ROW_H / 2; // +1: la fila "Resumen" va primero
        if (cy < minY || cy > maxY) return;
        for (const k of tr.keyframes) {
          const cx = k.time * laneW;
          if (cx >= minX && cx <= maxX) next.add(keyframeRef(tr.boneKey, k.id));
        }
      });
      setSelection(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setMarquee(null);
      if (!moved && !additive) setSelection(new Set());
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onLanesContextMenu = (e: React.MouseEvent) => {
    const rows = rowsRef.current;
    if (!rows) return;
    const rect = rows.getBoundingClientRect();
    if (e.clientX - rect.left < NAME_W) return;
    e.preventDefault();
    const rowIndex = Math.floor((e.clientY - rect.top) / ROW_H) - 1;
    const track = visibleTracks[rowIndex];
    setMenu({
      x: e.clientX,
      y: e.clientY,
      kind: 'lane',
      boneKey: track?.boneKey,
      time: snapTime(contentXToTime(e.clientX)),
    });
  };

  const onRulerPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setMenu(null);
    scrubTo(contentXToTime(e.clientX));
    const onMove = (ev: PointerEvent) => scrubTo(contentXToTime(ev.clientX));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // ---- Zoom con Alt/Ctrl + rueda ----
  const zoomStateRef = useRef({ zoom, laneW });
  zoomStateRef.current = { zoom, laneW };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.altKey && !e.ctrlKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const offset = e.clientX - rect.left - NAME_W;
      const { zoom: z, laneW: lw } = zoomStateRef.current;
      const t = (el.scrollLeft + offset - PAD_L) / lw;
      zoomToRef.current(z * (e.deltaY < 0 ? 1.25 : 1 / 1.25), Math.min(1, Math.max(0, t)), offset);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [expanded]);

  // ---- Teclado (fase de captura para ganarle al visor 3D) ----
  const keyHandlersRef = useRef({
    deleteSelected,
    applyEasing,
    copySelected,
    pasteAtPlayhead,
    selectAll,
    jumpToKeyframe,
    scrubFrame,
    zoomAroundPlayhead,
    hasSelection: selection.size > 0,
    currentFrame,
    lastFrame,
  });
  keyHandlersRef.current = {
    deleteSelected,
    applyEasing,
    copySelected,
    pasteAtPlayhead,
    selectAll,
    jumpToKeyframe,
    scrubFrame,
    zoomAroundPlayhead,
    hasSelection: selection.size > 0,
    currentFrame,
    lastFrame,
  };
  const undoRedoRef = useRef({ onUndo, onRedo });
  undoRedoRef.current = { onUndo, onRedo };

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      activeRef.current = Boolean(rootRef.current?.contains(e.target as Node));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable) return;

      const h = keyHandlersRef.current;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const consume = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };

      if (ctrl && key === 'z' && !e.shiftKey) return consume(), undoRedoRef.current.onUndo();
      if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) return consume(), undoRedoRef.current.onRedo();
      if ((key === 'delete' || key === 'backspace') && h.hasSelection) return consume(), h.deleteSelected();
      if (key === 'escape') {
        setMenu(null);
        if (h.hasSelection) setSelection(new Set());
        return;
      }
      if (key === 'f9' && h.hasSelection) return consume(), h.applyEasing('ease-in-out');
      if (ctrl && e.altKey && key === 'h' && h.hasSelection) return consume(), h.applyEasing('hold');
      if (!ctrl && !e.altKey && key === 'j') return consume(), h.jumpToKeyframe(-1);
      if (!ctrl && !e.altKey && key === 'k') return consume(), h.jumpToKeyframe(1);
      if (key === 'home') return consume(), h.scrubFrame(0);
      if (key === 'end') return consume(), h.scrubFrame(h.lastFrame);
      if (!ctrl && !e.altKey && key === 'u') {
        consume();
        setBoneFilter((f) => (f === 'animated' ? 'all' : 'animated'));
        return;
      }

      // Lo siguiente solo si la línea de tiempo fue lo último que se clicó.
      if (!activeRef.current) return;
      if (ctrl && key === 'c' && h.hasSelection) return consume(), h.copySelected();
      if (ctrl && key === 'v') return consume(), h.pasteAtPlayhead();
      if (ctrl && key === 'a') return consume(), h.selectAll();
      const step = e.shiftKey ? 10 : 1;
      if (key === 'pageup' || (ctrl && key === 'arrowleft')) return consume(), h.scrubFrame(h.currentFrame - step);
      if (key === 'pagedown' || (ctrl && key === 'arrowright')) return consume(), h.scrubFrame(h.currentFrame + step);
      if (key === '=' || key === '+') return consume(), h.zoomAroundPlayhead(1.5);
      if (key === '-') return consume(), h.zoomAroundPlayhead(1 / 1.5);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // Cerrar el menú contextual al hacer clic fuera.
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-kf-menu]')) setMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [menu]);

  // ---- Datos para el panel inferior ----
  const selectedKeyframes = useMemo(() => {
    const list: Array<{ boneKey: string; kf: BoneKeyframe }> = [];
    if (selection.size === 0) return list;
    for (const tr of tracks) {
      for (const k of tr.keyframes) {
        if (selection.has(keyframeRef(tr.boneKey, k.id))) list.push({ boneKey: tr.boneKey, kf: k });
      }
    }
    return list;
  }, [tracks, selection]);

  const selectionEasing: KeyframeEasing | 'mixed' | null =
    selectedKeyframes.length === 0
      ? null
      : selectedKeyframes.every((s) => s.kf.easing === selectedKeyframes[0].kf.easing)
      ? selectedKeyframes[0].kf.easing
      : 'mixed';

  const commitDuration = () => {
    if (durationDraft === null) return;
    const val = parseFloat(durationDraft.replace(',', '.'));
    if (Number.isFinite(val) && val > 0) onDurationChange(val);
    setDurationDraft(null);
  };

  const labelPx = labelStep * pxPerFrame;
  const minorPx = minorStep * pxPerFrame;
  const rulerTicks = `repeating-linear-gradient(90deg, rgba(113,113,122,0.55) 0 1px, transparent 1px ${minorPx}px)`;
  const laneGrid = `repeating-linear-gradient(90deg, rgba(63,63,70,0.45) 0 1px, transparent 1px ${labelPx}px)`;
  const contentW = NAME_W + PAD_L + laneW + PAD_R;
  const playheadX = NAME_W + PAD_L + (currentFrame / totalFrames) * laneW;
  const noRig = tracks.length === 0;

  const rulerLabels: number[] = [];
  for (let f = 0; f <= totalFrames; f += labelStep) rulerLabels.push(f);

  return (
    <div ref={rootRef} className="shrink-0 border-t border-zinc-800 bg-zinc-950 flex flex-col select-none z-10">
      {/* Transporte y opciones */}
      <div className="min-h-11 px-3 py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-zinc-800/80 whitespace-nowrap">
        <div className="flex items-center gap-1">
          <IconButton title="Ir al inicio (Inicio)" onClick={() => scrubFrame(0)}>
            <SkipBack className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton title="Keyframe anterior (J)" onClick={() => jumpToKeyframe(-1)}>
            <ChevronLeft className="w-3.5 h-3.5" />
          </IconButton>
          <button
            type="button"
            onClick={onTogglePlay}
            className="h-7 w-7 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center cursor-pointer"
            title="Reproducir / pausar (Espacio)"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>
          <IconButton title="Keyframe siguiente (K)" onClick={() => jumpToKeyframe(1)}>
            <ChevronRight className="w-3.5 h-3.5" />
          </IconButton>
          <IconButton title="Ir al final (Fin)" onClick={() => scrubFrame(lastFrame)}>
            <SkipForward className="w-3.5 h-3.5" />
          </IconButton>

          <div className="ml-2 flex flex-col leading-tight">
            <span className="font-mono text-[13px] text-amber-300 tabular-nums">
              {formatTimecode(currentFrame, fps)}
            </span>
            <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
              cuadro {currentFrame} de {totalFrames}
            </span>
          </div>
        </div>

        {!expanded && (
          <div className="flex-1 min-w-32 max-w-md flex items-center">
            <input
              type="range"
              min={0}
              max={lastFrame}
              step={1}
              value={currentFrame}
              onChange={(e) => scrubFrame(Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {canBake && (
            <>
              <div
                className="flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5"
                title="De dónde sale el movimiento: la animación escrita en código o los keyframes editables"
              >
                <button
                  type="button"
                  onClick={() => onModeChange('procedural')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                    animationMode === 'procedural'
                      ? 'bg-emerald-500/25 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Código
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('keyframes')}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                    animationMode === 'keyframes' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Keyframes
                </button>
              </div>

              <div className="flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    onBakeProcedural(sampleCount);
                    setExpanded(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                  title="Convierte la animación por código en keyframes editables (se puede deshacer)"
                >
                  <Flame className="w-3 h-3" />
                  Convertir a keyframes
                </button>
                <select
                  value={sampleCount}
                  onChange={(e) => setSampleCount(Number(e.target.value))}
                  className="bg-zinc-900 text-[10px] text-amber-200 px-1 py-1 border-l border-amber-500/30 focus:outline-none cursor-pointer"
                  title="Cuántas poses tomar a lo largo del clip"
                >
                  <option value={5}>5</option>
                  <option value={9}>9</option>
                  <option value={13}>13</option>
                  <option value={25}>25</option>
                </select>
              </div>
            </>
          )}

          {!noRig && (
            <>
              <ToggleChip active={showSkeleton} onClick={onToggleSkeleton} title="Mostrar las articulaciones en el visor 3D">
                <Eye className="w-3 h-3" />
                Esqueleto
              </ToggleChip>
              <ToggleChip
                active={autoKey}
                tone="red"
                onClick={onToggleAutoKey}
                title="Auto-Key: al mover o rotar un hueso se graba un keyframe en el cabezal"
              >
                <span className={`h-2 w-2 rounded-full ${autoKey ? 'bg-red-500' : 'bg-zinc-600'}`} />
                Auto-Key
              </ToggleChip>
            </>
          )}

          <div className="flex items-center gap-0.5 border-l border-zinc-800 pl-1.5">
            <IconButton title="Deshacer (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}>
              <Undo2 className="w-3.5 h-3.5" />
            </IconButton>
            <IconButton title="Rehacer (Ctrl+Shift+Z)" onClick={onRedo} disabled={!canRedo}>
              <Redo2 className="w-3.5 h-3.5" />
            </IconButton>
          </div>

          <div className="flex items-center gap-1 border-l border-zinc-800 pl-1.5 text-[11px] text-zinc-400">
            <label className="flex items-center gap-1" title="Duración del clip (estira o encoge la animación)">
              <input
                type="text"
                inputMode="decimal"
                value={durationDraft ?? durationSec.toFixed(2)}
                onChange={(e) => setDurationDraft(e.target.value)}
                onBlur={commitDuration}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setDurationDraft(null);
                }}
                className="w-12 rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-right font-mono text-zinc-100 focus:outline-none focus:border-amber-500"
              />
              s
            </label>
            <select
              value={fps}
              onChange={(e) => onFpsChange(Number(e.target.value))}
              className="rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-zinc-200 cursor-pointer"
              title="Cuadros por segundo de la línea de tiempo"
            >
              {TIMELINE_FPS_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v} fps
                </option>
              ))}
            </select>
            <select
              value={speed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-zinc-200 cursor-pointer"
              title="Velocidad de reproducción (no cambia la exportación)"
            >
              {[0.25, 0.5, 1, 1.5, 2].map((s) => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 cursor-pointer"
            title={expanded ? 'Ocultar keyframes' : 'Mostrar keyframes'}
          >
            Keyframes
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="flex flex-col h-64 min-h-0">
          {noRig ? (
            <div className="flex-1 flex items-center justify-center text-xs text-zinc-500 px-6 text-center">
              Este asset no tiene huesos (rig) para animar con keyframes. Su animación viene del código.
            </div>
          ) : (
            <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto">
              <div className="relative" style={{ width: contentW }}>
                {/* Regla */}
                <div className="sticky top-0 z-30 flex" style={{ height: RULER_H }}>
                  <div
                    className="sticky left-0 z-40 shrink-0 bg-zinc-950 border-b border-r border-zinc-800 flex items-center justify-between gap-1 px-2 text-[10px] text-zinc-400"
                    style={{ width: NAME_W }}
                  >
                    <div className="flex gap-0.5">
                      <FilterChip active={boneFilter === 'animated'} onClick={() => setBoneFilter('animated')}>
                        Animados
                      </FilterChip>
                      <FilterChip active={boneFilter === 'all'} onClick={() => setBoneFilter('all')}>
                        Todos ({tracks.length})
                      </FilterChip>
                    </div>
                    <div className="flex items-center gap-0.5" title="Zoom de la línea de tiempo (Alt + rueda)">
                      <IconButton small title="Alejar (-)" onClick={() => zoomAroundPlayhead(1 / 1.5)} disabled={zoom <= MIN_ZOOM}>
                        <Minus className="w-3 h-3" />
                      </IconButton>
                      <IconButton small title="Acercar (=)" onClick={() => zoomAroundPlayhead(1.5)} disabled={zoom >= MAX_ZOOM}>
                        <Plus className="w-3 h-3" />
                      </IconButton>
                    </div>
                  </div>
                  <div
                    onPointerDown={onRulerPointerDown}
                    className="relative shrink-0 bg-zinc-900 border-b border-zinc-800 cursor-ew-resize"
                    style={{ width: PAD_L + laneW + PAD_R }}
                  >
                    <div
                      className="absolute bottom-0 h-1.5"
                      style={{ left: PAD_L, width: laneW, backgroundImage: rulerTicks }}
                    />
                    {rulerLabels.map((f) => (
                      <div
                        key={f}
                        className="absolute top-0 bottom-0 border-l border-zinc-600 pl-1 pt-0.5 text-[10px] font-mono text-zinc-400"
                        style={{ left: PAD_L + f * pxPerFrame }}
                      >
                        {formatRulerLabel(f, fps)}
                      </div>
                    ))}
                    <div
                      className="absolute top-0 bottom-0 w-px bg-amber-400 pointer-events-none"
                      style={{ left: playheadX - NAME_W }}
                    >
                      <div className="absolute -top-px -left-[5px] w-[11px] h-[9px] bg-amber-400 [clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)]" />
                    </div>
                    {dragTime !== null && (
                      <div
                        className="absolute top-0.5 -translate-x-1/2 rounded bg-sky-500 px-1.5 text-[10px] font-mono text-zinc-950 pointer-events-none z-10"
                        style={{ left: PAD_L + dragTime * laneW }}
                      >
                        {Math.round(dragTime * totalFrames)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Filas */}
                <div
                  ref={rowsRef}
                  className="relative"
                  onPointerDown={onLanesPointerDown}
                  onContextMenu={onLanesContextMenu}
                >
                  {/* Resumen: todos los huesos visibles */}
                  <div className="flex" style={{ height: ROW_H }}>
                    <div
                      className="sticky left-0 z-20 shrink-0 flex items-center px-2 border-r border-b border-zinc-800 bg-zinc-900 text-[11px] font-medium text-zinc-300"
                      style={{ width: NAME_W }}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      Resumen
                    </div>
                    <div
                      className="relative shrink-0 border-b border-zinc-800 bg-zinc-900/40"
                      style={{ width: PAD_L + laneW + PAD_R }}
                    >
                      {summaryTimes.map(([time, refs]) => {
                        const allSel = refs.every((r) => selection.has(r));
                        return (
                          <button
                            key={time}
                            type="button"
                            onPointerDown={(e) => onSummaryPointerDown(e, time, refs)}
                            onDoubleClick={() => scrubTo(time)}
                            title={`Cuadro ${Math.round(time * totalFrames)} · ${refs.length} keyframes`}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[11px] h-[11px] cursor-pointer z-[5]"
                            style={{ left: PAD_L + time * laneW }}
                          >
                            <span
                              className={`block w-full h-full ${allSel ? 'bg-sky-400' : 'bg-zinc-400'}`}
                              style={EASING_SHAPE.linear}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {visibleTracks.map((tr) => {
                    const isBoneSel = tr.boneKey === selectedBoneKey;
                    const hereKey = keyAtPlayhead(tr);
                    return (
                      <div key={tr.boneKey} className="flex" style={{ height: ROW_H }}>
                        <div
                          className={`sticky left-0 z-20 shrink-0 flex items-center justify-between gap-1 pl-2 pr-1 border-r border-b border-zinc-900 text-[11px] cursor-pointer ${
                            isBoneSel
                              ? 'bg-zinc-800 text-amber-200 shadow-[inset_2px_0_0_#f59e0b]'
                              : 'bg-zinc-950 text-zinc-300 hover:bg-zinc-900'
                          }`}
                          style={{ width: NAME_W }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onSelectBone(tr.boneKey)}
                        >
                          <span className="truncate">{tr.label || getBoneFriendlyLabel(tr.boneKey)}</span>
                          <div className="flex items-center shrink-0" onClick={(e) => e.stopPropagation()}>
                            <NavButton title="Keyframe anterior de este hueso" onClick={() => jumpToKeyframe(-1, tr)}>
                              <ChevronLeft className="w-3 h-3" />
                            </NavButton>
                            <NavButton
                              title={hereKey ? 'Quitar el keyframe del cabezal' : 'Añadir keyframe en el cabezal'}
                              onClick={() => toggleKeyAtPlayhead(tr)}
                            >
                              <span
                                className={`block w-[9px] h-[9px] ${hereKey ? 'bg-amber-400' : 'border border-zinc-500'}`}
                                style={{ transform: 'rotate(45deg)' }}
                              />
                            </NavButton>
                            <NavButton title="Keyframe siguiente de este hueso" onClick={() => jumpToKeyframe(1, tr)}>
                              <ChevronRight className="w-3 h-3" />
                            </NavButton>
                          </div>
                        </div>
                        <div
                          className={`relative shrink-0 border-b border-zinc-900 ${isBoneSel ? 'bg-amber-500/[0.04]' : ''}`}
                          style={{ width: PAD_L + laneW + PAD_R }}
                        >
                          <div
                            className="absolute inset-y-0 pointer-events-none"
                            style={{ left: PAD_L, width: laneW, backgroundImage: laneGrid }}
                          />
                          {tr.keyframes.map((kf) => {
                            const isSel = selection.has(keyframeRef(tr.boneKey, kf.id));
                            return (
                              <button
                                key={kf.id}
                                type="button"
                                onPointerDown={(e) => onKeyPointerDown(e, tr.boneKey, kf)}
                                onDoubleClick={() => scrubTo(kf.time)}
                                onContextMenu={(e) => onKeyContextMenu(e, tr.boneKey, kf)}
                                title={`${tr.label} · cuadro ${Math.round(kf.time * totalFrames)} · ${EASING_LABEL[kf.easing]}`}
                                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[11px] h-[11px] cursor-pointer z-[5] hover:scale-125 transition-transform"
                                style={{ left: PAD_L + kf.time * laneW }}
                              >
                                <span
                                  className={`block w-full h-full ${isSel ? 'bg-sky-400' : 'bg-amber-400'}`}
                                  style={EASING_SHAPE[kf.easing]}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {/* Cabezal */}
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400/80 z-10"
                    style={{ left: playheadX }}
                  />

                  {marquee && (
                    <div
                      className="absolute border border-sky-400 bg-sky-400/10 pointer-events-none z-10"
                      style={{
                        left: NAME_W + PAD_L + Math.min(marquee.x0, marquee.x1),
                        top: Math.min(marquee.y0, marquee.y1),
                        width: Math.abs(marquee.x1 - marquee.x0),
                        height: Math.abs(marquee.y1 - marquee.y0),
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Panel inferior: selección y valores del hueso */}
          <div className="min-h-9 shrink-0 border-t border-zinc-800 bg-zinc-950 px-3 py-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              {selectedKeyframes.length > 0 ? (
                <>
                  <span className="text-sky-300 font-medium">
                    {selectedKeyframes.length === 1
                      ? `1 keyframe (cuadro ${Math.round(selectedKeyframes[0].kf.time * totalFrames)})`
                      : `${selectedKeyframes.length} keyframes`}
                  </span>
                  <select
                    value={selectionEasing === 'mixed' || selectionEasing === null ? '' : selectionEasing}
                    onChange={(e) => e.target.value && applyEasing(e.target.value as KeyframeEasing)}
                    className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-200 cursor-pointer"
                    title="Interpolación hacia el siguiente keyframe"
                  >
                    {selectionEasing === 'mixed' && <option value="">Mixta</option>}
                    <option value="ease-in-out">Suave (F9)</option>
                    <option value="linear">Lineal</option>
                    <option value="hold">Mantener (Ctrl+Alt+H)</option>
                  </select>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    className="inline-flex items-center gap-1 rounded bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20 px-1.5 py-0.5 text-[10px] cursor-pointer"
                    title="Borrar (Supr)"
                  >
                    <Trash2 className="w-3 h-3" />
                    Borrar
                  </button>
                </>
              ) : selectedBoneKey ? (
                <>
                  <span className="font-semibold text-amber-300 truncate">
                    {getBoneFriendlyLabel(selectedBoneKey)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpsertKeyframe(selectedBoneKey)}
                    className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-100 cursor-pointer"
                    title="Grabar la pose actual del hueso en el cabezal"
                  >
                    <Plus className="w-3 h-3 text-amber-400" />
                    Keyframe aquí
                  </button>
                </>
              ) : (
                <span className="text-zinc-500 truncate">
                  Arrastra en vacío para seleccionar varios · Shift+clic suma · Doble clic lleva el cabezal ·
                  Clic derecho: más opciones
                </span>
              )}
            </div>

            {selectedBoneKey && boneReadout && (
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <div className="flex items-center gap-1">
                  <span className="text-zinc-500">Rot°</span>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label key={axis} className="flex items-center gap-0.5 text-zinc-400">
                      {axis}
                      <input
                        type="number"
                        step={1}
                        value={boneReadout.rotationDeg[idx]}
                        onChange={(e) => {
                          const nextRot: [number, number, number] = [...boneReadout.rotationDeg];
                          nextRot[idx] = Number(e.target.value) || 0;
                          onUpdateBoneTransform(selectedBoneKey, boneReadout.position, nextRot);
                        }}
                        className="w-12 rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-zinc-100 text-right"
                      />
                    </label>
                  ))}
                </div>
                <div className="hidden lg:flex items-center gap-1">
                  <span className="text-zinc-500">Pos</span>
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label key={axis} className="flex items-center gap-0.5 text-zinc-400">
                      {axis}
                      <input
                        type="number"
                        step={0.02}
                        value={boneReadout.position[idx]}
                        onChange={(e) => {
                          const nextPos: [number, number, number] = [...boneReadout.position];
                          nextPos[idx] = Number(e.target.value) || 0;
                          onUpdateBoneTransform(selectedBoneKey, nextPos, boneReadout.rotationDeg);
                        }}
                        className="w-12 rounded bg-zinc-900 border border-zinc-800 px-1 py-0.5 text-zinc-100 text-right"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {menu && (
        <div
          data-kf-menu
          className="fixed z-50 min-w-52 rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-2xl text-xs text-zinc-200"
          style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 280) }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {menu.kind === 'key' ? (
            <>
              <MenuItem label="Suave (Easy Ease)" shortcut="F9" onClick={() => applyEasing('ease-in-out')} close={setMenu} />
              <MenuItem label="Lineal" onClick={() => applyEasing('linear')} close={setMenu} />
              <MenuItem label="Mantener (Hold)" shortcut="Ctrl+Alt+H" onClick={() => applyEasing('hold')} close={setMenu} />
              <MenuDivider />
              <MenuItem
                label="Llevar el cabezal aquí"
                shortcut="Doble clic"
                onClick={() => menu.time !== undefined && scrubTo(menu.time)}
                close={setMenu}
              />
              <MenuItem label="Copiar" shortcut="Ctrl+C" onClick={copySelected} close={setMenu} />
              <MenuItem
                label="Pegar en el cabezal"
                shortcut="Ctrl+V"
                disabled={keyframeClipboard.length === 0}
                onClick={pasteAtPlayhead}
                close={setMenu}
              />
              <MenuDivider />
              <MenuItem label="Borrar" shortcut="Supr" danger onClick={deleteSelected} close={setMenu} />
            </>
          ) : (
            <>
              {menu.boneKey && (
                <MenuItem
                  label={`Keyframe aquí (${getBoneFriendlyLabel(menu.boneKey)})`}
                  onClick={() => {
                    if (!menu.boneKey || menu.time === undefined) return;
                    scrubTo(menu.time);
                    onSelectBone(menu.boneKey);
                    onUpsertKeyframe(menu.boneKey);
                  }}
                  close={setMenu}
                />
              )}
              <MenuItem
                label="Pegar en el cabezal"
                shortcut="Ctrl+V"
                disabled={keyframeClipboard.length === 0}
                onClick={pasteAtPlayhead}
                close={setMenu}
              />
              <MenuItem label="Seleccionar todo" shortcut="Ctrl+A" onClick={selectAll} close={setMenu} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function IconButton({
  title,
  onClick,
  disabled,
  small,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  small?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`${small ? 'p-0.5' : 'p-1'} rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 disabled:opacity-35 disabled:cursor-default cursor-pointer`}
    >
      {children}
    </button>
  );
}

function NavButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="h-5 w-5 flex items-center justify-center rounded text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
    >
      {children}
    </button>
  );
}

function ToggleChip({
  active,
  tone = 'sky',
  title,
  onClick,
  children,
}: {
  active: boolean;
  tone?: 'sky' | 'red';
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const on =
    tone === 'red' ? 'border-red-500/60 bg-red-500/15 text-red-300' : 'border-sky-500/60 bg-sky-500/20 text-sky-200';
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
        active ? on : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
      }`}
    >
      {children}
    </button>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="U alterna entre huesos animados y todos"
      className={`px-1.5 py-0.5 rounded cursor-pointer ${
        active ? 'bg-zinc-800 text-amber-300' : 'text-zinc-500 hover:text-zinc-300'
      }`}
    >
      {children}
    </button>
  );
}

function MenuItem({
  label,
  shortcut,
  disabled,
  danger,
  onClick,
  close,
}: {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  close: (v: null) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        onClick();
        close(null);
      }}
      className={`w-full flex items-center justify-between gap-6 px-3 py-1.5 text-left hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default ${
        danger ? 'text-red-300' : ''
      }`}
    >
      <span>{label}</span>
      {shortcut && <span className="text-[10px] text-zinc-500 font-mono">{shortcut}</span>}
    </button>
  );
}

function MenuDivider() {
  return <div className="my-1 border-t border-zinc-800" />;
}
