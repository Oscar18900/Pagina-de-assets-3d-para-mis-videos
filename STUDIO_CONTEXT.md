# STUDIO_CONTEXT.md — Contexto Compacto y Portable

Copia y pega este archivo en cualquier chat nuevo (Gemini Web, ChatGPT, Claude, Antigravity, etc.) para que la IA entienda exactamente cómo generar modelos, animaciones y escenarios compatibles con este estudio.

---

## Qué es este proyecto
Estudio local 3D Low-Poly (**Vite + React + TypeScript + Tailwind + Three.js + Theatre.js**) diseñado para crear assets modulares en código y exportarlos listos para **After Effects 2024+** y **Blender**:
- **`.glb` animado:** hornea transforms frame a frame de `worldGroup` a `THREE.AnimationClip`.
- **FX Pass (PNG Alpha `.zip`):** renderiza solo `fxGroup` sobre fondo 100% transparente con opción **Holdout/Matte** (oclusión contra `worldGroup`).
- **Completo (PNG Alpha `.zip` o Video MP4/WebM):** captura determinista con relación de aspecto (`16:9`, `9:16`, `1:1`, `Libre`) y fondos (`dark-studio`, `sunset`, `day`, `chroma-green`, `chroma-blue`, `transparent`).
- **Dope Sheet de Keyframes del Esqueleto (estilo After Effects):** permite hornear cualquier animación procedural a keyframes por hueso (`◆`), editar poses en 3D con `TransformControls` + `Auto-Key`, cambiar interpolación (`linear`, `ease-in-out`, `hold`) y guardar en `data/animations/<id>.json`.
- **Persistencia en disco (`vite/diskApiPlugin.ts`):** `/api/projects`, `/api/scenes/:id`, `/api/animations/:id`, `/api/theatre-state/:id`, `/api/exports`.

---

## Rutas Clave del Repositorio
- `src/assets/types.ts` — Contratos TypeScript (`ModelAssetDefinition`, `AnimationAssetDefinition`, `SceneAssetDefinition`, `SkeletonKeyframeTrack`, `SavedKeyframeClip`).
- `src/assets/registry.ts` — Auto-descubrimiento con `import.meta.glob('./models/*.ts' | './animations/*.ts' | './scenes/*.ts')`.
- `src/assets/models/*.ts` — Modelos/props low-poly (ej. `smilodon.ts`, `pineTree.ts`, `rock.ts`).
- `src/assets/animations/*.ts` — Clips procedurales (ej. `smilodonStalk.ts`).
- `src/assets/scenes/*.ts` — Escenarios (ej. `snowyForest.ts`).
- `src/assets/utils/ik.ts` — Solvers analíticos de IK (`solveTwoBoneIKSagittal`, `solveThreeSegmentHindIK`).
- `src/studio/StudioEngine.ts` — Motor Three.js, `OrbitControls`, `TransformControls`, overlay de esqueleto, raycasting y telemetría.
- `src/studio/keyframeTrackSystem.ts` — Evaluador de keyframes por cuaterniones (`slerp`) y horneado procedural → keyframes.
- `src/ui/KeyframeTimeline.tsx` — Dope Sheet visual en español con diamantes arrastrables, Auto-Key e inspector numérico.
- `src/studio/glbBaker.ts`, `pngExporter.ts`, `videoExporter.ts`, `glbImporter.ts` — Exportación e importación `.glb`.
- `src/studio/theatreManager.ts` — Integración `@theatre/core` + `@theatre/studio`.
- `mcp-server/index.mjs` — Servidor MCP local (`stdio` + Playwright headless) con `list_projects_and_assets`, `create_project`, `validate_asset`, `render_preview`, `export_asset`.

---

## Contratos TypeScript Exactos

### 1. Modelo (`src/assets/models/<nombre>.ts`)
Cada clave dentro de `rig` (excepto `root`) aparece automáticamente como pista editable en el **Dope Sheet** del Estudio:
```ts
import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

export function buildMiModelo({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const group = new THREE.Group();
  group.name = 'mi-modelo';

  const radial = detailLevel === 'ultra-low' ? 5 : detailLevel === 'low' ? 7 : 10;
  const mat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.85,
    flatShading: true, // OBLIGATORIO para estética low-poly
  });

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(0, 0.5, 0);
  group.add(bodyPivot);

  const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, radial), mat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyPivot.add(bodyMesh);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.45, 0.25); // Frente mirando hacia +Z
  bodyPivot.add(headPivot);

  return {
    group, // Base apoyada en Y = 0, frente hacia +Z
    rig: {
      root: group,
      bodyPivot,
      headPivot,
    },
    metadata: {
      id: 'mi-modelo',
      name: 'Mi Modelo Low-Poly',
      description: 'Descripción breve del modelo.',
      tags: ['low-poly'],
      recommendedDurationSec: 3.0,
      hasFx: false,
      defaultCamera: {
        position: [2.8, 1.6, 3.2],
        target: [0, 0.6, 0],
        fov: 42,
      },
    },
  };
}

const miModeloAsset: ModelAssetDefinition = {
  id: 'mi-modelo',
  name: 'Mi Modelo Low-Poly',
  description: 'Descripción breve del modelo.',
  tags: ['low-poly'],
  defaultAnimationId: 'mi-animacion', // opcional
  build: buildMiModelo,
};

export default miModeloAsset;
```

