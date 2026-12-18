import { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function summary(project: Project): string {
  const count = (t: string) => project.assets.filter((a) => a.type === t).length;
  const parts = [
    count('model') && plural(count('model'), 'modelo', 'modelos'),
    count('animation') && plural(count('animation'), 'animación', 'animaciones'),
    count('scene') && plural(count('scene'), 'escenario', 'escenarios'),
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Vacío';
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
  const [showCreate, setShowCreate] = useState(false);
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
      setShowCreate(false);
    } finally {
      setCreating(false);
    }
  };

  const handleSaveRename = async (projectId: string) => {
    const trimmed = editingName.trim();
    if (trimmed) await onRenameProject(projectId, trimmed);
    setEditingId(null);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-200">
      <header className="border-b border-neutral-800">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center gap-4">
          <h1 className="text-[15px] font-semibold text-neutral-100 mr-auto">Estudio 3D</h1>

          <div className="relative w-64">
            <Search className="w-4 h-4 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar"
              className="w-full rounded-md bg-neutral-900 border border-neutral-800 pl-8 pr-3 py-1.5 text-sm placeholder:text-neutral-500 focus:outline-none focus:border-neutral-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-neutral-950 font-medium px-3 py-1.5 text-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo proyecto
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <h2 className="text-sm text-neutral-400 mb-4">Proyectos</h2>

        {error && (
          <p className="mb-6 rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>
        )}

        {loading ? (
          <p className="text-sm text-neutral-500">Cargando…</p>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-neutral-300">
              {search ? 'Nada coincide con tu búsqueda.' : 'Todavía no tienes proyectos.'}
            </p>
            {!search && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-3 text-sm text-amber-400 hover:text-amber-300 cursor-pointer"
              >
                Crear el primero
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((project) => {
              const isEditing = editingId === project.id;
              const isConfirmDelete = confirmDeleteId === project.id;
              const previews = project.assets.slice(0, 3);

              return (
                <article key={project.id} className="group">
                  <button
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="block w-full overflow-hidden rounded-lg bg-neutral-900 cursor-pointer ring-1 ring-neutral-800 hover:ring-neutral-600 transition"
                  >
                    {previews.length > 0 ? (
                      <div className="grid grid-cols-3 gap-px aspect-[16/7]">
                        {previews.map((a) => (
                          <AssetThumb key={`${a.type}:${a.id}`} kind={a.type} id={a.id} className="h-full" />
                        ))}
                        {Array.from({ length: 3 - previews.length }).map((_, i) => (
                          <div key={i} className="bg-neutral-900" />
                        ))}
                      </div>
                    ) : (
                      <div className="aspect-[16/7] flex items-center justify-center text-xs text-neutral-600">
                        Sin assets
                      </div>
                    )}
                  </button>

                  <div className="mt-2.5 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(project.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="flex-1 min-w-0 rounded bg-neutral-900 border border-neutral-700 px-2 py-0.5 text-sm focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(project.id)}
                            className="p-1 text-neutral-300 hover:text-white cursor-pointer"
                            title="Guardar"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 text-neutral-500 hover:text-neutral-300 cursor-pointer"
                            title="Cancelar"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="text-sm font-medium text-neutral-100 hover:underline text-left cursor-pointer"
                        >
                          {project.name}
                        </button>
                      )}
                      <p className="text-xs text-neutral-500 mt-0.5">
                        {summary(project)} ·{' '}
                        {new Date(project.updatedAt || project.createdAt).toLocaleDateString('es-MX', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </p>
                    </div>

                    {!isEditing &&
                      (isConfirmDelete ? (
                        <div className="flex items-center gap-2 text-xs shrink-0">
                          <span className="text-neutral-400">¿Borrar?</span>
                          <button
                            type="button"
                            onClick={() => void onDeleteProject(project.id)}
                            className="text-red-400 hover:text-red-300 cursor-pointer"
                          >
                            Sí
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-neutral-400 hover:text-neutral-200 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(project.id);
                              setEditingName(project.name);
                              setConfirmDeleteId(null);
                            }}
                            className="p-1.5 text-neutral-500 hover:text-neutral-200 cursor-pointer"
                            title="Renombrar"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(project.id)}
                            className="p-1.5 text-neutral-500 hover:text-red-400 cursor-pointer"
                            title="Eliminar proyecto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowCreate(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-sm rounded-lg bg-neutral-900 border border-neutral-800 p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-neutral-100">Nuevo proyecto</h3>
            <label className="block">
              <span className="block text-xs text-neutral-400 mb-1">Nombre</span>
              <input
                type="text"
                required
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Qué hacer si te mandan a la prehistoria"
                className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs text-neutral-400 mb-1">Nota (opcional)</span>
              <textarea
                rows={2}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-md bg-neutral-950 border border-neutral-800 px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-md px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-neutral-950 font-medium text-sm px-3 py-1.5 cursor-pointer"
              >
                {creating ? 'Creando…' : 'Crear'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
