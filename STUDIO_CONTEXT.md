# STUDIO_CONTEXT.md — Guía Completa para Chats Web (Gemini Web, ChatGPT, Claude)

> **Ámbito de este archivo:** Este documento está diseñado exclusivamente para **asistentes de chat web externos** (sin acceso a terminal, `npm run build`, MCP ni Git). Tu único trabajo es generar **código TypeScript limpio, completo y listo para copiar/pegar** en el proyecto.

---

## 1. Regla de Entregables (Qué archivos debes entregar)
Antes de responder, identifica qué pidió el usuario y aplica esta regla estricta:

1. **Si pide un personaje, criatura, vehículo o prop nuevo (sin animación específica):**
   - Entrega **1 archivo completo**: `src/assets/models/<nombre>.ts`.
2. **Si pide una animación para un animal/personaje NUEVO y el usuario NO pegó el código `.ts` del modelo:**
   - **Obligatorio entregar 2 archivos completos juntos**:
     1. `src/assets/models/<nombre>.ts` (el modelo con su `rig`)
     2. `src/assets/animations/<nombreAnim>.ts` (la animación usando exactamente los mismos `id` y claves de `rig`)
   - *Nunca asumas que un modelo ya existe si el usuario no pegó su `.ts`.*
3. **Si pide una animación para un modelo EXISTENTE y el usuario SÍ pegó el código `.ts` del modelo:**
   - Entrega **1 archivo completo**: `src/assets/animations/<nombreAnim>.ts`.
   - Usa **únicamente** el `id` del modelo pegado como `targetModelId` y **exactamente** las claves de `rig` declaradas en ese archivo. No inventes huesos que no existan en su `rig`.
4. **Si pide un escenario nuevo:**
   - Entrega `src/assets/scenes/<nombreEscena>.ts` (y, si usa modelos nuevos que no fueron pegados, entrega también sus archivos `src/assets/models/<nombre>.ts`).

Al inicio de cada bloque de código indica siempre la ruta exacta donde el usuario debe guardarlo (ej. `// Guardar en: src/assets/models/lobo.ts`). Vite usa `import.meta.glob` y auto-descubre los archivos sin tocar el motor.

---

## 2. Tabla Fija de Nombres de Huesos (`rig`)
Usa estos nombres estándar en `rig: Record<string, THREE.Object3D>` para que el **Dope Sheet (Keyframes)** del estudio muestre etiquetas en español automáticamente y las animaciones sean compatibles entre cuadrúpedos:

### Cuadrúpedo Estándar
| Clave en `rig` | Parte anatómica | Obligatorio |
|---|---|---|
| `root` | Grupo raíz (`group`) en `(0, 0, 0)` | Sí |
| `bodyPivot` | Torso / centro de masa | Sí |
| `pelvisPivot` | Cadera / cuartos traseros | Recomendado |
| `neckPivot` | Cuello | Recomendado |
| `headPivot` | Cabeza | Sí |
| `jawPivot` | Mandíbula inferior | Si abre boca |
| `ear_L`, `ear_R` | Orejas izquierda y derecha | Opcional |
| `tailSeg_0`, `tailSeg_1`, ... | Segmentos encadenados de cola | Opcional |
| `frontShoulder_L`, `frontShoulder_R` | Hombro delantero Izq / Der | Sí (4 patas) |
| `frontElbow_L`, `frontElbow_R` | Codo delantero Izq / Der | Sí (4 patas) |
| `frontPaw_L`, `frontPaw_R` | Garra / pezuña delantera Izq / Der | Opcional |
| `rearHip_L`, `rearHip_R` | Cadera trasera Izq / Der | Sí (4 patas) |
| `rearKnee_L`, `rearKnee_R` | Rodilla trasera Izq / Der | Sí (4 patas) |
| `rearHock_L`, `rearHock_R` | Tobillo / corvejón trasero (si es 3 seg.) | Opcional |
| `rearPaw_L`, `rearPaw_R` | Pata trasera Izq / Der | Opcional |

### Bípedos / Props / Vehículos
- **Bípedos:** `root`, `pelvisPivot`, `bodyPivot`, `neckPivot`, `headPivot`, `armShoulder_L/R`, `armElbow_L/R`, `hip_L/R`, `knee_L/R`, `foot_L/R`.
- **Props / Árboles / Vehículos:** `root`, `trunk`, `canopyPivot`, `wheel_FL/FR/RL/RR`, `turretPivot`, etc. Devuelve solo los pivotes reales animables.

