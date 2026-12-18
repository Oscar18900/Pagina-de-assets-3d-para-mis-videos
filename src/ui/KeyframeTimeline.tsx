import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Diamond,
  Eye,
  Flame,
  Pause,
  Play,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type { KeyframeEasing, SkeletonKeyframeTrack } from '../assets/types';
import { getBoneFriendlyLabel } from '../studio/keyframeTrackSystem';
import type { AnimationMode, BoneTransformReadout } from '../studio/StudioEngine';

interface KeyframeTimelineProps {
  playing: boolean;
  normalizedTime: number;
  durationSec: number;
  speed: number;
  animationMode: AnimationMode;
  tracks: SkeletonKeyframeTrack[];
  selectedBoneKey: string | null;
  boneReadout: BoneTransformReadout | null;
  autoKey: boolean;
  showSkeleton: boolean;
  defaultExpanded?: boolean;
  onTogglePlay: () => void;
  onScrub: (t: number) => void;
  onSpeedChange: (speed: number) => void;
  onModeChange: (mode: AnimationMode) => void;
  onBakeProcedural: (sampleCount: number) => void;
  onToggleAutoKey: () => void;
  onToggleSkeleton: () => void;
  onSelectBone: (boneKey: string | null) => void;
  onUpsertKeyframe: (boneKey: string) => void;
  onMoveKeyframe: (boneKey: string, kfId: string, newTime: number) => void;
  onDeleteKeyframe: (boneKey: string, kfId: string) => void;
  onChangeEasing: (boneKey: string, kfId: string, easing: KeyframeEasing) => void;
  onUpdateBoneTransform: (
    boneKey: string,
    pos: [number, number, number],
    rotDeg: [number, number, number]
  ) => void;
  onSaveKeyframes: () => void;
}

