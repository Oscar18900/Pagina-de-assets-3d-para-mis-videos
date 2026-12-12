import type {
  AnimationAssetDefinition,
  ModelAssetDefinition,
  SceneAssetDefinition,
} from './types';

interface AssetModule<T> {
  default?: T;
}

const modelModules = import.meta.glob<AssetModule<ModelAssetDefinition>>('./models/*.ts', {
  eager: true,
});
const animationModules = import.meta.glob<AssetModule<AnimationAssetDefinition>>(
  './animations/*.ts',
  { eager: true }
);
const sceneModules = import.meta.glob<AssetModule<SceneAssetDefinition>>('./scenes/*.ts', {
  eager: true,
});

function collectRegistry<T extends { id: string }>(
  modules: Record<string, AssetModule<T>>
): T[] {
  const list: T[] = [];
  const seen = new Set<string>();
  for (const mod of Object.values(modules)) {
    const def = mod.default;
    if (def && typeof def.id === 'string' && !seen.has(def.id)) {
      seen.add(def.id);
      list.push(def);
    }
  }
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

export function getModels(): ModelAssetDefinition[] {
  return collectRegistry(modelModules);
}

export function getModelById(id: string): ModelAssetDefinition | undefined {
  return getModels().find((m) => m.id === id);
}

export function getAnimations(): AnimationAssetDefinition[] {
  return collectRegistry(animationModules);
}

export function getAnimationById(id: string): AnimationAssetDefinition | undefined {
  return getAnimations().find((a) => a.id === id);
}

export function getAnimationsForModel(modelId: string): AnimationAssetDefinition[] {
  return getAnimations().filter((a) => a.targetModelId === modelId);
}

export function getScenes(): SceneAssetDefinition[] {
  return collectRegistry(sceneModules);
}

export function getSceneById(id: string): SceneAssetDefinition | undefined {
  return getScenes().find((s) => s.id === id);
}

export interface GlobalLibraryManifest {
  models: Array<{ id: string; name: string; description: string; tags?: string[] }>;
  animations: Array<{
    id: string;
    name: string;
    description: string;
    targetModelId: string;
    defaultDurationSec: number;
  }>;
  scenes: Array<{ id: string; name: string; description: string; tags?: string[] }>;
}

export function getGlobalLibraryManifest(): GlobalLibraryManifest {
  return {
    models: getModels().map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      tags: m.tags,
    })),
    animations: getAnimations().map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
      targetModelId: a.targetModelId,
      defaultDurationSec: a.defaultDurationSec,
    })),
    scenes: getScenes().map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      tags: s.tags,
    })),
  };
}