---

## 3. Convención de Pose de Reposo, Ejes y Signos (Three.js Mano Derecha)
- **Orientación frontal:** Todo personaje, vehículo o prop mira hacia **`+Z`**.
- **Lados del personaje:** **`+X`** es la **izquierda (`_L`)** del personaje; **`-X`** es su **derecha (`_R`)**.
- **Piso y unidades:** **`1 unidad = 1 metro`**. La base o patas deben descansar exactamente sobre **`Y = 0`** (sin hundirse ni flotar).
- **Pose de reposo en `0`:** Construye todos los pivotes del `rig` con `rotation.set(0, 0, 0)` en reposo. Las patas deben colgar verticalmente hacia **`-Y`** desde su pivote superior, de modo que:
  `alturaPivoteSuperiorY = upperLen + lowerLen + pawHeight` garantice que las patas toquen `Y = 0`.
- **Regla de signos de rotación (Three.js mano derecha, verificado):**
  - **Para partes que apuntan hacia `+Z` (cabeza, hocico, mandíbula, cola horizontal):**
    - `rotation.x > 0` → inclina hacia **ABAJO (`-Y`)** (baja la cabeza / abre la mandíbula).
    - `rotation.x < 0` → inclina hacia **ARRIBA (`+Y`)** (levanta la cabeza).
    - `rotation.y > 0` → gira hacia la **IZQUIERDA (`+X`)**.
    - `rotation.z > 0` → ladeado hacia la **DERECHA (`-X`)**.
  - **Para extremidades que cuelgan hacia `-Y` (patas, brazos):**
    - `rotation.x < 0` → balancea la pata hacia **ADELANTE (`+Z`)**.
    - `rotation.x > 0` → balancea la pata hacia **ATRÁS (`-Z`)**.
    - **Codo delantero felino/canino** (dobla hacia atrás): `elbow.rotation.x > 0` (si el muslo fue adelante con `< 0`, el codo compensa hacia atrás con `> 0`).
    - **Rodilla trasera** (dobla hacia adelante): `knee.rotation.x < 0` apunta la tibia hacia atrás (`-Z`) o usa `solveTwoBoneIKSagittal` / `solveThreeSegmentHindIK` de `src/assets/utils/ik.ts`.

---

## 4. Tipos TypeScript Reales del Estudio (`src/assets/types.ts`)
Copia estas importaciones exactamente desde `../types` (en `models/`, `animations/`, `scenes/`):

```ts
import type * as THREE from 'three';

export type DetailLevel = 'ultra-low' | 'low' | 'medium';

export type LightingPresetId =
  | 'dark-studio'
  | 'sunset'
  | 'day'
  | 'chroma-green'
  | 'chroma-blue'
  | 'transparent';

export interface ModelBuildOptions {
  detailLevel: DetailLevel;
}

export interface AssetMetadata {
  id: string;
  name: string;
  description: string;
  author?: string;
  tags?: string[];
  recommendedDurationSec?: number;
  hasFx?: boolean;
  defaultCamera?: {
    position: [number, number, number];
    target: [number, number, number];
    fov?: number;
  };
}

export interface ModelBuildResult {
  group: THREE.Group;
  fxGroup?: THREE.Group;
  rig: Record<string, THREE.Object3D>;
  metadata: AssetMetadata;
}

export interface ModelAssetDefinition {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  defaultAnimationId?: string;
  build: (options: ModelBuildOptions) => ModelBuildResult;
}

export interface AnimationControlOption {
  key: string;
  label: string;
  type: 'boolean' | 'number';
  defaultValue: boolean | number;
  min?: number;
  max?: number;
  step?: number;
}

export interface AnimationAssetDefinition {
  id: string;
  name: string;
  description: string;
  targetModelId: string;
  defaultDurationSec: number;
  controls?: AnimationControlOption[];
  update: (
    rig: Record<string, THREE.Object3D>,
    normalizedTime: number,
    options?: Record<string, unknown>
  ) => void;
}

export interface SceneObjectEntry {
  instanceId: string;
  name: string;
  assetId?: string;
  assetType?: 'model' | 'external-glb' | 'terrain' | 'prop';
  object: THREE.Object3D;
  removable?: boolean;
  rig?: Record<string, THREE.Object3D>;
  animationId?: string;
}

export interface SceneBuildOptions {
  detailLevel: DetailLevel;
}

export interface SceneBuildResult {
  worldGroup: THREE.Group;
  fxGroup: THREE.Group;
  objects: SceneObjectEntry[];
  update: (normalizedTime: number, options?: Record<string, unknown>) => void;
  metadata: AssetMetadata;
}

export interface SceneAssetDefinition {
  id: string;
  name: string;
  description: string;
  tags?: string[];
  defaultLighting?: LightingPresetId;
  defaultDurationSec?: number;
  build: (options: SceneBuildOptions) => SceneBuildResult;
}
```

