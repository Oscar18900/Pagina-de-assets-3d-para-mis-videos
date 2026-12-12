# STUDIO_CONTEXT.md — Contexto Compacto y Portable

Resumen técnico para pegar en cualquier sesión nueva con un asistente de IA.

## Qué es este proyecto
Estudio local 3D Low-Poly (Vite + React + TypeScript + Tailwind + Three.js + Theatre.js) orientado a exportar assets para **After Effects 2024+** y **Blender**:
- `.glb` animado (transforms horneados a `THREE.AnimationClip` desde `worldGroup`)
- FX Pass en secuencia PNG Alpha `.zip` (solo `fxGroup`, con modo opcional **Holdout/Matte** de `worldGroup`)
- Secuencia PNG Alpha `.zip` completa o Video MP4/WebM
- Persistencia real en disco (`data/projects.json`, `data/scenes/*.json`, `data/theatre/*.json`) mediante plugin de Vite en `vite/diskApiPlugin.ts`.

## Rutas Clave
- `src/assets/types.ts` — Contratos TypeScript de modelos, animaciones y escenarios.
- `src/assets/registry.ts` — Auto-descubrimiento vía `import.meta.glob`.
- `src/assets/models/*.ts` — Constructores de modelos (`build({ detailLevel })`).
- `src/assets/animations/*.ts` — Clips procedurales (`update(rig, normalizedTime, options)`).
- `src/assets/scenes/*.ts` — Escenarios (`worldGroup`, `fxGroup`, `objects`, `update`).
- `src/assets/utils/ik.ts` — Cinemática inversa analítica (2 huesos y 3 segmentos).
- `src/studio/StudioEngine.ts` — Motor Three.js, `OrbitControls`, `TransformControls`, raycasting, cámara, iluminación.
- `src/studio/theatreManager.ts` — Integración `@theatre/core` + `@theatre/studio`.
- `src/studio/glbBaker.ts`, `pngExporter.ts`, `videoExporter.ts`, `glbImporter.ts` — Exportación e importación.
- `mcp-server/index.mjs` — Servidor MCP (`stdio` + Playwright) con `list_projects_and_assets`, `create_project`, `validate_asset`, `render_preview`, `export_asset`.

## Contratos Mínimos

### Modelo (`src/assets/models/<id>.ts`)
```ts
import * as THREE from 'three';
import type { ModelAssetDefinition } from '../types';

const asset: ModelAssetDefinition = {
  id: 'mi-modelo',
  name: 'Mi Modelo',
  description: 'Descripción corta',
  defaultAnimationId: 'mi-animacion', // opcional
  build({ detailLevel }) {
    const group = new THREE.Group();
    // Frente +Z, base en Y=0, flatShading: true
    return {
      group,
      rig: { root: group },
      metadata: { id: 'mi-modelo', name: 'Mi Modelo', description: '...' },
    };
  },
};
export default asset;
```

### Animación (`src/assets/animations/<id>.ts`)
```ts
import type { AnimationAssetDefinition } from '../types';

const anim: AnimationAssetDefinition = {
  id: 'mi-animacion',
  name: 'Mi Animación',
  description: 'Descripción corta',
  targetModelId: 'mi-modelo',
  defaultDurationSec: 3.0,
  update(rig, normalizedTime, options) {
    // normalizedTime en [0, 1]
  },
};
export default anim;
```

### Escenario (`src/assets/scenes/<id>.ts`)
```ts
import * as THREE from 'three';
import type { SceneAssetDefinition } from '../types';

const scene: SceneAssetDefinition = {
  id: 'mi-escena',
  name: 'Mi Escena',
  description: 'Descripción corta',
  defaultLighting: 'dark-studio',
  defaultDurationSec: 4.0,
  build({ detailLevel }) {
    const worldGroup = new THREE.Group(); // Solo geometría sólida exportable a .glb
    const fxGroup = new THREE.Group();    // Solo partículas / FX no-.glb
    return {
      worldGroup,
      fxGroup,
      objects: [],
      update(normalizedTime, options) {},
      metadata: { id: 'mi-escena', name: 'Mi Escena', description: '...', hasFx: true },
    };
  },
};
export default scene;
```

## Convenciones rápidas
1. Frente en `+Z`, piso en `Y = 0`, 1 unidad = 1 metro, `flatShading: true`.
2. Todo modelo/escenario debe responder a `detailLevel` (`'ultra-low' | 'low' | 'medium'`).
3. Tras crear o editar assets: `npm run build`, validar con MCP (`validate_asset` + `render_preview`), `git add`, `git commit`, `git push origin main`.
