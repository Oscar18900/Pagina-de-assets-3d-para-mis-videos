# AGENTS.md — Reglas para Agentes Locales (Terminal, MCP y Git)

> **Ámbito de este archivo:** Estas reglas aplican a **agentes de programación locales** con acceso al repositorio, terminal, servidor MCP y Git (Antigravity, Cursor, Claude Code).
> Para asistentes de **chat web externos** (Gemini Web, ChatGPT web, etc., sin acceso local), usa [`STUDIO_CONTEXT.md`](STUDIO_CONTEXT.md).

Este repositorio es un **Estudio Local de Assets y Animaciones 3D multipropósito** (low-poly facetado, estilizado suave o detallado: el estilo lo decide cada asset) para producir todo tipo de clips y modelos (personajes, vehículos, arquitectura, sci-fi, props, escenarios, criaturas) listos para **After Effects 2024+** (`.glb` animado, Secuencia PNG Alpha `.zip`, MP4/WebM) y **Blender**.

---

## 1. Convenciones 3D Obligatorias
- **Orientación frontal:** Todo personaje, criatura, vehículo o prop direccional mira hacia **`+Z`**. **`+X`** es la izquierda (`_L`) del personaje y **`-X`** su derecha (`_R`).
- **Piso en `Y = 0`:** La base del objeto o las patas deben descansar sobre el plano **`Y = 0`** en pose de reposo (sin hundirse ni flotar).
- **Unidades:** **1 unidad = 1 metro**.
- **Pose de reposo y signos de rotación (Three.js mano derecha):**
  - Construye los pivotes del `rig` con `rotation = (0, 0, 0)` y extremidades colgando hacia `-Y`.
  - Partes orientadas a `+Z` (cabeza, mandíbula): `rotation.x > 0` baja hacia `-Y`, `rotation.x < 0` sube hacia `+Y`.
  - Extremidades colgando hacia `-Y` (patas, brazos): `rotation.x < 0` balancea adelante (`+Z`), `rotation.x > 0` balancea atrás (`-Z`).
- **Estilo libre, sin límite de triángulos:** Low-poly ya **no es obligatorio**. Usa `flatShading: true` solo si el asset busca el look facetado; para un look suave o realista déjalo en `false` y usa más segmentos. No hay presupuesto de triángulos: usa el detalle que el asset necesite. El viewport tiene un control **Sombreado (Original / Facetado / Suave)** para previsualizar cualquier asset en ambos estilos. Sigue aplicando el **Estándar de Calidad Visual** de [`STUDIO_CONTEXT.md`](STUDIO_CONTEXT.md): paleta rica (5–10 materiales con `roughness`/`metalness` variados), volúmenes esculpidos/ahusados (no cajas crudas), tapas de unión en articulaciones y detalles secundarios en silueta.
- **`detailLevel` es opcional:** Los modelos y escenarios reciben `{ detailLevel: 'ultra-low' | 'low' | 'medium' }` (en la UI: Bajo / Medio / Alto; el estudio abre en `'medium'`). Si el asset es pesado, conviene que `'ultra-low'`/`'low'` reduzcan segmentos para previsualizar rápido; si no tiene sentido para el asset, puede ignorarlo.
- **Separación estricta `worldGroup` vs `fxGroup`:**
  - `worldGroup`: Únicamente geometría sólida exportable a `.glb` (terreno, árboles, rocas, personajes, props).
  - `fxGroup`: Únicamente efectos no compatibles o separados del `.glb` (partículas `THREE.Points`, polvo, nieve, chispas). **Nunca** metas partículas dentro de `worldGroup`.

---