### Helpers de IK disponibles en `../utils/ik` (opcional)
```ts
solveTwoBoneIKSagittal(upperJoint, lowerJoint, pawJoint, rootSpaceTarget, upperLen, lowerLen, bendDirection /* 1 | -1 */)
solveThreeSegmentHindIK(hipJoint, kneeJoint, hockJoint, pawJoint, rootSpaceTarget, femurLen, tibiaLen, metatarsusLen, crouchFactor)
```

---

## 5. Ejemplo Completo Funcional (Cuadrúpedo Mínimo en `Y = 0` + Animación)

### Modelo: `src/assets/models/miniLobo.ts`
```ts
// Guardar en: src/assets/models/miniLobo.ts
import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

function getSegs(detailLevel: DetailLevel): number {
  return detailLevel === 'ultra-low' ? 5 : detailLevel === 'low' ? 7 : 10;
}

export function buildMiniLobo({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const segs = getSegs(detailLevel);
  const root = new THREE.Group();
  root.name = 'mini-lobo';

  const furMat = new THREE.MeshStandardMaterial({ color: 0x6c757d, roughness: 0.85, flatShading: true });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.9, flatShading: true });

  // Alturas exactas para que las patas descansen en Y = 0 en reposo
  const upperLen = 0.28;
  const lowerLen = 0.26;
  const pawH = 0.05;
  const bodyY = upperLen + lowerLen + pawH; // 0.59m

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(0, bodyY, 0);
  root.add(bodyPivot);

  const torsoGeo = new THREE.CylinderGeometry(0.18, 0.16, 0.72, segs);
  torsoGeo.rotateX(Math.PI / 2);
  const torso = new THREE.Mesh(torsoGeo, furMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // Cuello y cabeza (+Z adelante)
  const neckPivot = new THREE.Group();
  neckPivot.name = 'neckPivot';
  neckPivot.position.set(0, 0.08, 0.34);
  bodyPivot.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.22, segs), furMat);
  neck.position.set(0, 0.09, 0.04);
  neck.rotation.x = 0.4; // inclina el cuello hacia adelante (+Z)
  neck.castShadow = true;
  neckPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.19, 0.08);
  neckPivot.add(headPivot);

  const skull = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, detailLevel === 'medium' ? 1 : 0),
    furMat
  );
  skull.position.set(0, 0.02, 0.05);
  skull.castShadow = true;
  headPivot.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.16), bellyMat);
  snout.position.set(0, -0.01, 0.19);
  headPivot.add(snout);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'jawPivot';
  jawPivot.position.set(0, -0.05, 0.09);
  headPivot.add(jawPivot);

  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 0.14), bellyMat);
  jaw.position.set(0, -0.01, 0.07);
  jawPivot.add(jaw);

  // Cola de 2 segmentos hacia -Z
  const tailSeg_0 = new THREE.Group();
  tailSeg_0.name = 'tailSeg_0';
  tailSeg_0.position.set(0, 0.06, -0.36);
  const t0Mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.2, segs), furMat);
  t0Mesh.rotation.x = Math.PI / 2;
  t0Mesh.position.z = -0.1;
  tailSeg_0.add(t0Mesh);
  bodyPivot.add(tailSeg_0);

  const tailSeg_1 = new THREE.Group();
  tailSeg_1.name = 'tailSeg_1';
  tailSeg_1.position.set(0, 0, -0.2);
  const t1Mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.015, 0.18, segs), bellyMat);
  t1Mesh.rotation.x = Math.PI / 2;
  t1Mesh.position.z = -0.09;
  tailSeg_1.add(t1Mesh);
  tailSeg_0.add(tailSeg_1);

  // Constructor de pata de 2 segmentos que llega exactamente a Y = 0
  const makeLeg = (x: number, z: number, prefix: string, side: 'L' | 'R') => {
    const upper = new THREE.Group();
    upper.name = `${prefix === 'front' ? 'frontShoulder' : 'rearHip'}_${side}`;
    upper.position.set(x, 0, z);
    bodyPivot.add(upper);

    const uMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, upperLen, segs), furMat);
    uMesh.position.y = -upperLen / 2;
    uMesh.castShadow = true;
    upper.add(uMesh);

    const lower = new THREE.Group();
    lower.name = `${prefix === 'front' ? 'frontElbow' : 'rearKnee'}_${side}`;
    lower.position.set(0, -upperLen, 0);
    upper.add(lower);

    const lMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, lowerLen, segs), furMat);
    lMesh.position.y = -lowerLen / 2;
    lMesh.castShadow = true;
    lower.add(lMesh);

    const paw = new THREE.Group();
    paw.name = `${prefix}Paw_${side}`;
    paw.position.set(0, -lowerLen, 0);
    lower.add(paw);

    const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, pawH, 0.11), bellyMat);
    pMesh.position.set(0, -pawH / 2, 0.02);
    pMesh.castShadow = true;
    paw.add(pMesh);

    return { upper, lower, paw };
  };

  const fl = makeLeg(0.14, 0.24, 'front', 'L');
  const fr = makeLeg(-0.14, 0.24, 'front', 'R');
  const rl = makeLeg(0.14, -0.24, 'rear', 'L');
  const rr = makeLeg(-0.14, -0.24, 'rear', 'R');

  return {
    group: root,
    rig: {
      root,
      bodyPivot,
      neckPivot,
      headPivot,
      jawPivot,
      tailSeg_0,
      tailSeg_1,
      frontShoulder_L: fl.upper,
      frontElbow_L: fl.lower,
      frontPaw_L: fl.paw,
      frontShoulder_R: fr.upper,
      frontElbow_R: fr.lower,
      frontPaw_R: fr.paw,
      rearHip_L: rl.upper,
      rearKnee_L: rl.lower,
      rearPaw_L: rl.paw,
      rearHip_R: rr.upper,
      rearKnee_R: rr.lower,
      rearPaw_R: rr.paw,
    },
    metadata: {
      id: 'mini-lobo',
      name: 'Mini Lobo Low-Poly',
      description: 'Cuadrúpedo de ejemplo con patas de 2 segmentos apoyadas en Y = 0.',
      tags: ['animal', 'lobo', 'low-poly'],
      recommendedDurationSec: 1.6,
      defaultCamera: { position: [2.1, 1.2, 2.3], target: [0, 0.45, 0], fov: 42 },
    },
  };
}

const miniLoboAsset: ModelAssetDefinition = {
  id: 'mini-lobo',
  name: 'Mini Lobo Low-Poly',
  description: 'Cuadrúpedo de ejemplo con patas de 2 segmentos apoyadas en Y = 0.',
  defaultAnimationId: 'mini-lobo-trot',
  build: buildMiniLobo,
};

export default miniLoboAsset;
```

