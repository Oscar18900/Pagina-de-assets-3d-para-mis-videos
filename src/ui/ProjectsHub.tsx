import { useMemo, useState } from 'react';
import {
  Box,
  Calendar,
  Check,
  Edit3,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Project } from '../types/project';
import { AssetThumb } from './AssetThumb';

interface ProjectsHubProps {
  projects: Project[];
  loading: boolean;
  error: string | null;
  onOpenProject: (projectId: string) => void;
  onCreateProject: (name: string, description: string) => Promise<void>;
  onRenameProject: (projectId: string, newName: string) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

export function ProjectsHub({
  projects,
  loading,
  error,
  onOpenProject,
  onCreateProject,
  onRenameProject,
  onDeleteProject,
}: ProjectsHubProps) {
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.assets.some((a) => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q))
    );
  }, [projects, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await onCreateProject(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
      setShowCreateModal(false);
    } finally {
      setCreating(false);
    }
  };

  const handleSaveRename = async (projectId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRenameProject(projectId, trimmed);
    setEditingId(null);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                Estudio 3D Low-Poly
              </h1>
              <p className="text-xs text-zinc-400">
                Assets, animaciones y exportación para After Effects 2024+ y Blender
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar proyecto o asset..."
                className="w-full rounded-lg bg-zinc-900 border border-zinc-800 pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-medium px-4 py-2 text-sm transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nuevo Proyecto
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-base font-medium text-zinc-200">Hub de Proyectos</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Guardado en disco en <code className="text-zinc-400">data/projects.json</code>
            </p>
          </div>
          <span className="text-xs text-zinc-400 bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-full">
            {filtered.length} {filtered.length === 1 ? 'proyecto' : 'proyectos'}
          </span>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-52 rounded-2xl border border-zinc-800 bg-zinc-900/40 animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
            <Sparkles className="w-8 h-8 text-zinc-600 mx-auto mb-3" />
            <p className="text-sm font-medium text-zinc-300">
              {search ? 'No se encontraron proyectos con ese filtro' : 'Aún no hay proyectos'}
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Crea un proyecto nuevo para organizar tus modelos, animaciones y escenarios 3D.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((project) => {
              const modelCount = project.assets.filter((a) => a.type === 'model').length;
              const animCount = project.assets.filter((a) => a.type === 'animation').length;
              const sceneCount = project.assets.filter((a) => a.type === 'scene').length;
              const isEditing = editingId === project.id;
              const isConfirmDelete = confirmDeleteId === project.id;

              return (
                <div
                  key={project.id}
                  className="group rounded-2xl border border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-900 transition flex flex-col justify-between p-5"
                >
                  <div>
                    {project.assets.length > 0 && (
                      <div className="-mx-5 -mt-5 mb-4 grid grid-cols-3 gap-px overflow-hidden rounded-t-2xl">
                        {project.assets.slice(0, 3).map((a) => (
                          <AssetThumb key={`${a.type}:${a.id}`} kind={a.type} id={a.id} className="h-24" />
                        ))}
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(project.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="flex-1 rounded-md bg-zinc-950 border border-amber-500/60 px-2.5 py-1 text-sm text-zinc-100 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(project.id)}
                            className="p-1.5 rounded-md bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                            title="Guardar nombre"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-md bg-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <h3 className="text-base font-semibold text-zinc-100 leading-snug">
                          {project.name}
                        </h3>
                      )}

                      {!isEditing && (
                        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(project.id);
                              setEditingName(project.name);
                              setConfirmDeleteId(null);
                            }}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                            title="Renombrar proyecto"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(isConfirmDelete ? null : project.id)
                            }
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            title="Eliminar proyecto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="mt-2 text-xs text-zinc-400 line-clamp-3 leading-relaxed">
                      {project.description || 'Sin descripción.'}
                    </p>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800/80 px-2 py-1 text-[11px] text-zinc-300">
                        <Box className="w-3 h-3 text-amber-400" />
                        {modelCount} {modelCount === 1 ? 'modelo' : 'modelos'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800/80 px-2 py-1 text-[11px] text-zinc-300">
                        <Sparkles className="w-3 h-3 text-emerald-400" />
                        {animCount} {animCount === 1 ? 'animación' : 'animaciones'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800/80 px-2 py-1 text-[11px] text-zinc-300">
                        <Layers className="w-3 h-3 text-sky-400" />
                        {sceneCount} {sceneCount === 1 ? 'escenario' : 'escenarios'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <Calendar className="w-3 h-3" />
                      {new Date(project.updatedAt || project.createdAt).toLocaleDateString('es-MX', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </span>

                    {isConfirmDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onDeleteProject(project.id)}
                          className="rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium px-2.5 py-1.5 cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs px-2.5 py-1.5 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 text-zinc-100 text-xs font-medium px-3 py-1.5 transition cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Abrir proyecto
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal Crear Proyecto */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-zinc-100">Nuevo Proyecto</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Nombre del proyecto
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ej. Documental Era del Hielo"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Descripción
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Qué clips, personajes o escenarios incluye este proyecto..."
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm px-4 py-2 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating || !newName.trim()}
                  className="rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-medium text-sm px-4 py-2 cursor-pointer"
                >
                  {creating ? 'Creando...' : 'Crear Proyecto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
