# AGENTS.md — Reglas del Estudio Local de Assets 3D Low-Poly

Este repositorio es un **Estudio Local de Assets y Animaciones 3D Low-Poly** diseñado para producir clips y modelos listos para **After Effects 2024+** (`.glb` animado, Secuencia PNG Alpha `.zip`, MP4/WebM) y **Blender**.

Cualquier agente de IA que trabaje en este repositorio **DEBE** cumplir estrictamente las siguientes reglas:

---

## 1. Convenciones 3D Obligatorias
- **Orientación frontal:** Todo personaje, criatura, vehículo o prop direccional mira hacia **`+Z`**.
- **Piso en `Y = 0`:** La base del objeto o las patas deben descansar sobre el plano **`Y = 0`** (sin hundirse ni flotar).
- **Unidades:** **1 unidad = 1 metro**.
- **Estética Low-Poly:** Todo material estándar debe usar **`flatShading: true`** para mantener las facetas nítidas.
- **Soporte obligatorio de `detailLevel`:** Todos los modelos y escenarios reciben `{ detailLevel: 'ultra-low' | 'low' | 'medium' }` y deben ajustar segmentos/subdivisiones/detalles de forma visible y cuantificable en conteo de triángulos.
- **Separación estricta `worldGroup` vs `fxGroup`:**
  - `worldGroup`: Únicamente geometría sólida exportable a `.glb` (terreno, árboles, rocas, personajes, props).
  - `fxGroup`: Únicamente efectos no compatibles o separados del `.glb` (partículas `THREE.Points`, polvo, nieve, chispas). **Nunca** metas partículas dentro de `worldGroup`.

---

## 2. Arquitectura Modular y Auto-Descubrimiento (`import.meta.glob`)
`src/assets/registry.ts` usa `import.meta.glob` de Vite para registrar automáticamente cualquier módulo nuevo sin modificar código del motor:

- **Modelos:** `src/assets/models/<nombre>.ts`
  - Exporta `export default <asset>: ModelAssetDefinition`.
  - Firma `build({ detailLevel }) => { group, fxGroup?, rig, metadata }`.
- **Animaciones procedurales:** `src/assets/animations/<nombre>.ts`
  - Exporta `export default <anim>: AnimationAssetDefinition`.
  - Firma `update(rig, normalizedTime, options)` donde `normalizedTime` está en `[0, 1]` y debe ciclar suavemente.
- **Escenarios:** `src/assets/scenes/<nombre>.ts`
  - Exporta `export default <scene>: SceneAssetDefinition`.
  - Firma `build({ detailLevel }) => { worldGroup, fxGroup, objects, update, metadata }`.
  - Cada elemento manipulable en `objects` debe estar dentro de `worldGroup` y tener `instanceId`, `name` y `object` único.

Consulta `STUDIO_CONTEXT.md` para los contratos TypeScript exactos.

---

## 3. Verificación Obligatoria Antes de Terminar un Asset 3D
Ningún modelo, animación o escenario nuevo se considera terminado hasta cumplir:
1. `npm run build` compila con **0 errores** de TypeScript y Vite.
2. Si tienes acceso al servidor MCP local (`mcp-server/index.mjs`):
   - Ejecuta **`validate_asset`** sobre el asset para confirmar `detailLevel`, `flatShading`, separación `worldGroup`/`fxGroup`, conteo de triángulos por nivel y compatibilidad `.glb`.
   - Ejecuta **`render_preview`** en al menos un ángulo y frame (`0..1`) para inspeccionar visualmente el resultado.

---

## 4. Regla Obligatoria de Git
- Verifica siempre con `npm run build` después de tus cambios.
- Nunca subas archivos pesados dentro de `exports/` (está ignorado en `.gitignore`).
- **Después de completar y verificar cada cambio o hito**, ejecuta:
  ```bash
  git add -A
  git commit -m "<tipo>(alcance): resumen claro"
  git push origin main
  ```
  Usa Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`). Todo trabajo validado en local debe quedar sincronizado con `origin/main`.