### Animación: `src/assets/animations/miniLoboTrot.ts`
```ts
// Guardar en: src/assets/animations/miniLoboTrot.ts
import type { AnimationAssetDefinition } from '../types';

const miniLoboTrot: AnimationAssetDefinition = {
  id: 'mini-lobo-trot',
  name: 'Trote Mini Lobo',
  description: 'Ciclo suave de trote en el lugar respetando signos Three.js.',
  targetModelId: 'mini-lobo',
  defaultDurationSec: 1.6,
  controls: [
    { key: 'stride', label: 'Amplitud de Paso', type: 'number', defaultValue: 1, min: 0.3, max: 1.6, step: 0.1 },
  ],
  update(rig, normalizedTime, options = {}) {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;
    const stride = typeof options.stride === 'number' ? options.stride : 1;

    if (rig.bodyPivot) {
      rig.bodyPivot.position.y = 0.59 + Math.abs(Math.sin(phase)) * 0.03;
    }
    if (rig.headPivot) {
      rig.headPivot.rotation.x = Math.sin(phase * 2) * 0.06; // +X baja, -X sube
    }
    if (rig.tailSeg_0 && rig.tailSeg_1) {
      rig.tailSeg_0.rotation.y = Math.sin(phase) * 0.25;
      rig.tailSeg_1.rotation.y = Math.sin(phase - 0.8) * 0.35;
    }

    // Trote diagonal: Del.Izq + Tras.Der en fase; Del.Der + Tras.Izq opuestas
    const swingA = Math.sin(phase) * 0.45 * stride;
    const swingB = -swingA;

    if (rig.frontShoulder_L && rig.frontElbow_L) {
      rig.frontShoulder_L.rotation.x = -swingA; // < 0 adelante (+Z), > 0 atrás (-Z)
      rig.frontElbow_L.rotation.x = Math.max(0, swingA) * 0.65;
    }
    if (rig.rearHip_R && rig.rearKnee_R) {
      rig.rearHip_R.rotation.x = -swingA;
      rig.rearKnee_R.rotation.x = -Math.max(0, -swingA) * 0.5;
    }
    if (rig.frontShoulder_R && rig.frontElbow_R) {
      rig.frontShoulder_R.rotation.x = -swingB;
      rig.frontElbow_R.rotation.x = Math.max(0, swingB) * 0.65;
    }
    if (rig.rearHip_L && rig.rearKnee_L) {
      rig.rearHip_L.rotation.x = -swingB;
      rig.rearKnee_L.rotation.x = -Math.max(0, -swingB) * 0.5;
    }
  },
};

export default miniLoboTrot;
```

