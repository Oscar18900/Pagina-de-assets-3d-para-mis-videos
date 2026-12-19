import { useCallback, useEffect, useState } from 'react';
import { fetchProjects, saveProjects, saveSceneState } from './studio/apiClient';
import type { AssetKind, Project, ProjectAssetLink } from './types/project';
import { ProjectsHub } from './ui/ProjectsHub';
import { ProjectView } from './ui/ProjectView';
import { StudioView } from './ui/StudioView';

type RouteState =
  | { view: 'hub' }
  | { view: 'project'; projectId: string }
  | {
      view: 'studio';
      projectId: string | null;
      kind: AssetKind;
      id: string;
      sceneStateId?: string;
    };

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

function getInitialRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const id = params.get('id');
  const kind = (params.get('type') as AssetKind | null) ?? 'scene';
  if (mode === 'studio' && id) {
    return {
      view: 'studio',
      projectId: params.get('projectId'),
      kind,
      id,
      sceneStateId: params.get('sceneStateId') ?? undefined,
    };
  }
  return { view: 'hub' };
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteState>(getInitialRoute);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProjects();
      setProjects(data.projects ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar proyectos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const persistProjects = async (next: Project[]) => {
    setProjects(next);
    await saveProjects({ projects: next });
  };

  const handleCreateProject = async (name: string, description: string) => {
    const now = new Date().toISOString();
    let id = slugify(name);
    if (projects.some((p) => p.id === id)) {
      id = `${id}-${Date.now().toString().slice(-4)}`;
    }
    const newProject: Project = {
      id,
      name,
      description,
      createdAt: now,
      updatedAt: now,
      assets: [],
    };
    await persistProjects([newProject, ...projects]);
  };

  const handleRenameProject = async (projectId: string, newName: string) => {
    const now = new Date().toISOString();
    const next = projects.map((p) =>
      p.id === projectId ? { ...p, name: newName, updatedAt: now } : p
    );
    await persistProjects(next);
  };

  const handleDeleteProject = async (projectId: string) => {
    const next = projects.filter((p) => p.id !== projectId);
    await persistProjects(next);
  };

  const handleLinkAsset = async (projectId: string, asset: ProjectAssetLink) => {
    const now = new Date().toISOString();
    const next = projects.map((p) => {
      if (p.id !== projectId) return p;
      // Un escenario editado comparte id con su base: se distingue por sceneStateId.
      if (
        p.assets.some(
          (a) => a.id === asset.id && a.type === asset.type && a.sceneStateId === asset.sceneStateId
        )
      )
        return p;
      return { ...p, updatedAt: now, assets: [...p.assets, asset] };
    });
    await persistProjects(next);
  };

  const handleUnlinkAsset = async (
    projectId: string,
    assetId: string,
    type: AssetKind,
    sceneStateId?: string
  ) => {
    const now = new Date().toISOString();
    const next = projects.map((p) => {
      if (p.id !== projectId) return p;
      return {
        ...p,
        updatedAt: now,
        assets: p.assets.filter(
          (a) => !(a.id === assetId && a.type === type && a.sceneStateId === sceneStateId)
        ),
      };
    });
    await persistProjects(next);
  };

  const handleCreateCustomScene = async (
    projectId: string,
    name: string,
    baseSceneId: string,
    notes: string
  ) => {
    const sceneStateId = `${slugify(name)}-${Date.now().toString().slice(-4)}`;
    await saveSceneState(sceneStateId, {
      id: sceneStateId,
      detailLevel: 'medium',
      lightingPreset: 'dark-studio',
      objects: [],
      cameraBookmarks: [],
      updatedAt: new Date().toISOString(),
    });
    await handleLinkAsset(projectId, {
      id: baseSceneId,
      type: 'scene',
      name,
      notes,
      sceneStateId,
    });
    setRoute({
      view: 'studio',
      projectId,
      kind: 'scene',
      id: baseSceneId,
      sceneStateId,
    });
  };

  if (route.view === 'studio') {
    return (
      <StudioView
        target={{ kind: route.kind, id: route.id, sceneStateId: route.sceneStateId }}
        onBack={() =>
          setRoute(route.projectId ? { view: 'project', projectId: route.projectId } : { view: 'hub' })
        }
      />
    );
  }

  if (route.view === 'project') {
    const activeProject = projects.find((p) => p.id === route.projectId);
    if (!activeProject) {
      return (
        <ProjectsHub
          projects={projects}
          loading={loading}
          error={error}
          onOpenProject={(projectId) => setRoute({ view: 'project', projectId })}
          onCreateProject={handleCreateProject}
          onRenameProject={handleRenameProject}
          onDeleteProject={handleDeleteProject}
        />
      );
    }

    return (
      <ProjectView
        project={activeProject}
        allProjects={projects}
        onBack={() => setRoute({ view: 'hub' })}
        onOpenInStudio={(target) =>
          setRoute({
            view: 'studio',
            projectId: activeProject.id,
            kind: target.kind,
            id: target.id,
            sceneStateId: target.sceneStateId,
          })
        }
        onLinkAsset={(asset) => handleLinkAsset(activeProject.id, asset)}
        onUnlinkAsset={(assetId, type, sceneStateId) =>
          handleUnlinkAsset(activeProject.id, assetId, type, sceneStateId)
        }
        onCreateCustomScene={(name, baseSceneId, notes) =>
          handleCreateCustomScene(activeProject.id, name, baseSceneId, notes)
        }
      />
    );
  }

  return (
    <ProjectsHub
      projects={projects}
      loading={loading}
      error={error}
      onOpenProject={(projectId) => setRoute({ view: 'project', projectId })}
      onCreateProject={handleCreateProject}
      onRenameProject={handleRenameProject}
      onDeleteProject={handleDeleteProject}
    />
  );
}
