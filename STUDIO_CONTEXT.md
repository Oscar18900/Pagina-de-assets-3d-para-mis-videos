# STUDIO_CONTEXT.md — Guía Completa para Chats Web (Gemini Web, ChatGPT, Claude)

> **Ámbito de este archivo:** Este documento está diseñado para **asistentes de chat web externos** (sin acceso a terminal, `npm run build`, MCP ni Git). Tu único trabajo es generar **código TypeScript limpio, completo y listo para copiar/pegar** en el proyecto.
> **Propósito del Estudio:** Este es un **Estudio 3D multipropósito** (low-poly facetado, estilizado suave o detallado; el estilo lo decide cada asset o lo pide el usuario) para **cualquier tipo de asset y temática** (personajes humanoides, vehículos, naves/sci-fi, arquitectura, props, armas, objetos cotidianos, entornos, flora o criaturas). **Nunca asumas una temática específica** (ni prehistórica ni ninguna otra) a menos que el usuario la pida explícitamente.

---

## 1. Regla de Entregables (Qué archivos debes entregar)
Antes de responder, identifica qué pidió el usuario y aplica esta regla estricta:

1. **Si pide un personaje, vehículo, edificio, prop u objeto nuevo (sin animación específica):**
   - Entrega **1 archivo completo**: `src/assets/models/<nombre>.ts`.
2. **Si pide una animación para un sujeto/objeto NUEVO y el usuario NO pegó el código `.ts` del modelo:**
   - **Obligatorio entregar 2 archivos completos juntos**:
     1. `src/assets/models/<nombre>.ts` (el modelo con su `rig`)
     2. `src/assets/animations/<nombreAnim>.ts` (la animación usando exactamente los mismos `id` y claves de `rig`)
   - *Nunca asumas que un modelo ya existe si el usuario no pegó su `.ts`.*
3. **Si pide una animación para un modelo EXISTENTE y el usuario SÍ pegó el código `.ts` del modelo:**
   - Entrega **1 archivo completo**: `src/assets/animations/<nombreAnim>.ts`.
   - Usa **únicamente** el `id` del modelo pegado como `targetModelId` y **exactamente** las claves de `rig` declaradas en ese archivo. No inventes huesos que no existan en su `rig`.
4. **Si pide un escenario nuevo:**
   - Entrega `src/assets/scenes/<nombreEscena>.ts` (y, si usa modelos nuevos que no fueron pegados, entrega también sus archivos `src/assets/models/<nombre>.ts`).

Al inicio de cada bloque de código indica siempre la ruta exacta donde el usuario debe guardarlo (ej. `// Guardar en: src/assets/models/dronCarga.ts`). Vite usa `import.meta.glob` y auto-descubre los archivos sin tocar el motor.

---

## 2. Estándar de Calidad Visual y Esculpido (MUY IMPORTANTE)
**Evita el "programmer art" cuadrado o simplista.** No entregues bloques rectangulares (`BoxGeometry` sin esculpir) ni cilindros rectos unidos con 2 colores planos. Cada modelo debe lucir como un **asset profesional de estudio** (facetado o suave, según el estilo pedido) siguiendo estas técnicas:

1. **Paleta rica y materiales diferenciados (5 a 10 materiales):**
   - Usa tono principal, variantes más oscuras/claras para profundidad, detalles de acento y contraste.
   - Varía `roughness` y `metalness` según la superficie (mate `0.80–0.92` para tela/piel/piedra/madera; semibrillante o metálico `0.15–0.40` / `metalness: 0.2–0.85` para metal, vidrio, visores, dientes, faros o pantallas).
   - Usa `emissive` + `emissiveIntensity` sutil en ojos, luces, faros, reactores o pantallas cuando aplique.
   - **`flatShading` es una decisión de estilo, no una regla:** `true` para el look low-poly facetado; `false` (con más segmentos) para un look suave, orgánico o realista. Si el usuario no dice nada, pregunta o usa el estilo de los assets que pegó.
2. **Volúmenes esculpidos y ahusados (no cajas crudas):**
   - Esculpe siluetas usando `DodecahedronGeometry` / `OctahedronGeometry` con escalado no uniforme (`.scale(x, y, z)`), `CylinderGeometry(rTop, rBot, len, segs)` ahusado (con extremos de distinto radio), `ConeGeometry`, `TubeGeometry` o deformación directa de vértices (`pos.setXYZ(...)` + `geo.computeVertexNormals()`).
   - Para vehículos, arquitectura o props mecánicos: agrega biseles, guardafangos, marcos, molduras, antenas, remaches, alerones o paneles en capas (evita un solo cubo liso).
3. **Uniones limpias en articulaciones (Joint Caps / Bisagras):**
   - Coloca piezas de unión (cápsulas, dodecaedros o cilindros/ejes) en hombros, codos, rodillas, tobillos, ejes de ruedas o bisagras mecánicas para que al animar las extremidades **nunca queden huecos ni parezcan palos desconectados**.
