export type AssetKind = 'model' | 'animation' | 'scene';

export interface ProjectAssetLink {
  id: string;
  type: AssetKind;
  name: string;
  notes?: string;
  sceneStateId?: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  assets: ProjectAssetLink[];
}

export interface ProjectsManifest {
  projects: Project[];
}
