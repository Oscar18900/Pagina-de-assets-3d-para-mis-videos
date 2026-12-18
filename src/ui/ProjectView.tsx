import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Film,
  Layers,
  Link2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  getAnimationById,
  getGlobalLibraryManifest,
  getModelById,
  getSceneById,
} from '../assets/registry';
import { AssetThumb } from './AssetThumb';
import type { AssetKind, Project, ProjectAssetLink } from '../types/project';

interface ProjectViewProps {
  project: Project;
  allProjects: Project[];
  onBack: () => void;
  onOpenInStudio: (target: { kind: AssetKind; id: string; sceneStateId?: string }) => void;
  onLinkAsset: (asset: ProjectAssetLink) => Promise<void>;
  onUnlinkAsset: (assetId: string, type: AssetKind) => Promise<void>;
  onCreateCustomScene: (name: string, baseSceneId: string, notes: string) => Promise<void>;
}

const KIND_LABELS: Record<AssetKind, string> = {
  model: 'Modelo',
  animation: 'Animación',
  scene: 'Escenario',
};

export function ProjectView({
  project,
  allProjects,
  onBack,
  onOpenInStudio,
  onLinkAsset,
  onUnlinkAsset,
  onCreateCustomScene,
}: ProjectViewProps) {
  const [filter, setFilter] = useState<'all' | AssetKind>('all');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);

  const [newAssetKind, setNewAssetKind] = useState<AssetKind>('scene');
  const [newSceneName, setNewSceneName] = useState('');
  const [newSceneBase, setNewSceneBase] = useState('snowy-forest');
  const [newSceneNotes, setNewSceneNotes] = useState('');

  const manifest = useMemo(() => getGlobalLibraryManifest(), []);

  const filteredAssets = useMemo(() => {
    if (filter === 'all') return project.assets;
    return project.assets.filter((a) => a.type === filter);
  }, [project.assets, filter]);

  const availableFromLibrary = useMemo(() => {
    const existingKeys = new Set(project.assets.map((a) => `${a.type}:${a.id}`));
    const items: Array<{
      id: string;
      type: AssetKind;
      name: string;
      description: string;
      source: string;
    }> = [];

    for (const m of manifest.models) {
      if (!existingKeys.has(`model:${m.id}`)) {
        items.push({
          id: m.id,
          type: 'model',
          name: m.name,
          description: m.description,
          source: 'Biblioteca Global',
        });
      }
    }
    for (const a of manifest.animations) {
      if (!existingKeys.has(`animation:${a.id}`)) {
        items.push({
          id: a.id,
          type: 'animation',
          name: a.name,
          description: a.description,
          source: 'Biblioteca Global',
        });
      }
    }
    for (const s of manifest.scenes) {
      if (!existingKeys.has(`scene:${s.id}`)) {
        items.push({
          id: s.id,
          type: 'scene',
          name: s.name,
          description: s.description,
          source: 'Biblioteca Global',
        });
      }
    }

    // Also surface assets linked in other projects (e.g. custom saved scenes)
    for (const other of allProjects) {
      if (other.id === project.id) continue;
      for (const a of other.assets) {
        const key = `${a.type}:${a.id}`;
        if (!existingKeys.has(key) && !items.some((it) => it.type === a.type && it.id === a.id)) {
          items.push({
            id: a.id,
            type: a.type,
            name: a.name,
            description: a.notes ?? `Reutilizado desde "${other.name}"`,
            source: other.name,
          });
        }
      }
    }

    return items;
  }, [manifest, allProjects, project]);

  const isRegisteredInCode = (asset: ProjectAssetLink): boolean => {
    if (asset.type === 'model') return Boolean(getModelById(asset.id));
    if (asset.type === 'animation') return Boolean(getAnimationById(asset.id));
    return Boolean(getSceneById(asset.sceneStateId ? asset.id : asset.id) || getSceneById(asset.id));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newAssetKind === 'scene' && newSceneName.trim()) {
      await onCreateCustomScene(
        newSceneName.trim(),
        newSceneBase,
        newSceneNotes.trim() || 'Escenario personalizado creado desde el Estudio'
      );
      setNewSceneName('');
      setNewSceneNotes('');
      setShowNewModal(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 transition cursor-pointer"
              title="Volver al Hub de Proyectos"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-zinc-100">{project.name}</h1>
                <span className="text-[11px] rounded-full bg-zinc-800 px-2 py-0.5 text-zinc-400">
                  {project.assets.length} assets
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">{project.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowLinkModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 px-3 py-2 text-xs font-medium transition cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-sky-400" />
              Vincular existente
              {availableFromLibrary.length > 0 && (
                <span className="ml-0.5 rounded-full bg-sky-500/20 border border-sky-500/40 px-1.5 py-0.2 text-[10px] font-semibold text-sky-300">
                  {availableFromLibrary.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 px-3 py-2 text-xs font-medium transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Asset / Escenario
            </button>

            <button
              type="button"
              onClick={() => {
                const firstScene = project.assets.find((a) => a.type === 'scene');
                const firstModel = project.assets.find((a) => a.type === 'model');
                if (firstScene) {
                  onOpenInStudio({
                    kind: 'scene',
                    id: firstScene.id,
                    sceneStateId: firstScene.sceneStateId,
                  });
                } else if (firstModel) {
                  onOpenInStudio({ kind: 'model', id: firstModel.id });
                } else {
                  onOpenInStudio({ kind: 'scene', id: manifest.scenes[0]?.id ?? 'snowy-forest' });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold px-4 py-2 text-xs transition cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Abrir en Estudio 3D
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Filter tabs */}
        <div className="flex items-center gap-2 mb-6 border-b border-zinc-800/80 pb-3">
          {(
            [
              { key: 'all', label: 'Todos' },
              { key: 'model', label: 'Modelos' },
              { key: 'animation', label: 'Animaciones' },
              { key: 'scene', label: 'Escenarios' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                filter === tab.key
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredAssets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-10 text-center">
            <p className="text-sm text-zinc-300">No hay elementos en esta categoría.</p>
            <p className="text-xs text-zinc-500 mt-1">
              Usa &ldquo;Vincular existente&rdquo; o &ldquo;Nuevo Asset / Escenario&rdquo; para
              añadir contenido.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAssets.map((asset) => {
              const registered = isRegisteredInCode(asset);
              const Icon =
                asset.type === 'model' ? Box : asset.type === 'animation' ? Film : Layers;
              const badgeColor =
                asset.type === 'model'
                  ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                  : asset.type === 'animation'
                  ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                  : 'text-sky-300 bg-sky-500/15 border-sky-500/30';

              return (
                <div
                  key={`${asset.type}:${asset.id}`}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 flex flex-col justify-between hover:border-zinc-700 transition"
                >
                  <div>
                    <AssetThumb
                      kind={asset.type}
                      id={asset.id}
                      className="-mx-5 -mt-5 mb-4 h-40 rounded-t-2xl"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeColor}`}
                      >
                        <Icon className="w-3 h-3" />
                        {KIND_LABELS[asset.type]}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onUnlinkAsset(asset.id, asset.type)}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        title="Desvincular del proyecto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <h3 className="mt-3 text-base font-semibold text-zinc-100">{asset.name}</h3>
                    <p className="mt-1 text-xs text-zinc-500 font-mono">id: {asset.id}</p>
                    <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                      {asset.notes || 'Sin notas adicionales.'}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-zinc-800/80 flex items-center justify-between">
                    <span className="text-[11px] text-zinc-500">
                      {registered ? 'Registrado en módulo' : 'Pendiente / Personalizado'}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenInStudio({
                          kind: asset.type,
                          id: asset.id,
                          sceneStateId: asset.sceneStateId,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 text-zinc-100 text-xs font-medium px-3 py-1.5 transition cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Abrir en Estudio 3D
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal Vincular Asset */}
      {showLinkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-zinc-100">
                  Vincular desde Biblioteca Global o Proyectos
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Todos los módulos en <code className="text-zinc-300">src/assets/</code> aparecen
                  automáticamente aquí.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLinkModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2.5 pr-1">
              {availableFromLibrary.length === 0 ? (
                <p className="text-sm text-zinc-400 py-8 text-center">
                  Todos los assets disponibles ya están vinculados a este proyecto.
                </p>
              ) : (
                availableFromLibrary.map((item) => (
                  <div
                    key={`${item.type}:${item.id}`}
                    className="flex items-center justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5"
                  >
                    <AssetThumb kind={item.type} id={item.id} className="h-14 w-20 shrink-0 rounded-lg" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                          {KIND_LABELS[item.type]}
                        </span>
                        <span className="text-sm font-medium text-zinc-100">{item.name}</span>
                        <span className="text-xs text-zinc-500">({item.source})</span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">{item.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await onLinkAsset({
                          id: item.id,
                          type: item.type,
                          name: item.name,
                          notes: item.description,
                        });
                      }}
                      className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-medium text-xs px-3 py-1.5 cursor-pointer"
                    >
                      Vincular
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Nuevo Asset / Escenario */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-zinc-100">Nuevo Asset / Escenario</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2 mb-4">
              <button
                type="button"
                onClick={() => setNewAssetKind('scene')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  newAssetKind === 'scene'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                Nuevo Escenario Editable
              </button>
              <button
                type="button"
                onClick={() => setNewAssetKind('model')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                  newAssetKind === 'model'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                Nuevo Modelo / Animación (Código/IA)
              </button>
            </div>

            {newAssetKind === 'scene' ? (
              <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Nombre del escenario
                  </label>
                  <input
                    type="text"
                    required
                    value={newSceneName}
                    onChange={(e) => setNewSceneName(e.target.value)}
                    placeholder="Ej. Emboscada Nocturna"
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Escenario base (plantilla)
                  </label>
                  <select
                    value={newSceneBase}
                    onChange={(e) => setNewSceneBase(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  >
                    {manifest.scenes.length > 0 ? (
                      manifest.scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.id})
                        </option>
                      ))
                    ) : (
                      <option value="snowy-forest">Bosque Nevando (snowy-forest)</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Notas</label>
                  <input
                    type="text"
                    value={newSceneNotes}
                    onChange={(e) => setNewSceneNotes(e.target.value)}
                    placeholder="Descripción corta..."
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewModal(false)}
                    className="rounded-lg bg-zinc-800 text-zinc-200 text-xs px-4 py-2 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs px-4 py-2 cursor-pointer"
                  >
                    Crear y Abrir
                  </button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 space-y-2.5 text-xs text-zinc-300">
                <div className="flex items-center gap-2 text-amber-400 font-medium">
                  <Sparkles className="w-4 h-4" />
                  Auto-descubrimiento con Vite
                </div>
                <p className="text-zinc-400 leading-relaxed">
                  Para crear un modelo procedural o animación modular, agrega un archivo TypeScript
                  en:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300 font-mono text-[11px]">
                  <li>src/assets/models/&lt;nombre&gt;.ts</li>
                  <li>src/assets/animations/&lt;nombre&gt;.ts</li>
                  <li>src/assets/scenes/&lt;nombre&gt;.ts</li>
                </ul>
                <p className="text-zinc-400 leading-relaxed">
                  Consulta <code className="text-zinc-200">AGENTS.md</code> y{' '}
                  <code className="text-zinc-200">STUDIO_CONTEXT.md</code> o pídele a tu agente
                  conectado por MCP que lo genere y valide automáticamente.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