### Escenario (`src/assets/scenes/<nombre>.ts`)
```ts
// Guardar en: src/assets/scenes/miEscena.ts
import * as THREE from 'three';
import type { SceneAssetDefinition, SceneObjectEntry } from '../types';

const miEscena: SceneAssetDefinition = {
  id: 'mi-escena',
  name: 'Mi Escena Low-Poly',
  description: 'Escenario con worldGroup y fxGroup separados.',
  defaultLighting: 'dark-studio',
  defaultDurationSec: 3.2,
  build({ detailLevel }) {
    const worldGroup = new THREE.Group(); // SOLO geometría sólida exportable a .glb
    const fxGroup = new THREE.Group();    // SOLO partículas (THREE.Points), nunca en worldGroup
    const objects: SceneObjectEntry[] = [];
    // ...
    return {
      worldGroup,
      fxGroup,
      objects,
      update(normalizedTime, options = {}) {
        // normalizedTime en [0, 1]
      },
      metadata: { id: 'mi-escena', name: 'Mi Escena Low-Poly', description: '...', hasFx: false },
    };
  },
};
export default miEscena;
```

---

## 6. Checklist Obligatoria de Entrega (Verifica antes de responder)
Antes de mostrar el código al usuario, confirma internamente cada punto:
1. [ ] **Entregables completos:** Si el usuario pidió animar un personaje nuevo y NO pegó su modelo `.ts`, entregué **AMBOS** archivos (`models/<nombre>.ts` + `animations/<anim>.ts`). Si pegó un modelo, usé **solo** sus claves reales de `rig`.
2. [ ] **IDs coincidentes:** `animation.targetModelId === model.id`, `model.defaultAnimationId === animation.id`, y `metadata.id === definition.id`.
3. [ ] **Sin nombres repetidos:** Cada `id` y cada `object.name` en el árbol es único.
4. [ ] **Estética Low-Poly:** Todos los `MeshStandardMaterial` tienen `flatShading: true`.
5. [ ] **`detailLevel` real:** `'ultra-low' | 'low' | 'medium'` cambia segmentos/geometría de forma cuantificable.
6. [ ] **Orientación y piso:** Frente hacia `+Z`, base/patas descansando en `Y = 0` en pose de reposo con rotaciones en `0`.
7. [ ] **Separación FX:** Ningún `THREE.Points` está dentro de `worldGroup` (si hay partículas, van en `fxGroup`).
8. [ ] **Export default y compilación TS:** Tipos estrictos sin `any`, con `export default` al final de cada archivo.

---

## 7. Prompt Recomendado para Pegar en Gemini Web
```text
Actúa como desarrollador Three.js + TypeScript para mi Estudio Local 3D Low-Poly.
Usa exclusivamente las reglas, tabla de huesos, signos de rotación y tipos de STUDIO_CONTEXT.md (pegado arriba).
Indica en la primera línea de cada bloque la ruta exacta del archivo (`src/assets/models/...`, `src/assets/animations/...` o `src/assets/scenes/...`).
No ejecutes comandos ni menciones Git/MCP; entrega el código `.ts` completo y validado contra la Checklist de Entrega.
```