4. **Detalles secundarios de silueta:**
   - Añade al menos 4–6 detalles de segundo nivel que rompan la silueta básica (ej. en personajes: cejas/visor, hombreras/omóplatos, dedos/garras, cinturón/mochila; en vehículos/sci-fi: faros, escapes, cristales, alerón, suspensión; en entornos/arquitectura: marcos, tejas/vigas, grietas, musgo/nieve).
5. **Sin límite de triángulos; `detailLevel` es opcional:**
   - Usa la cantidad de geometría que el asset necesite. No hay presupuesto mínimo ni máximo.
   - `detailLevel` (`'ultra-low' | 'low' | 'medium'`) es una opción para previsualizar rápido: si el modelo es pesado, haz que los niveles bajos reduzcan segmentos o quiten detalles pequeños. `'medium'` debe ser siempre la versión completa. Si no aplica al asset, puedes ignorarlo.

---

## 3. Tabla Fija de Nombres de Huesos (`rig`)
Usa estos nombres estándar en `rig: Record<string, THREE.Object3D>` para que el **Dope Sheet (Keyframes)** del estudio muestre etiquetas claras y las animaciones sean reutilizables:

### Humanoides / Bípedos
- `root`, `pelvisPivot`, `bodyPivot`, `neckPivot`, `headPivot`, `jawPivot`, `armShoulder_L/R`, `armElbow_L/R`, `hand_L/R`, `hip_L/R`, `knee_L/R`, `foot_L/R`

### Vehículos / Mechs / Naves
- `root`, `chassisPivot` (o `bodyPivot`), `turretPivot`, `barrelPivot`, `cabinPivot`, `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`, `wing_L/R`, `thruster_L/R`

### Props / Arquitectura / Naturaleza
- `root`, `bodyPivot` (o pivote descriptivo como `doorPivot`, `lidPivot`, `canopyPivot`, `rotorPivot`, `trunk`). Devuelve solo los pivotes reales animables.

### Cuadrúpedos / Criaturas
- `root`, `bodyPivot`, `pelvisPivot`, `neckPivot`, `headPivot`, `jawPivot`, `ear_L`, `ear_R`, `tailSeg_0..N`, `frontShoulder_L/R`, `frontElbow_L/R`, `frontPaw_L/R`, `rearHip_L/R`, `rearKnee_L/R`, `rearHock_L/R`, `rearPaw_L/R`

---

## 4. Convención de Pose de Reposo, Ejes y Signos (Three.js Mano Derecha)
- **Orientación frontal:** Todo personaje, vehículo o prop direccional mira hacia **`+Z`**.
- **Lados del modelo:** **`+X`** es la **izquierda (`_L`)** del modelo; **`-X`** es su **derecha (`_R`)**.
- **Piso y unidades:** **`1 unidad = 1 metro`**. La base, ruedas o patas deben descansar exactamente sobre **`Y = 0`** (sin hundirse ni flotar).
- **Pose de reposo en `0`:** Construye todos los pivotes del `rig` con `rotation.set(0, 0, 0)` en reposo. Las extremidades cuelgan verticalmente hacia **`-Y`** desde su pivote superior, de modo que:
  `alturaPivoteSuperiorY = upperLen + lowerLen + footHeight` garantice contacto exacto en `Y = 0`.
- **Regla de signos de rotación (Three.js mano derecha, verificado):**
  - **Para partes orientadas hacia `+Z` (cabeza, hocico, mandíbula, cañón, cola horizontal):**
    - `rotation.x > 0` → inclina hacia **ABAJO (`-Y`)** (baja la cabeza / abre la mandíbula).
    - `rotation.x < 0` → inclina hacia **ARRIBA (`+Y`)** (levanta la cabeza).
    - `rotation.y > 0` → gira hacia la **IZQUIERDA (`+X`)**.
    - `rotation.z > 0` → ladea hacia la **DERECHA (`-X`)**.
  - **Para extremidades que cuelgan hacia `-Y` (patas, piernas, brazos):**
    - `rotation.x < 0` → balancea hacia **ADELANTE (`+Z`)**.
    - `rotation.x > 0` → balancea hacia **ATRÁS (`-Z`)**.
  - **Para ruedas alineadas al eje X (eje lateral):**
    - `rotation.x > 0` → rueda girando hacia **ADELANTE (`+Z`)** (la parte superior avanza hacia `+Z`).

---

## 5. Tipos TypeScript Reales del Estudio (`src/assets/types.ts`)
Copia estas importaciones desde `../types` (en `models/`, `animations/`, `scenes/`):