export function KeyframeTimeline({
  playing,
  normalizedTime,
  durationSec,
  speed,
  animationMode,
  tracks,
  selectedBoneKey,
  boneReadout,
  autoKey,
  showSkeleton,
  defaultExpanded = false,
  onTogglePlay,
  onScrub,
  onSpeedChange,
  onModeChange,
  onBakeProcedural,
  onToggleAutoKey,
  onToggleSkeleton,
  onSelectBone,
  onUpsertKeyframe,
  onMoveKeyframe,
  onDeleteKeyframe,
  onChangeEasing,
  onUpdateBoneTransform,
  onSaveKeyframes,
}: KeyframeTimelineProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [boneFilter, setBoneFilter] = useState<'animated' | 'all'>('animated');
  const [sampleCount, setSampleCount] = useState<number>(9);
  const [selectedKf, setSelectedKf] = useState<{ boneKey: string; kfId: string } | null>(null);

  const timelineRef = useRef<HTMLDivElement | null>(null);

  const visibleTracks = useMemo(() => {
    if (boneFilter === 'all') return tracks;
    const animated = tracks.filter((tr) => tr.keyframes.length > 1);
    return animated.length > 0 ? animated : tracks;
  }, [tracks, boneFilter]);

  const activeTrack = useMemo(
    () => tracks.find((tr) => tr.boneKey === selectedBoneKey) ?? null,
    [tracks, selectedBoneKey]
  );

  const activeKeyframe = useMemo(() => {
    if (!activeTrack) return null;
    if (selectedKf && selectedKf.boneKey === activeTrack.boneKey) {
      const exact = activeTrack.keyframes.find((k) => k.id === selectedKf.kfId);
      if (exact) return exact;
    }
    // Otherwise find closest keyframe near playhead
    return (
      activeTrack.keyframes.find((k) => Math.abs(k.time - normalizedTime) < 0.025) ??
      activeTrack.keyframes[0] ??
      null
    );
  }, [activeTrack, selectedKf, normalizedTime]);

  const allKeyframeTimes = useMemo(() => {
    const set = new Set<number>();
    for (const tr of tracks) {
      for (const k of tr.keyframes) set.add(k.time);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [tracks]);

  const jumpToAdjacentKeyframe = (dir: -1 | 1) => {
    if (allKeyframeTimes.length === 0) return;
    if (dir < 0) {
      const prev = [...allKeyframeTimes].reverse().find((t) => t < normalizedTime - 0.005);
      onScrub(prev ?? allKeyframeTimes[allKeyframeTimes.length - 1]);
    } else {
      const next = allKeyframeTimes.find((t) => t > normalizedTime + 0.005);
      onScrub(next ?? allKeyframeTimes[0]);
    }
  };

  const clientXToTime = (clientX: number): number => {
    const el = timelineRef.current;
    if (!el) return normalizedTime;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handleRulerPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    onScrub(clientXToTime(e.clientX));
    const onMove = (ev: PointerEvent) => onScrub(clientXToTime(ev.clientX));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDiamondPointerDown = (
    e: React.PointerEvent,
    boneKey: string,
    kfId: string,
    kfTime: number
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectBone(boneKey);
    setSelectedKf({ boneKey, kfId });
    onScrub(kfTime);

    let moved = false;
    const startX = e.clientX;
    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > 3) moved = true;
      if (moved) {
        const nextT = clientXToTime(ev.clientX);
        onMoveKeyframe(boneKey, kfId, nextT);
        onScrub(nextT);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="shrink-0 border-t border-zinc-800 bg-zinc-950 flex flex-col select-none z-10">
      {/* Transport & Mode Header */}
      <div className="min-h-11 px-3 py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-zinc-800/80 whitespace-nowrap">
        {/* Left: Playback + Keyframe Nav */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="h-7 w-7 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 flex items-center justify-center cursor-pointer"
            title="Reproducir / Pausar (Espacio)"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>

          <button
            type="button"
            onClick={() => jumpToAdjacentKeyframe(-1)}
            className="p-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
            title="Keyframe anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => jumpToAdjacentKeyframe(1)}
            className="p-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
            title="Keyframe siguiente"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <span className="text-[11px] font-mono text-amber-300 w-10 text-right">
            {Math.round(normalizedTime * 100)}%
          </span>
          <span className="text-[11px] font-mono text-zinc-500 w-12">
            {(normalizedTime * durationSec).toFixed(2)}s
          </span>

          {/* Speed */}
          <div className="hidden xl:flex items-center gap-0.5 border-l border-zinc-800 pl-2">
            {[0.25, 0.5, 1, 1.5, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeedChange(s)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                  speed === s
                    ? 'bg-zinc-800 text-amber-300 border border-amber-500/40'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        {/* Center Scrubber when collapsed */}
        {!expanded && (
          <div className="flex-1 min-w-32 max-w-md flex items-center">
            <input
              type="range"
              min={0}
              max={1}
              step={0.002}
              value={normalizedTime}
              onChange={(e) => onScrub(parseFloat(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        )}

        {/* Right: Mode Switch + Bake + Skeleton + AutoKey + Expand */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5">
            <button
              type="button"
              onClick={() => onModeChange('procedural')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                animationMode === 'procedural'
                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Procedural
            </button>
            <button
              type="button"
              onClick={() => onModeChange('keyframes')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                animationMode === 'keyframes'
                  ? 'bg-amber-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Keyframes
            </button>
          </div>

          {/* Bake Procedural -> Keyframes */}
          <div className="flex items-center rounded-md border border-amber-500/40 bg-amber-500/10 overflow-hidden">
            <button
              type="button"
              onClick={() => {
                onBakeProcedural(sampleCount);
                setExpanded(true);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              title="Convertir animación procedural a keyframes editables del esqueleto"
            >
              <Flame className="w-3 h-3" />
              Hornear poses
            </button>
            <select
              value={sampleCount}
              onChange={(e) => setSampleCount(Number(e.target.value))}
              className="bg-zinc-900 text-[10px] text-amber-200 px-1 py-1 border-l border-amber-500/30 focus:outline-none cursor-pointer"
              title="Cantidad de keyframes muestreados"
            >
              <option value={5}>5</option>
              <option value={9}>9</option>
              <option value={13}>13</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleSkeleton}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
              showSkeleton
                ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Mostrar huesos/articulaciones interactivas en el viewport 3D"
          >
            <Eye className="w-3 h-3" />
            Esqueleto
          </button>

          <button
            type="button"
            onClick={onToggleAutoKey}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
              autoKey
                ? 'border-red-500/60 bg-red-500/15 text-red-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
            title="Auto-Key: graba keyframe automáticamente al rotar/mover un hueso"
          >
            <span className={`h-2 w-2 rounded-full ${autoKey ? 'bg-red-500' : 'bg-zinc-600'}`} />
            Auto-Key
          </button>

          {selectedBoneKey && (
            <button
              type="button"
              onClick={() => onUpsertKeyframe(selectedBoneKey)}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2 py-1 text-[11px] text-zinc-100 cursor-pointer"
              title="Insertar/actualizar keyframe en el frame actual"
            >
              <Plus className="w-3 h-3 text-amber-400" />
              Keyframe
            </button>
          )}

          <button
            type="button"
            onClick={onSaveKeyframes}
            className="inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 hover:bg-purple-500/25 px-2 py-1 text-[11px] text-purple-200 cursor-pointer"
            title="Guardar escena y keyframes en disco"
          >
            <Save className="w-3 h-3" />
            Guardar
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 cursor-pointer"
          >
            Dope Sheet
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable After Effects-style Dope Sheet */}
      {expanded && (
        <div className="flex flex-col h-60 min-h-0">
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Bone Column Header + Rows */}
            <div className="w-60 shrink-0 border-r border-zinc-800 flex flex-col min-h-0 bg-zinc-950">
              <div className="h-7 px-2.5 border-b border-zinc-800 flex items-center justify-between text-[10px] text-zinc-400">
                <span className="uppercase tracking-wider font-semibold">Huesos del Rig</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setBoneFilter('animated')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      boneFilter === 'animated'
                        ? 'bg-zinc-800 text-amber-300'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Animados
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoneFilter('all')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      boneFilter === 'all'
                        ? 'bg-zinc-800 text-amber-300'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Todos ({tracks.length})
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-zinc-900">
                {visibleTracks.length === 0 ? (
                  <div className="p-3 text-[11px] text-zinc-500">
                    No hay huesos detectados. Abre un modelo con rig o una escena con Smilodon.
                  </div>
                ) : (
                  visibleTracks.map((tr) => {
                    const isSel = tr.boneKey === selectedBoneKey;
                    const hasKfHere = tr.keyframes.some(
                      (k) => Math.abs(k.time - normalizedTime) < 0.02
                    );
                    return (
                      <div
                        key={tr.boneKey}
                        onClick={() => onSelectBone(tr.boneKey)}
                        className={`h-7 px-2.5 flex items-center justify-between text-[11px] cursor-pointer ${
                          isSel
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'text-zinc-300 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="truncate">{tr.label}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-zinc-500">
                            {tr.keyframes.length}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectBone(tr.boneKey);
                              onUpsertKeyframe(tr.boneKey);
                            }}
                            title="Añadir / actualizar keyframe aquí"
                            className="p-0.5 cursor-pointer"
                          >
                            <Diamond
                              className={`w-3 h-3 ${
                                hasKfHere
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-zinc-600 hover:text-amber-300'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Timeline Grid & Diamonds */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-zinc-900/30">
              {/* Time Ruler */}
              <div
                ref={timelineRef}
                onPointerDown={handleRulerPointerDown}
                className="relative h-7 shrink-0 border-b border-zinc-800 bg-zinc-900/90 cursor-ew-resize"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
                  <div
                    key={mark}
                    className="absolute top-0 bottom-0 border-l border-zinc-700/70 pl-1 text-[10px] font-mono text-zinc-400 flex items-center"
                    style={{ left: `${mark * 100}%` }}
                  >
                    {Math.round(mark * 100)}%
                  </div>
                ))}

                {/* Playhead Cap */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none"
                  style={{ left: `${normalizedTime * 100}%` }}
                >
                  <div className="w-2.5 h-2.5 -ml-[4px] bg-amber-400 rotate-45 translate-y-0.5" />
                </div>
              </div>

              {/* Track Lanes */}
              <div className="relative flex-1 overflow-y-auto divide-y divide-zinc-900">
                {/* Vertical Playhead Line */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400/70 z-10"
                  style={{ left: `${normalizedTime * 100}%` }}
                />

                {visibleTracks.map((tr) => {
                  const isSel = tr.boneKey === selectedBoneKey;
                  return (
                    <div
                      key={tr.boneKey}
                      onClick={(e) => {
                        onSelectBone(tr.boneKey);
                        onScrub(clientXToTime(e.clientX));
                      }}
                      className={`relative h-7 ${
                        isSel ? 'bg-amber-500/5' : 'hover:bg-zinc-900/50'
                      }`}
                    >
                      {tr.keyframes.map((kf) => {
                        const isKfSel =
                          selectedKf?.kfId === kf.id && selectedKf?.boneKey === tr.boneKey;
                        return (
                          <button
                            key={kf.id}
                            type="button"
                            onPointerDown={(e) =>
                              handleDiamondPointerDown(e, tr.boneKey, kf.id, kf.time)
                            }
                            style={{ left: `${kf.time * 100}%` }}
                            title={`${tr.label} @ ${Math.round(kf.time * 100)}% (${kf.easing})`}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rotate-45 border cursor-grab active:cursor-grabbing z-20 transition-transform ${
                              isKfSel
                                ? 'bg-sky-400 border-white scale-125'
                                : kf.easing === 'hold'
                                ? 'bg-purple-400 border-purple-200 hover:scale-125'
                                : 'bg-amber-400 border-amber-950 hover:scale-125'
                            }`}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Numeric Inspector for Selected Bone / Keyframe */}
          <div className="h-9 shrink-0 border-t border-zinc-800 bg-zinc-950 px-3 flex items-center justify-between gap-3 text-[11px]">
            {selectedBoneKey && boneReadout ? (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-amber-300 truncate">
                    {getBoneFriendlyLabel(selectedBoneKey)}
                  </span>
                  {activeKeyframe && (
                    <>
                      <select
                        value={activeKeyframe.easing}
                        onChange={(e) =>
                          onChangeEasing(
                            selectedBoneKey,
                            activeKeyframe.id,
                            e.target.value as KeyframeEasing
                          )
                        }
                        className="rounded bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-200"
                        title="Interpolación del keyframe"
                      >
                        <option value="ease-in-out">Suave (Ease)</option>
                        <option value="linear">Lineal</option>
                        <option value="hold">Hold (Escalón)</option>
                      </select>

                      <button
                        type="button"
                        disabled={(activeTrack?.keyframes.length ?? 0) <= 1}
                        onClick={() => onDeleteKeyframe(selectedBoneKey, activeKeyframe.id)}
                        className="inline-flex items-center gap-1 rounded bg-red-500/10 border border-red-500/30 text-red-300 disabled:opacity-35 px-1.5 py-0.5 text-[10px] cursor-pointer"
                        title="Eliminar keyframe seleccionado"
                      >
                        <Trash2 className="w-3 h-3" />
                        Borrar KF
                      </button>
                    </>
                  )}
                </div>

                {/* Numeric Rotation X/Y/Z (deg) & Position X/Y/Z */}
                <div className="flex items-center gap-3 font-mono text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="text-zinc-500">Rot°:</span>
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
                    <span className="text-zinc-500">Pos:</span>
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
              </>
            ) : (
              <span className="text-zinc-500">
                Haz clic en un hueso de la lista (o activa &ldquo;Esqueleto&rdquo; y toca un nodo
                en 3D) para editar sus keyframes. Pulsa <strong>Hornear poses</strong> para convertir
                la animación procedural en diamantes editables.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
