import { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Search, X } from 'lucide-react';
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
  onUnlinkAsset: (assetId: string, type: AssetKind, sceneStateId?: string) => Promise<void>;
  onCreateCustomScene: (name: string, baseSceneId: string, notes: string) => Promise<void>;
}

const KIND_LABELS: Record<AssetKind, string> = {
  model: 'Modelo',
  animation: 'Animación',
  scene: 'Escenario',
};

type Filter = 'all' | AssetKind;

const TABS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'Todo' },
  { key: 'model', label: 'Modelos' },
  { key: 'animation', label: 'Animaciones' },
  { key: 'scene', label: 'Escenarios' },
];

interface LibraryItem {
  id: string;
  type: AssetKind;
  name: string;
  description: string;
  source: string | null;
  sceneStateId?: string;
}

function isRegisteredInCode(asset: ProjectAssetLink): boolean {
  if (asset.type === 'model') return Boolean(getModelById(asset.id));
  if (asset.type === 'animation') return Boolean(getAnimationById(asset.id));
  return Boolean(getSceneById(asset.id));
}

function TabBar({
  value,
  onChange,
  counts,
}: {
  value: Filter;
  onChange: (f: Filter) => void;
  counts?: Record<Filter, number>;
}) {
  return (
    <div className="flex items-center gap-5 border-b border-neutral-800">
      {TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={`-mb-px border-b-2 pb-2 text-sm cursor-pointer transition ${
            value === tab.key
              ? 'border-amber-500 text-neutral-100'
              : 'border-transparent text-neutral-500 hover:text-neutral-300'
          }`}
        >
          {tab.label}
          {counts && <span className="ml-1.5 text-neutral-600">{counts[tab.key]}</span>}
        </button>
      ))}
    </div>
  );
}