```ts
import type * as THREE from 'three';

export type DetailLevel = 'ultra-low' | 'low' | 'medium';

export type LightingPresetId =
  | 'dark-studio'
  | 'sunset'
  | 'interior' // casi sin luz ambiente: cuevas o interiores de noche; la escena pone sus luces (fuego, ventanas)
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
  controls?: AnimationControlOption[]; // controles de la escena en el panel Animación (llegan a update como options)
  build: (options: SceneBuildOptions) => SceneBuildResult;
}
```

### Helpers de IK opcionales en `../utils/ik`
```ts
solveTwoBoneIKSagittal(upperJoint, lowerJoint, pawJoint, rootSpaceTarget, upperLen, lowerLen, bendDirection /* 1 | -1 */)
solveThreeSegmentHindIK(hipJoint, kneeJoint, hockJoint, pawJoint, rootSpaceTarget, femurLen, tibiaLen, metatarsusLen, crouchFactor)
```

---

## 6. Referencia Técnica Mínima de Estructura (Rig, `Y = 0`, `+Z` y Contratos)
> **Nota importante:** El siguiente código es únicamente un **esqueleto técnico mínimo** para ilustrar cómo conectar pivotes, alturas exactas en `Y = 0`, signos de rotación y `export default`. **NO es el techo de calidad visual**: en tus entregas reales aplica siempre el **Estándar de Calidad Visual y Esculpido (Sección 2)** con 5–10 materiales, geometrías ahusadas/esculpidas, tapas de articulación y detalles secundarios acordes a la temática pedida.

### Modelo mínimo de referencia (`src/assets/models/botExplorador.ts`)
```ts
// Guardar en: src/assets/models/botExplorador.ts
import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

function getSegs(detailLevel: DetailLevel): number {
  return detailLevel === 'ultra-low' ? 5 : detailLevel === 'low' ? 8 : 12;
}

export function buildBotExplorador({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const segs = getSegs(detailLevel);
  const root = new THREE.Group();
  root.name = 'bot-explorador';

  const armorMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.45, metalness: 0.35, flatShading: true });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.65, flatShading: true });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, roughness: 0.15, emissive: 0x06b6d4, emissiveIntensity: 0.7, flatShading: true });

  // Altura exacta para que los pies descansen sobre Y = 0
  const upperLen = 0.36;
  const lowerLen = 0.34;
  const footH = 0.08;
  const pelvisY = upperLen + lowerLen + footH; // 0.78m

  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'pelvisPivot';
  pelvisPivot.position.set(0, pelvisY, 0);
  root.add(pelvisPivot);

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(0, 0.12, 0);
  pelvisPivot.add(bodyPivot);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.46, segs), armorMat);
  torso.position.y = 0.22;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.52, 0);
  bodyPivot.add(headPivot);

  const helmet = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, detailLevel === 'medium' ? 1 : 0), armorMat);
  helmet.position.y = 0.12;
  helmet.castShadow = true;
  headPivot.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.08), visorMat);
  visor.position.set(0, 0.13, 0.14); // +Z = frente
  headPivot.add(visor);

  const makeLeg = (x: number, side: 'L' | 'R') => {
    const hip = new THREE.Group();
    hip.name = `hip_${side}`;
    hip.position.set(x, 0, 0);
    pelvisPivot.add(hip);

    const jointCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08, 0), darkMetalMat);
    hip.add(jointCap);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.058, upperLen, segs), armorMat);
    thigh.position.y = -upperLen / 2;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = `knee_${side}`;
    knee.position.set(0, -upperLen, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.06, 0), darkMetalMat);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, lowerLen, segs), darkMetalMat);
    shin.position.y = -lowerLen / 2;
    shin.castShadow = true;
    knee.add(shin);

    const foot = new THREE.Group();
    foot.name = `foot_${side}`;
    foot.position.set(0, -lowerLen, 0);
    knee.add(foot);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, footH, 0.2), armorMat);
    boot.position.set(0, -footH / 2, 0.04);
    boot.castShadow = true;
    foot.add(boot);

    return { hip, knee, foot };
  };

  const legL = makeLeg(0.14, 'L');
  const legR = makeLeg(-0.14, 'R');

  return {
    group: root,
    rig: {
      root,
      pelvisPivot,
      bodyPivot,
      headPivot,
      hip_L: legL.hip,
      knee_L: legL.knee,
      foot_L: legL.foot,
      hip_R: legR.hip,
      knee_R: legR.knee,
      foot_R: legR.foot,
    },
    metadata: {
      id: 'bot-explorador',
      name: 'Bot Explorador Low-Poly',
      description: 'Referencia técnica bípeda con uniones en Y = 0.',
      recommendedDurationSec: 2.0,
      defaultCamera: { position: [2.2, 1.4, 2.6], target: [0, 0.85, 0], fov: 42 },
    },
  };
}

const botExploradorAsset: ModelAssetDefinition = {
  id: 'bot-explorador',
  name: 'Bot Explorador Low-Poly',
  description: 'Referencia técnica bípeda con uniones en Y = 0.',
  defaultAnimationId: 'bot-explorador-walk',
  build: buildBotExplorador,
};
export default botExploradorAsset;
```