### 2. Animación Procedural (`src/assets/animations/<nombre>.ts`)
Debe ciclar suavemente con `normalizedTime` en `[0, 1]`. Además, el usuario podrá pulsar **"Hornear poses"** en el Estudio para convertirla en keyframes editables:
```ts
import type { AnimationAssetDefinition } from '../types';

const miAnimacion: AnimationAssetDefinition = {
  id: 'mi-animacion',
  name: 'Mi Animación',
  description: 'Descripción del ciclo.',
  targetModelId: 'mi-modelo',
  defaultDurationSec: 3.0,
  controls: [
    { key: 'intensity', label: 'Intensidad', type: 'number', defaultValue: 1, min: 0, max: 2, step: 0.1 },
  ],
  update(rig, normalizedTime, options = {}) {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;
    const intensity = typeof options.intensity === 'number' ? options.intensity : 1;

    if (rig.headPivot) {
      rig.headPivot.rotation.x = Math.sin(phase) * 0.25 * intensity;
    }
  },
};

export default miAnimacion;
```

### 3. Escenario (`src/assets/scenes/<nombre>.ts`)
Separación estricta: geometría sólida en `worldGroup`, partículas/efectos en `fxGroup`.
```ts
import * as THREE from 'three';
import type { SceneAssetDefinition, SceneObjectEntry } from '../types';

const miEscena: SceneAssetDefinition = {
  id: 'mi-escena',
  name: 'Mi Escena Low-Poly',
  description: 'Descripción del escenario.',
  defaultLighting: 'dark-studio',
  defaultDurationSec: 3.2,
  build({ detailLevel }) {
    const worldGroup = new THREE.Group(); // SOLO mallas sólidas exportables a .glb
    const fxGroup = new THREE.Group();    // SOLO THREE.Points / partículas
    const objects: SceneObjectEntry[] = [];

    // Construir terreno/objetos dentro de worldGroup y registrarlos en `objects`

    return {
      worldGroup,
      fxGroup,
      objects,
      update(normalizedTime, options = {}) {
        // Actualizar animaciones y partículas usando normalizedTime en [0, 1]
      },
      metadata: {
        id: 'mi-escena',
        name: 'Mi Escena Low-Poly',
        description: '...',
        recommendedDurationSec: 3.2,
        hasFx: false,
      },
    };
  },
};

export default miEscena;
```

---

## Reglas Obligatorias para Cualquier Asset Nuevo
1. **Frente en `+Z`**, **piso en `Y = 0`**, **1 unidad = 1 metro**.
2. Todos los materiales estándar con **`flatShading: true`**.
3. Soporte real de **`detailLevel`** (`'ultra-low' | 'low' | 'medium'`) cambiando subdivisiones/triángulos.
4. **Nunca** meter `THREE.Points` / partículas dentro de `worldGroup` (van en `fxGroup`).
5. Exponer todos los pivotes animables en `rig` para que funcionen con el **Dope Sheet** y el **GLB Baker**.
6. Si estás trabajando en local con herramientas: ejecuta `npm run build`, valida con MCP (`validate_asset` + `render_preview`) y haz `git add -A && git commit && git push origin main`.

---

## Prompt listo para pegar en Gemini Web (o cualquier chat externo)
```text
Actúa como desarrollador Three.js + TypeScript para mi Estudio Local 3D Low-Poly.
A continuación te pego el contexto técnico exacto (`STUDIO_CONTEXT.md`).
Genera archivos `.ts` completos y autocontenidos listos para guardar en:
- `src/assets/models/<nombre>.ts` (ModelAssetDefinition con `export default`)
- `src/assets/animations/<nombre>.ts` (AnimationAssetDefinition con `export default`)
- `src/assets/scenes/<nombre>.ts` (SceneAssetDefinition con `export default`)
Cumple estrictamente: frente +Z, piso Y=0, flatShading: true, detailLevel cuantificable, rig con pivotes claros para el Dope Sheet y worldGroup separado de fxGroup.
```