export function ProjectView({
  project,
  allProjects,
  onBack,
  onOpenInStudio,
  onLinkAsset,
  onUnlinkAsset,
  onCreateCustomScene,
}: ProjectViewProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [addMode, setAddMode] = useState<'library' | 'scene'>('library');
  const [libFilter, setLibFilter] = useState<Filter>('all');
  const [libSearch, setLibSearch] = useState('');

  const manifest = useMemo(() => getGlobalLibraryManifest(), []);
  const [newSceneName, setNewSceneName] = useState('');
  const [newSceneBase, setNewSceneBase] = useState(manifest.scenes[0]?.id ?? 'snowy-forest');
  const [newSceneNotes, setNewSceneNotes] = useState('');

  const counts = useMemo(() => {
    const c = (t: AssetKind) => project.assets.filter((a) => a.type === t).length;
    return { all: project.assets.length, model: c('model'), animation: c('animation'), scene: c('scene') };
  }, [project.assets]);

  const visibleAssets = useMemo(
    () => (filter === 'all' ? project.assets : project.assets.filter((a) => a.type === filter)),
    [project.assets, filter]
  );

  const library = useMemo(() => {
    const keyOf = (a: { type: AssetKind; id: string; sceneStateId?: string }) =>
      `${a.type}:${a.id}:${a.sceneStateId ?? ''}`;
    const existing = new Set(project.assets.map(keyOf));
    const items: LibraryItem[] = [];
    const push = (item: LibraryItem) => {
      const key = keyOf(item);
      if (existing.has(key) || items.some((it) => keyOf(it) === key)) return;
      items.push(item);
    };
    manifest.models.forEach((m) => push({ ...m, type: 'model', source: null }));
    manifest.animations.forEach((a) => push({ ...a, type: 'animation', source: null }));
    manifest.scenes.forEach((s) => push({ ...s, type: 'scene', source: null }));
    // Escenarios guardados en otros proyectos también se pueden reutilizar.
    for (const other of allProjects) {
      if (other.id === project.id) continue;
      for (const a of other.assets) {
        push({
          id: a.id,
          type: a.type,
          name: a.name,
          description: a.notes ?? '',
          source: other.name,
          sceneStateId: a.sceneStateId,
        });
      }
    }
    return items;
  }, [manifest, allProjects, project]);

  const visibleLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return library.filter(
      (it) =>
        (libFilter === 'all' || it.type === libFilter) &&
        (!q || it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q))
    );
  }, [library, libFilter, libSearch]);

  const closeAdd = () => {
    setShowAdd(false);
    setLibSearch('');
  };

  const handleCreateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSceneName.trim()) return;
    await onCreateCustomScene(
      newSceneName.trim(),
      newSceneBase,
      newSceneNotes.trim() || 'Escenario personalizado'
    );
    setNewSceneName('');
    setNewSceneNotes('');
    closeAdd();
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-200">
      <header className="border-b border-neutral-800">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Proyectos
          </button>
          <span className="text-neutral-700">/</span>
          <h1 className="text-[15px] font-semibold text-neutral-100 truncate mr-auto">{project.name}</h1>

          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-neutral-950 font-medium px-3 py-1.5 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Agregar
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-6">
        {project.description && (
          <p className="text-sm text-neutral-400 max-w-3xl mb-6">{project.description}</p>
        )}

        <TabBar value={filter} onChange={setFilter} counts={counts} />

        {visibleAssets.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-neutral-400">Aquí no hay nada todavía.</p>
            <button
              type="button"
              onClick={() => setShowAdd(true)}
              className="mt-2 text-sm text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              Agregar desde la biblioteca
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-6">
            {visibleAssets.map((asset) => {
              const registered = isRegisteredInCode(asset);
              const open = () =>
                onOpenInStudio({ kind: asset.type, id: asset.id, sceneStateId: asset.sceneStateId });

              return (
                <article key={`${asset.type}:${asset.id}:${asset.sceneStateId ?? ''}`} className="group relative">
                  <button
                    type="button"
                    onClick={open}
                    title={asset.notes || undefined}
                    className="block w-full overflow-hidden rounded-lg ring-1 ring-neutral-800 hover:ring-amber-500/70 transition cursor-pointer"
                  >
                    <AssetThumb kind={asset.type} id={asset.id} className="aspect-[4/3]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => void onUnlinkAsset(asset.id, asset.type, asset.sceneStateId)}
                    className="absolute top-1.5 right-1.5 rounded bg-neutral-950/80 p-1 text-neutral-400 hover:text-red-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                    title="Quitar del proyecto (no borra el archivo)"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>

                  <button type="button" onClick={open} className="mt-2 block text-left cursor-pointer">
                    <span className="block text-sm text-neutral-100 leading-snug">{asset.name}</span>
                    <span className="block text-xs text-neutral-500 mt-0.5" title={`id: ${asset.id}`}>
                      {KIND_LABELS[asset.type]}
                      {asset.sceneStateId && ' · editado'}
                      {!registered && <span className="text-red-400/80"> · no se encuentra en código</span>}
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={closeAdd}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl h-[80vh] rounded-lg bg-neutral-900 border border-neutral-800 flex flex-col"
          >
            <div className="flex items-center gap-4 px-5 pt-4">
              <h3 className="text-sm font-semibold text-neutral-100 mr-auto">Agregar al proyecto</h3>
              <div className="flex rounded-md bg-neutral-950 p-0.5 text-xs">
                {(
                  [
                    ['library', 'Desde la biblioteca'],
                    ['scene', 'Escenario nuevo'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAddMode(key)}
                    className={`rounded px-3 py-1 cursor-pointer ${
                      addMode === key ? 'bg-neutral-800 text-neutral-100' : 'text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={closeAdd} className="p-1 text-neutral-500 hover:text-neutral-200 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {addMode === 'library' ? (
              <>
                <div className="px-5 pt-4 flex items-end gap-4">
                  <div className="flex-1">
                    <TabBar value={libFilter} onChange={setLibFilter} />
                  </div>
                  <div className="relative w-48 mb-2">
                    <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      value={libSearch}
                      onChange={(e) => setLibSearch(e.target.value)}
                      placeholder="Buscar"
                      className="w-full rounded-md bg-neutral-950 border border-neutral-800 pl-8 pr-2 py-1 text-sm focus:outline-none focus:border-neutral-600"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-4">
                  {visibleLibrary.length === 0 ? (
                    <p className="py-12 text-center text-sm text-neutral-500">
                      {library.length === 0 ? 'Ya agregaste todo lo que hay en la biblioteca.' : 'Nada coincide.'}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      {visibleLibrary.map((item) => (
                        <button
                          key={`${item.type}:${item.id}:${item.sceneStateId ?? ''}`}
                          type="button"
                          title={item.description}
                          onClick={() =>
                            void onLinkAsset({
                              id: item.id,
                              type: item.type,
                              name: item.name,
                              notes: item.description,
                              sceneStateId: item.sceneStateId,
                            })
                          }
                          className="group text-left cursor-pointer"
                        >
                          <div className="relative overflow-hidden rounded-md ring-1 ring-neutral-800 group-hover:ring-amber-500/70">
                            <AssetThumb kind={item.type} id={item.id} className="aspect-[4/3]" />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-medium text-white opacity-0 group-hover:opacity-100 transition">
                              + Agregar
                            </span>
                          </div>
                          <span className="mt-1.5 block text-sm text-neutral-200 leading-snug">{item.name}</span>
                          <span className="block text-xs text-neutral-500">
                            {KIND_LABELS[item.type]}
                            {item.source && ` · de ${item.source}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <p className="border-t border-neutral-800 px-5 py-2.5 text-xs text-neutral-500">
                  Los modelos, animaciones y escenarios nuevos se crean como archivos en{' '}
                  <code className="text-neutral-400">src/assets/</code> y aparecen aquí solos.
                </p>
              </>
            ) : (
              <form onSubmit={(e) => void handleCreateScene(e)} className="flex-1 px-5 py-5 space-y-4 max-w-md">
                <p className="text-xs text-neutral-400">
                  Hace una copia editable de un escenario base: puedes mover objetos, agregar modelos y guardar
                  cámaras sin tocar el original.
                </p>
                <label className="block">
                  <span className="block text-xs text-neutral-400 mb-1">Nombre</span>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newSceneName}
                    onChange={(e) => setNewSceneName(e.target.value)}
                    placeholder="Emboscada nocturna"
                    className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs text-neutral-400 mb-1">Basado en</span>
                  <select
                    value={newSceneBase}
                    onChange={(e) => setNewSceneBase(e.target.value)}
                    className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
                  >
                    {manifest.scenes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-xs text-neutral-400 mb-1">Nota (opcional)</span>
                  <input
                    type="text"
                    value={newSceneNotes}
                    onChange={(e) => setNewSceneNotes(e.target.value)}
                    className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
                  />
                </label>
                <button
                  type="submit"
                  disabled={!newSceneName.trim()}
                  className="rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-medium text-sm px-3 py-1.5 cursor-pointer"
                >
                  Crear y abrir en el estudio
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
