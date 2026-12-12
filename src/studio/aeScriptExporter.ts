import * as THREE from 'three';
import type { StudioEngine } from './StudioEngine';

export interface AeScriptOptions {
  assetName: string;
  scalePxPerMeter?: number;
  includeCamera?: boolean;
}

function colorToAeRgb(color: THREE.Color): [number, number, number] {
  return [
    Number(color.r.toFixed(4)),
    Number(color.g.toFixed(4)),
    Number(color.b.toFixed(4)),
  ];
}

function roundVec3(v: THREE.Vector3): [number, number, number] {
  return [
    Number(v.x.toFixed(3)),
    Number(v.y.toFixed(3)),
    Number(v.z.toFixed(3)),
  ];
}

function escapeEs3String(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

/**
 * Generates an ES3-compliant After Effects 2024+ ExtendScript (.jsx) that recreates
 * the Studio's 3-point lighting rig (Ambient/Hemi + Parallel Key + Parallel Rim),
 * active 3D Camera, and Sky/Background solid calibrated for Advanced 3D.
 */
export function generateAfterEffectsSetupScript(
  engine: StudioEngine,
  options: AeScriptOptions
): string {
  const { assetName, scalePxPerMeter = 100, includeCamera = true } = options;

  const { hemiLight, keyLight, rimLight } = engine.lightsRig;
  const preset = engine.getLightingPreset();

  const hemiColor = colorToAeRgb(hemiLight.color);
  const keyColor = colorToAeRgb(keyLight.color);
  const rimColor = colorToAeRgb(rimLight.color);

  const keyPos = roundVec3(keyLight.position);
  const rimPos = roundVec3(rimLight.position);
  const camPos = roundVec3(engine.camera.position);
  const camTarget = roundVec3(engine.controls.target);
  const camFov = Number(engine.camera.fov.toFixed(2));

  // Calibrated for AE 2024+ Advanced 3D (avoid overexposure / blown highlights)
  const hemiIntensity = Math.round(hemiLight.intensity * 18);
  const keyIntensity = Math.round(keyLight.intensity * 38);
  const rimIntensity = Math.round(rimLight.intensity * 25);

  const bgColor =
    engine.scene.background instanceof THREE.Color
      ? colorToAeRgb(engine.scene.background)
      : null;

  const safeAssetName = escapeEs3String(assetName);
  const safePreset = escapeEs3String(preset);

  const bgLines = bgColor
    ? [
        '    // 0. Fondo / Cielo del Estudio',
        '    var bgSolid = comp.layers.addSolid([' + bgColor.join(', ') + '], "Estudio3D_Fondo_' + safePreset + '", comp.width, comp.height, comp.pixelAspect);',
        '    bgSolid.moveToEnd();',
        '',
      ]
    : [];

  return [
    '// ============================================================================',
    '// Estudio 3D Low-Poly -> Script de Luces y Camara para After Effects 2024+',
    '// Asset: ' + safeAssetName + ' | Iluminacion: ' + safePreset,
    '// Como usar: En After Effects ve a Archivo > Scripts > Ejecutar archivo de script...',
    '// ============================================================================',
    '(function () {',
    '  var ASSET_NAME = "' + safeAssetName + '";',
    '  var SCALE = ' + scalePxPerMeter + '; // 100 = escala nativa al importar .glb en AE 2024+',
    '  var INTENSITY_MULT = 1.0; // Sube o baja este factor si quieres mas o menos luz global',
    '  var INCLUDE_CAMERA = ' + (includeCamera ? 'true' : 'false') + ';',
    '',
    '  if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {',
    '    alert("Abre o selecciona una composicion activa en After Effects antes de ejecutar este script.");',
    '    return;',
    '  }',
    '',
    '  var comp = app.project.activeItem;',
    '  var cx = comp.width * 0.5;',
    '  var cy = comp.height * 0.5;',
    '',
    '  // Convierte coordenadas Three.js (Y arriba, +Z hacia camara) a AE 3D (Y abajo, +Z fondo)',
    '  function toAE(x, y, z) {',
    '    return [cx + x * SCALE, cy - y * SCALE, -z * SCALE];',
    '  }',
    '',
    '  function setProp(group, matchName, val) {',
    '    if (!group) return;',
    '    var prop = group.property(matchName);',
    '    if (prop && prop.canSetExpression !== undefined) {',
    '      try { prop.setValue(val); } catch (e) {}',
    '    }',
    '  }',
    '',
    '  app.beginUndoGroup("Estudio 3D - Luces y Camara (" + ASSET_NAME + ")");',
    '  try {',
    ...bgLines,
    '    // 1. Nulo de referencia en el piso del modelo (Y = 0)',
    '    var originNull = comp.layers.addNull();',
    '    originNull.name = "Estudio3D_Origen_" + ASSET_NAME;',
    '    originNull.threeDLayer = true;',
    '    originNull.property("ADBE Transform Group").property("ADBE Position").setValue([cx, cy, 0]);',
    '',
    '    // 2. Luz Ambiente / Hemisferica (suave para no lavar sombras ni rocas)',
    '    var ambientLight = comp.layers.addLight("Estudio3D_Luz_Ambiente", [cx, cy]);',
    '    ambientLight.lightType = LightType.AMBIENT;',
    '    var ambOpts = ambientLight.property("ADBE Light Options Group");',
    '    setProp(ambOpts, "ADBE Light Color", [' + hemiColor.join(', ') + ']);',
    '    setProp(ambOpts, "ADBE Light Intensity", Math.round(' + hemiIntensity + ' * INTENSITY_MULT));',
    '',
    '    // 3. Luz Principal Direccional (Key Light + Sombras)',
    '    var keyLight = comp.layers.addLight("Estudio3D_Luz_Principal", [cx, cy]);',
    '    keyLight.lightType = LightType.PARALLEL;',
    '    var keyTf = keyLight.property("ADBE Transform Group");',
    '    setProp(keyTf, "ADBE Anchor Point", [cx, cy, 0]);',
    '    setProp(keyTf, "ADBE Position", toAE(' + keyPos.join(', ') + '));',
    '    var keyOpts = keyLight.property("ADBE Light Options Group");',
    '    setProp(keyOpts, "ADBE Light Color", [' + keyColor.join(', ') + ']);',
    '    setProp(keyOpts, "ADBE Light Intensity", Math.round(' + keyIntensity + ' * INTENSITY_MULT));',
    '    setProp(keyOpts, "ADBE Casts Shadows", 1);',
    '    setProp(keyOpts, "ADBE Light Shadow Darkness", 85);',
    '    setProp(keyOpts, "ADBE Light Shadow Diffusion", 8);',
    '',
    '    // 4. Luz de Contraluz / Recorte (Rim Light)',
    '    var rimLight = comp.layers.addLight("Estudio3D_Luz_Contraluz", [cx, cy]);',
    '    rimLight.lightType = LightType.PARALLEL;',
    '    var rimTf = rimLight.property("ADBE Transform Group");',
    '    setProp(rimTf, "ADBE Anchor Point", [cx, cy, 0]);',
    '    setProp(rimTf, "ADBE Position", toAE(' + rimPos.join(', ') + '));',
    '    var rimOpts = rimLight.property("ADBE Light Options Group");',
    '    setProp(rimOpts, "ADBE Light Color", [' + rimColor.join(', ') + ']);',
    '    setProp(rimOpts, "ADBE Light Intensity", Math.round(' + rimIntensity + ' * INTENSITY_MULT));',
    '',
    '    // 5. Camara 3D del Estudio (con Zoom exacto al FOV)',
    '    if (INCLUDE_CAMERA) {',
    '      var cam = comp.layers.addCamera("Estudio3D_Camara", [cx, cy]);',
    '      var camTf = cam.property("ADBE Transform Group");',
    '      setProp(camTf, "ADBE Anchor Point", toAE(' + camTarget.join(', ') + '));',
    '      setProp(camTf, "ADBE Position", toAE(' + camPos.join(', ') + '));',
    '      var fovRad = (' + camFov + ' * Math.PI) / 180;',
    '      var zoomPx = (comp.height * 0.5) / Math.tan(fovRad * 0.5);',
    '      var camOpts = cam.property("ADBE Camera Options Group");',
    '      setProp(camOpts, "ADBE Camera Zoom", zoomPx);',
    '    }',
    '',
    '    alert(',
    '      "Listo! Se crearon fondo, 3 luces calibradas" + (INCLUDE_CAMERA ? " y camara" : "") + " del Estudio 3D.\\n\\n" +',
    '      "Pasos clave en After Effects 2024+:\\n" +',
    '      "1. Coloca tu .glb en [" + cx + ", " + cy + ", 0] con Escala " + SCALE + "% (nativa).\\n" +',
    '      "2. Usa Procesador \\"3D Avanzado\\" y DESACTIVA \\"Borrador 3D\\" para ver las sombras y el sombreado real."',
    '    );',
    '  } finally {',
    '    app.endUndoGroup();',
    '  }',
    '})();',
    '',
  ].join('\n');
}