### Animación mínima de referencia (`src/assets/animations/botExploradorWalk.ts`)
```ts
// Guardar en: src/assets/animations/botExploradorWalk.ts
import type { AnimationAssetDefinition } from '../types';

const botExploradorWalk: AnimationAssetDefinition = {
  id: 'bot-explorador-walk',
  name: 'Caminata Bot Explorador',
  description: 'Ciclo de marcha respetando signos de rotación Three.js.',
  targetModelId: 'bot-explorador',
  defaultDurationSec: 2.0,
  controls: [
    { key: 'stride', label: 'Amplitud de Paso', type: 'number', defaultValue: 1, min: 0.2, max: 1.5, step: 0.1 },
  ],
  update(rig, normalizedTime, options = {}) {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;
    const stride = typeof options.stride === 'number' ? options.stride : 1;

    if (rig.pelvisPivot) {
      rig.pelvisPivot.position.y = 0.78 + Math.abs(Math.sin(phase)) * 0.035;
    }
    if (rig.headPivot) {
      rig.headPivot.rotation.x = Math.sin(phase * 2) * 0.05; // >0 mira abajo, <0 mira arriba
    }
    const swing = Math.sin(phase) * 0.45 * stride;
    if (rig.hip_L && rig.knee_L) {
      rig.hip_L.rotation.x = -swing; // <0 balancea adelante (+Z)
      rig.knee_L.rotation.x = Math.max(0, -swing) * 0.6;
    }
    if (rig.hip_R && rig.knee_R) {
      rig.hip_R.rotation.x = swing;
      rig.knee_R.rotation.x = Math.max(0, swing) * 0.6;
    }
  },
};
export default botExploradorWalk;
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
      update(normalizedTime, options = {}) {},
      metadata: { id: 'mi-escena', name: 'Mi Escena Low-Poly', description: '...', hasFx: false },
    };
  },
};
export default miEscena;
```

---

## 7. Checklist Obligatoria de Entrega (Verifica antes de responder)
Antes de mostrar el código al usuario, confirma internamente cada punto:
1. [ ] **Entregables completos:** Si el usuario pidió animar un sujeto nuevo y NO pegó su modelo `.ts`, entregué **AMBOS** archivos (`models/<nombre>.ts` + `animations/<anim>.ts`). Si pegó un modelo, usé **solo** sus claves reales de `rig`.
2. [ ] **Calidad visual esculpida (Sección 2):** Paleta rica (5–10 materiales con `roughness`/`metalness` variados), volúmenes ahusados o esculpidos (sin cajas crudas), tapas/bisagras en articulaciones y detalles secundarios en silueta.
3. [ ] **IDs coincidentes:** `animation.targetModelId === model.id`, `model.defaultAnimationId === animation.id`, y `metadata.id === definition.id`.
4. [ ] **Sin nombres repetidos:** Cada `id` y cada `object.name` en el árbol es único.
5. [ ] **Estilo coherente:** `flatShading` es `true` en todo el modelo si se pidió low-poly facetado, o `false` (con segmentos suficientes) si se pidió un look suave/realista. No mezcles estilos sin motivo.
6. [ ] **`detailLevel` (opcional):** `'medium'` es la versión completa; si el modelo es pesado, los niveles bajos reducen segmentos o detalles.
7. [ ] **Orientación y piso:** Frente hacia `+Z`, base/ruedas/patas descansando en `Y = 0` en pose de reposo con rotaciones en `0`.
8. [ ] **Separación FX y compilación TS:** Ningún `THREE.Points` está dentro de `worldGroup`; tipos estrictos sin `any` y `export default`.

---

## 8. Prompt Recomendado para Pegar en Gemini Web
```text
Actúa como artista técnico y desarrollador Three.js + TypeScript para mi Estudio 3D multipropósito (el estilo, low-poly facetado o suave/detallado, te lo indico en cada pedido).
Usa exclusivamente las reglas, estándar de esculpido (Sección 2), tabla de huesos, signos de rotación y tipos de STUDIO_CONTEXT.md (pegado arriba).
Prioriza acabados esculpidos con múltiples materiales, biseles/ahusados, tapas en articulaciones y detalles secundarios de silueta (nada de bloques simples).
Indica en la primera línea de cada bloque la ruta exacta del archivo (`src/assets/models/...`, `src/assets/animations/...` o `src/assets/scenes/...`).
No ejecutes comandos ni menciones Git/MCP; entrega el código `.ts` completo y validado contra la Checklist de Entrega.
```