## 2. Convención de `rig` y Dope Sheet (Keyframes del Esqueleto)
- Usa la **tabla estándar de huesos** documentada en [`STUDIO_CONTEXT.md`](STUDIO_CONTEXT.md) (`root`, `bodyPivot`, `pelvisPivot`, `neckPivot`, `headPivot`, `jawPivot`, `ear_L/R`, `tailSeg_0..N`, `frontShoulder_L/R`, `frontElbow_L/R`, `frontPaw_L/R`, `rearHip_L/R`, `rearKnee_L/R`, `rearHock_L/R`, `rearPaw_L/R`).
- El editor **Dope Sheet** ([`KeyframeTimeline.tsx`](src/ui/KeyframeTimeline.tsx) + [`keyframeTrackSystem.ts`](src/studio/keyframeTrackSystem.ts)) lee automáticamente todas las claves de `rig` (excepto `root`) para:
  - Mostrar los nodos y líneas del esqueleto en 3D (`skeletonHelperGroup` en `scene`, fuera de `worldGroup`).
  - Permitir **Hornear poses** desde cualquier animación procedural hacia keyframes editables (`linear`, `ease-in-out`, `hold`) con interpolación por cuaterniones (`slerp`).
  - Grabar poses en vivo con **Auto-Key** al mover/rotar huesos con `TransformControls`.
- Para ocultar huesos estáticos en modelos simples, devuelve solo los pivotes reales animables. Si agregas huesos estándar nuevos, añade sus etiquetas en español en `BONE_LABELS` dentro de `src/studio/keyframeTrackSystem.ts`.

---

## 3. Arquitectura Modular y Auto-Descubrimiento (`import.meta.glob`)
`src/assets/registry.ts` usa `import.meta.glob` de Vite para registrar automáticamente cualquier módulo nuevo sin modificar código del motor:

- **Modelos:** `src/assets/models/<nombre>.ts` → `export default <asset>: ModelAssetDefinition`.
- **Animaciones procedurales:** `src/assets/animations/<nombre>.ts` → `export default <anim>: AnimationAssetDefinition`.
- **Escenarios:** `src/assets/scenes/<nombre>.ts` → `export default <scene>: SceneAssetDefinition`.
- Si creas un modelo/animación/escenario para un proyecto existente, recuerda vincularlo también en `data/projects.json` si quieres que aparezca de inmediato en la vista del proyecto (o aparecerá en el contador de `Vincular existente`).

Consulta [`STUDIO_CONTEXT.md`](STUDIO_CONTEXT.md) para los contratos TypeScript completos y ejemplo cuadrúpedo de referencia.

---

## 4. Persistencia en Disco y Endpoints Locales (`vite/diskApiPlugin.ts`)
- `GET/POST /api/projects` → `data/projects.json`
- `GET /api/scenes` y `GET/POST /api/scenes/:id` → `data/scenes/<id>.json`
- `GET/POST /api/animations/:id` → `data/animations/<id>.json`
- `GET/POST /api/theatre-state/:id` → `data/theatre/<id>.json`
- `GET/POST /api/exports` → `exports/<filename>` (ignorado en Git)

---

## 5. Verificación Obligatoria Antes de Terminar (Solo Agentes Locales)
1. `npm run build` compila con **0 errores** de TypeScript y Vite.
2. Si tienes acceso al servidor MCP local (`mcp-server/index.mjs`, configurado vía `mcp-server/mcp-config.example.json`):
   - Ejecuta **`validate_asset`** sobre el asset para confirmar la separación `worldGroup`/`fxGroup` y la compatibilidad `.glb`. El conteo de triángulos por nivel, `detailChangesGeometry` y `flatShadingOk` son solo informativos (no bloquean).
   - Ejecuta **`render_preview`** en al menos un ángulo y frame (`0..1`) para inspeccionar visualmente el resultado.

---

## 6. Regla Obligatoria de Git (Solo Agentes Locales)
- Verifica siempre con `npm run build` después de tus cambios.
- Nunca subas archivos pesados dentro de `exports/` (está ignorado en `.gitignore`).
- **Después de completar y verificar cada cambio o hito**, ejecuta:
  ```bash
  git add -A
  git commit -m "<tipo>(alcance): resumen claro"
  git push origin main
  ```
  Usa Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`). Todo trabajo validado en local debe quedar sincronizado con `origin/main`.
