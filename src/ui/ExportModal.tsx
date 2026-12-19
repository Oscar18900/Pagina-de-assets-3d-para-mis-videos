import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Code2,
  Download,
  Film,
  FolderDown,
  Sparkles,
  X,
} from 'lucide-react';
import type { AspectRatioId, LightingPresetId } from '../assets/types';
import { generateAfterEffectsSetupScript } from '../studio/aeScriptExporter';
import { saveExportToDisk } from '../studio/apiClient';
import { bakeWorldToGlb } from '../studio/glbBaker';
import { exportPngSequenceZip } from '../studio/pngExporter';
import type { StudioEngine } from '../studio/StudioEngine';
import { exportVideoClip } from '../studio/videoExporter';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  engine: StudioEngine | null;
  assetId: string;
  aspectRatio: AspectRatioId;
  lightingPreset: LightingPresetId;
  defaultDurationSec: number;
  hasFx: boolean;
  hasFog: boolean;
  /** FPS que usa la línea de tiempo; se propone como FPS de exportación. */
  defaultFps?: number;
  /** true en modo "Ver": lo exportado sale quieto (sin animación). */
  staticPose?: boolean;
  onSwitchToAnimate?: () => void;
}

type ExportTab = 'glb' | 'fx-pass' | 'full';

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportModal({
  open,
  onClose,
  engine,
  assetId,
  aspectRatio,
  lightingPreset,
  defaultDurationSec,
  hasFx,
  hasFog,
  defaultFps = 30,
  staticPose = false,
  onSwitchToAnimate,
}: ExportModalProps) {
  const [tab, setTab] = useState<ExportTab>('glb');
  const [fps, setFps] = useState<number>(30);
  const [durationSec, setDurationSec] = useState<number>(defaultDurationSec);
  const [resolution, setResolution] = useState<'720p' | '1080p'>('1080p');
  const [holdout, setHoldout] = useState<boolean>(true);
  const [fullFormat, setFullFormat] = useState<'png-zip' | 'video'>('png-zip');
  const [includeAeScript, setIncludeAeScript] = useState<boolean>(true);
  const [includeAeCamera, setIncludeAeCamera] = useState<boolean>(true);
  const [saveToExportsFolder, setSaveToExportsFolder] = useState<boolean>(true);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Al abrir, toma la duración y los FPS actuales del estudio (pueden haber cambiado).
  useEffect(() => {
    if (!open) return;
    setDurationSec(defaultDurationSec);
    setFps(defaultFps);
  }, [open, defaultDurationSec, defaultFps]);

  if (!open) return null;

  const safeBase = assetId.replace(/[^a-zA-Z0-9._-]/g, '_');

  const exportAeScriptOnly = async (): Promise<{ filename: string; path?: string }> => {
    if (!engine) throw new Error('Motor 3D no inicializado');
    const jsxCode = generateAfterEffectsSetupScript(engine, {
      assetName: safeBase,
      includeCamera: includeAeCamera,
    });
    const jsxBlob = new Blob([jsxCode], { type: 'text/javascript;charset=utf-8' });
    const jsxFilename = `${safeBase}_AE_Setup.jsx`;
    triggerBrowserDownload(jsxBlob, jsxFilename);
    if (saveToExportsFolder) {
      const saved = await saveExportToDisk(jsxFilename, jsxBlob);
      return { filename: jsxFilename, path: saved.path };
    }
    return { filename: jsxFilename };
  };

  const handleDownloadAeScriptOnly = async () => {
    setResultMsg(null);
    setErrorMsg(null);
    try {
      const res = await exportAeScriptOnly();
      setResultMsg(
        res.path
          ? `Script AE guardado: ${res.filename} y ${res.path}`
          : `Script AE descargado: ${res.filename}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al generar script .jsx');
    }
  };

  const handleRunExport = async () => {
    if (!engine) return;
    setExporting(true);
    setProgress(0);
    setResultMsg(null);
    setErrorMsg(null);

    try {
      let outBlob: Blob;
      let filename: string;

      if (tab === 'glb') {
        const buffer = await bakeWorldToGlb(engine, {
          fps,
          durationSec,
          clipName: `${safeBase}_anim`,
          onProgress: setProgress,
        });
        outBlob = new Blob([buffer], { type: 'model/gltf-binary' });
        filename = `${safeBase}.glb`;
      } else if (tab === 'fx-pass') {
        outBlob = await exportPngSequenceZip(engine, {
          mode: 'fx-pass',
          resolution,
          fps,
          durationSec,
          aspectRatio,
          holdout,
          onProgress: setProgress,
        });
        filename = `${safeBase}_fx_alpha_${resolution}.zip`;
      } else if (fullFormat === 'png-zip') {
        outBlob = await exportPngSequenceZip(engine, {
          mode: 'full',
          resolution,
          fps,
          durationSec,
          aspectRatio,
          onProgress: setProgress,
        });
        filename = `${safeBase}_full_${resolution}.zip`;
      } else {
        const res = await exportVideoClip(engine, {
          resolution,
          fps,
          durationSec,
          aspectRatio,
          onProgress: setProgress,
        });
        outBlob = res.blob;
        filename = `${safeBase}_${resolution}.${res.extension}`;
      }

      triggerBrowserDownload(outBlob, filename);

      let extraAeInfo = '';
      if (tab === 'glb' && includeAeScript) {
        const aeRes = await exportAeScriptOnly();
        extraAeInfo = ` + ${aeRes.filename}`;
      }

      if (saveToExportsFolder) {
        const saved = await saveExportToDisk(filename, outBlob);
        setResultMsg(
          `Exportado ${filename}${extraAeInfo} (${(saved.size / 1024).toFixed(1)} KB) y guardado en ${saved.path}`
        );
      } else {
        setResultMsg(
          `Descargado ${filename}${extraAeInfo} (${(outBlob.size / 1024).toFixed(1)} KB)`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error durante la exportación');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              Exportar
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Elige qué necesitas llevar a After Effects o Blender.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4 flex gap-2 border-b border-zinc-800/80 pb-3">
          <button
            type="button"
            onClick={() => setTab('glb')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
              tab === 'glb'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-300 border border-zinc-800'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            Modelo 3D (.glb)
          </button>
          <button
            type="button"
            onClick={() => setTab('fx-pass')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
              tab === 'fx-pass'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-300 border border-zinc-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Solo partículas (PNG)
          </button>
          <button
            type="button"
            onClick={() => setTab('full')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium cursor-pointer ${
              tab === 'full'
                ? 'bg-amber-500 text-zinc-950'
                : 'bg-zinc-950 text-zinc-300 border border-zinc-800'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Render final (PNG / video)
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-6 space-y-4">
          {staticPose && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 flex items-start gap-3 text-xs text-sky-200">
              <AlertTriangle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <strong className="block font-semibold">Estás en modo Ver: se exporta quieto</strong>
                El modelo sale en su pose de reposo, sin animación.
                {onSwitchToAnimate && (
                  <>
                    {' '}
                    <button
                      type="button"
                      onClick={onSwitchToAnimate}
                      className="underline underline-offset-2 text-sky-100 hover:text-white cursor-pointer"
                    >
                      Cambiar a Animar
                    </button>{' '}
                    para incluirla.
                  </>
                )}
              </div>
            </div>
          )}
          {tab === 'glb' && (
            <>
              {(hasFx || hasFog) && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-3 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block font-semibold">
                      Esta escena tiene {hasFx ? 'partículas' : ''}
                      {hasFx && hasFog ? ' y ' : ''}
                      {hasFog ? 'niebla' : ''}
                    </strong>
                    El .glb solo lleva los objetos sólidos y su animación. Si quieres la
                    nieve/partículas, expórtalas aparte en <strong>Solo partículas (PNG)</strong> y
                    ponlas encima en After Effects.
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">FPS del Baker</label>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value={24}>24 fps (Cine)</option>
                    <option value={30}>30 fps (Estándar)</option>
                    <option value={60}>60 fps (Fluido)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Duración (segundos)</label>
                  <input
                    type="number"
                    min={0.5}
                    max={30}
                    step={0.1}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Math.max(0.5, Number(e.target.value)))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>

              {/* After Effects 2024+ JSX Lighting + Camera Setup */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 space-y-2.5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAeScript}
                    onChange={(e) => setIncludeAeScript(e.target.checked)}
                    className="mt-0.5 accent-amber-500"
                  />
                  <div className="text-xs">
                    <span className="font-medium text-zinc-100 block">
                      Exportar también script After Effects 2024+ (<code>.jsx</code>)
                    </span>
                    <span className="text-zinc-400">
                      Crea automáticamente las 3 luces exactas del estudio (Ambiente, Principal con
                      sombras y Contraluz) listas para <strong>3D Avanzado</strong>.
                    </span>
                  </div>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAeCamera}
                      onChange={(e) => setIncludeAeCamera(e.target.checked)}
                      className="accent-sky-400"
                    />
                    Incluir también cámara 3D con el encuadre y FOV actual
                  </label>

                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleDownloadAeScriptOnly()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    Solo descargar Script AE (.jsx)
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'fx-pass' && (
            <>
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-200">
                Renderiza únicamente <code>fxGroup</code> sobre fondo <strong>100% transparente</strong>{' '}
                usando la cámara actual y relación de aspecto (<code>{aspectRatio}</code>).
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Resolución</label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="720p">720p</option>
                    <option value="1080p">1080p (Full HD)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">FPS</label>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Duración (s)</label>
                  <input
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.1}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Math.max(0.5, Number(e.target.value)))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={holdout}
                  onChange={(e) => setHoldout(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <div className="text-xs">
                  <span className="font-medium text-zinc-100 block">
                    Modo Holdout / Matte de Oclusión
                  </span>
                  <span className="text-zinc-400">
                    Las mallas de <code>worldGroup</code> se vuelven invisibles pero escriben en el
                    depth buffer, ocultando correctamente las partículas que pasen detrás de árboles
                    o personajes.
                  </span>
                </div>
              </label>
            </>
          )}

          {tab === 'full' && (
            <>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs text-zinc-300 flex items-center justify-between">
                <span>
                  Encuadre: <strong className="text-amber-300">{aspectRatio}</strong> · Fondo
                  actual: <strong className="text-sky-300">{lightingPreset}</strong>
                </span>
                <span className="text-zinc-500">
                  {lightingPreset === 'transparent' ? 'PNG preserva Alpha 100%' : 'Fondo sólido / Chroma'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Formato</label>
                  <select
                    value={fullFormat}
                    onChange={(e) => setFullFormat(e.target.value as 'png-zip' | 'video')}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="png-zip">Secuencia PNG Alpha (.zip)</option>
                    <option value="video">Video MP4 / WebM (MediaRecorder)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Resolución</label>
                  <select
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">FPS</label>
                  <select
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Duración (s)</label>
                  <input
                    type="number"
                    min={0.5}
                    max={20}
                    step={0.1}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Math.max(0.5, Number(e.target.value)))}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  />
                </div>
              </div>
            </>
          )}

          {/* Save to local exports/ folder toggle */}
          <label className="flex items-center gap-2.5 text-xs text-zinc-300 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToExportsFolder}
              onChange={(e) => setSaveToExportsFolder(e.target.checked)}
              className="accent-amber-500"
            />
            <FolderDown className="w-3.5 h-3.5 text-amber-400" />
            Guardar también copia directa en la carpeta local <code>exports/</code>
          </label>

          {/* Progress & Feedback */}
          {exporting && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Procesando exportación...</span>
                <span>{Math.round(progress * 100)}%</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {resultMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{resultMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-zinc-950/60 flex justify-end gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs px-4 py-2 cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleRunExport()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold text-xs px-4 py-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exportando...' : 'Iniciar Exportación'}
          </button>
        </div>
      </div>
    </div>
  );
}
