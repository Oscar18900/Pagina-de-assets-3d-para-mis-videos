import type { SavedKeyframeClip, SavedSceneState } from '../assets/types';
import type { ProjectsManifest } from '../types/project';

export async function fetchProjects(): Promise<ProjectsManifest> {
  const res = await fetch('/api/projects');
  if (!res.ok) {
    throw new Error(`Error al cargar proyectos (${res.status})`);
  }
  return (await res.json()) as ProjectsManifest;
}

export async function saveProjects(manifest: ProjectsManifest): Promise<void> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(manifest),
  });
  if (!res.ok) {
    throw new Error(`Error al guardar proyectos (${res.status})`);
  }
}

export async function listSavedSceneIds(): Promise<string[]> {
  const res = await fetch('/api/scenes');
  if (!res.ok) return [];
  const data = (await res.json()) as { scenes: string[] };
  return data.scenes ?? [];
}

export async function fetchSceneState(id: string): Promise<SavedSceneState | null> {
  const res = await fetch(`/api/scenes/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Error al cargar escena (${res.status})`);
  }
  return (await res.json()) as SavedSceneState;
}

export async function saveSceneState(id: string, state: SavedSceneState): Promise<void> {
  const res = await fetch(`/api/scenes/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) {
    throw new Error(`Error al guardar escena (${res.status})`);
  }
}

export async function fetchTheatreState(id: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(`/api/theatre-state/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Error al cargar estado Theatre.js (${res.status})`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function saveTheatreState(id: string, state: unknown): Promise<void> {
  const res = await fetch(`/api/theatre-state/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) {
    throw new Error(`Error al guardar estado Theatre.js (${res.status})`);
  }
}

export async function fetchKeyframeClip(id: string): Promise<SavedKeyframeClip | null> {
  const res = await fetch(`/api/animations/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Error al cargar keyframes (${res.status})`);
  }
  return (await res.json()) as SavedKeyframeClip;
}

export async function saveKeyframeClip(id: string, clip: SavedKeyframeClip): Promise<void> {
  const res = await fetch(`/api/animations/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(clip),
  });
  if (!res.ok) {
    throw new Error(`Error al guardar keyframes (${res.status})`);
  }
}

export async function saveExportToDisk(
  filename: string,
  data: ArrayBuffer | Uint8Array | Blob
): Promise<{ ok: boolean; filename: string; path: string; size: number }> {
  let body: Blob;
  if (data instanceof Blob) {
    body = data;
  } else {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data instanceof Uint8Array ? data : new Uint8Array(data));
    body = new Blob([copy.buffer]);
  }
  const res = await fetch('/api/exports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'x-filename': filename,
    },
    body,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Error al guardar exportación (${res.status}): ${text}`);
  }
  return (await res.json()) as { ok: boolean; filename: string; path: string; size: number };
}
