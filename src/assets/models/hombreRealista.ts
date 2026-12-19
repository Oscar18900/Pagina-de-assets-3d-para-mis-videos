import * as THREE from 'three';
import type { DetailLevel, ModelAssetDefinition, ModelBuildOptions, ModelBuildResult } from '../types';

/**
 * Hombre base con proporciones anatómicas reales (1.80 m, canon de ~7.6 cabezas).
 * Pensado como maniquí para posar/animar con keyframes: sin animación propia.
 *
 * Alturas de referencia (m, desde el piso):
 *   cabeza 1.80 · barbilla 1.565 · hombro (acromion) 1.465 · pecho 1.30 · codo 1.135
 *   ombligo 1.08 · cadera (trocánter) 0.93 · muñeca 0.875 · entrepierna 0.83
 *   punta de dedos 0.685 · rodilla 0.50 · tobillo 0.085
 * Frente hacia +Z, +X es su izquierda (_L). Pose de reposo: brazos y piernas colgando a -Y.
 */
export const HOMBRE_REALISTA_METRICS = {
  height: 1.8,
  hipY: 0.93,
  hipX: 0.092,
  kneeY: 0.5,
  ankleY: 0.085,
  waistY: 1.03,
  neckBaseY: 1.495,
  headBaseY: 1.6,
  shoulderY: 1.445,
  shoulderX: 0.17,
  upperArm: 0.31,
  forearm: 0.26,
  hand: 0.19,
} as const;

interface Section {
  /** Posición a lo largo del eje (Y local). */
  y: number;
  /** Semiancho en X y semiprofundidad en Z. */
  rx: number;
  rz: number;
  /** Desplazamiento del centro de la sección. */
  cx?: number;
  cz?: number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Interpola las secciones con Catmull-Rom para que el contorno sea orgánico (sin quiebres). */
function refineSections(sections: Section[], substeps: number): Section[] {
  if (substeps <= 1 || sections.length < 3) return sections;
  const out: Section[] = [];
  const get = (i: number) => sections[Math.min(sections.length - 1, Math.max(0, i))];
  for (let i = 0; i < sections.length - 1; i++) {
    const a = get(i - 1);
    const b = get(i);
    const c = get(i + 1);
    const d = get(i + 2);
    for (let s = 0; s < substeps; s++) {
      const t = s / substeps;
      out.push({
        y: catmull(a.y, b.y, c.y, d.y, t),
        rx: Math.max(0.001, catmull(a.rx, b.rx, c.rx, d.rx, t)),
        rz: Math.max(0.001, catmull(a.rz, b.rz, c.rz, d.rz, t)),
        cx: catmull(a.cx ?? 0, b.cx ?? 0, c.cx ?? 0, d.cx ?? 0, t),
        cz: catmull(a.cz ?? 0, b.cz ?? 0, c.cz ?? 0, d.cz ?? 0, t),
      });
    }
  }
  out.push(sections[sections.length - 1]);
  return out;
}

/**
 * Tubo de secciones elípticas a lo largo de Y, con tapas. Normales suaves (malla indexada).
 * Así se modelan torso, extremidades y zapatos con siluetas reales en vez de cajas.
 */
function loft(rawSections: Section[], radial: number, substeps: number): THREE.BufferGeometry {
  const sections = refineSections(rawSections, substeps);
  const positions: number[] = [];
  const index: number[] = [];

  sections.forEach((s) => {
    for (let r = 0; r < radial; r++) {
      const a = (r / radial) * Math.PI * 2;
      positions.push((s.cx ?? 0) + Math.sin(a) * s.rx, s.y, (s.cz ?? 0) + Math.cos(a) * s.rz);
    }
  });

  for (let i = 0; i < sections.length - 1; i++) {
    const ascending = sections[i + 1].y > sections[i].y;
    for (let r = 0; r < radial; r++) {
      const a = i * radial + r;
      const b = i * radial + ((r + 1) % radial);
      const c = (i + 1) * radial + r;
      const d = (i + 1) * radial + ((r + 1) % radial);
      if (ascending) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
  }

  // Tapas
  const addCap = (sectionIndex: number, flip: boolean) => {
    const s = sections[sectionIndex];
    const center = positions.length / 3;
    positions.push(s.cx ?? 0, s.y, s.cz ?? 0);
    for (let r = 0; r < radial; r++) {
      const a = sectionIndex * radial + r;
      const b = sectionIndex * radial + ((r + 1) % radial);
      if (flip) index.push(center, b, a);
      else index.push(center, a, b);
    }
  };
  const ascending = sections[sections.length - 1].y > sections[0].y;
  addCap(0, ascending);
  addCap(sections.length - 1, !ascending);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function ellipsoid(rx: number, ry: number, rz: number, w: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, w, h);
  geo.scale(rx, ry, rz);
  return geo;
}

function quality(detailLevel: DetailLevel) {
  return {
    radial: detailLevel === 'ultra-low' ? 8 : detailLevel === 'low' ? 12 : 20,
    sub: detailLevel === 'ultra-low' ? 1 : detailLevel === 'low' ? 2 : 4,
    sphereW: detailLevel === 'ultra-low' ? 8 : detailLevel === 'low' ? 14 : 24,
    sphereH: detailLevel === 'ultra-low' ? 6 : detailLevel === 'low' ? 10 : 18,
  };
}

export function buildHombreRealista({ detailLevel }: ModelBuildOptions): ModelBuildResult {
  const M = HOMBRE_REALISTA_METRICS;
  const q = quality(detailLevel);

  const skin = new THREE.MeshStandardMaterial({ color: 0xe2ad8c, roughness: 0.62 });
  const skinShade = new THREE.MeshStandardMaterial({ color: 0xcf9677, roughness: 0.66 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xd2d2cf, roughness: 0.92 });
  const jeans = new THREE.MeshStandardMaterial({ color: 0x2e4c78, roughness: 0.86 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.7 });
  const sole = new THREE.MeshStandardMaterial({ color: 0xf1f1f0, roughness: 0.8 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x5b3b23, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a211c, roughness: 0.3 });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xb8705c, roughness: 0.6 });

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const group = new THREE.Group();
  group.name = 'hombre_realista';
  const root = new THREE.Group();
  root.name = 'root';
  group.add(root);

  // ---------------- Pelvis (jeans) ----------------
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = 'pelvisPivot';
  pelvisPivot.position.set(0, M.hipY + 0.02, 0);
  root.add(pelvisPivot);
  const py = M.hipY + 0.02;
  add(
    pelvisPivot,
    loft(
      [
        { y: 0.845 - py, rx: 0.09, rz: 0.06, cz: -0.01 },
        { y: 0.87 - py, rx: 0.155, rz: 0.095, cz: -0.012 },
        { y: 0.93 - py, rx: 0.176, rz: 0.108, cz: -0.014 },
        { y: 1.0 - py, rx: 0.158, rz: 0.1, cz: -0.006 },
        { y: 1.065 - py, rx: 0.146, rz: 0.095 },
      ],
      q.radial,
      q.sub
    ),
    jeans,
    'pelvis_jeans'
  );
  // Glúteos: dan volumen atrás sin inflar el frente.
  for (const sx of [1, -1]) {
    const glute = add(pelvisPivot, ellipsoid(0.08, 0.072, 0.052, q.sphereW, q.sphereH), jeans, `gluteo_${sx > 0 ? 'L' : 'R'}`);
    glute.position.set(sx * 0.07, 0.885 - py, -0.062);
  }

  // ---------------- Tronco (camiseta) ----------------
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(0, M.waistY - py, 0);
  pelvisPivot.add(bodyPivot);
  const by = M.waistY;
  add(
    bodyPivot,
    loft(
      [
        { y: 0.975 - by, rx: 0.168, rz: 0.12, cz: -0.004 }, // borde de la camiseta, apenas suelto
        { y: 1.04 - by, rx: 0.16, rz: 0.112, cz: -0.002 },
        { y: 1.1 - by, rx: 0.152, rz: 0.103, cz: 0.004 }, // cintura
        { y: 1.2 - by, rx: 0.158, rz: 0.108, cz: 0.008 },
        { y: 1.29 - by, rx: 0.171, rz: 0.121, cz: 0.016 }, // pecho
        { y: 1.37 - by, rx: 0.176, rz: 0.116, cz: 0.01 }, // axilas / dorsales
        { y: 1.43 - by, rx: 0.165, rz: 0.098, cz: -0.002 },
        { y: 1.475 - by, rx: 0.13, rz: 0.076, cz: -0.008 }, // trapecios
        { y: 1.505 - by, rx: 0.07, rz: 0.062, cz: -0.004 }, // cuello de la camiseta
      ],
      q.radial + 4,
      q.sub
    ),
    shirt,
    'torso_camiseta'
  );

  // ---------------- Cuello y cabeza ----------------
  const neckPivot = new THREE.Group();
  neckPivot.name = 'neckPivot';
  neckPivot.position.set(0, M.neckBaseY - by, -0.005);
  bodyPivot.add(neckPivot);
  const ny = M.neckBaseY;
  add(
    neckPivot,
    loft(
      [
        { y: 1.48 - ny, rx: 0.062, rz: 0.06 },
        { y: 1.54 - ny, rx: 0.054, rz: 0.056, cz: 0.004 },
        { y: 1.62 - ny, rx: 0.052, rz: 0.054, cz: 0.006 },
      ],
      q.radial,
      q.sub
    ),
    skinShade,
    'cuello'
  );

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, M.headBaseY - ny, 0.008);
  neckPivot.add(headPivot);
  const hy = M.headBaseY;
  // Cráneo: 0.155 ancho × 0.20 fondo; la cabeza mide 0.235 de barbilla a coronilla.
  add(headPivot, ellipsoid(0.077, 0.1, 0.098, q.sphereW, q.sphereH), skin, 'craneo').position.set(0, 1.7 - hy, -0.004);
  // Cara y mandíbula
  add(
    headPivot,
    loft(
      [
        { y: 1.565 - hy, rx: 0.022, rz: 0.02, cz: 0.07 },
        { y: 1.58 - hy, rx: 0.052, rz: 0.05, cz: 0.045 },
        { y: 1.62 - hy, rx: 0.066, rz: 0.075, cz: 0.026 },
        { y: 1.67 - hy, rx: 0.074, rz: 0.088, cz: 0.012 },
      ],
      q.radial,
      q.sub
    ),
    skin,
    'cara_mandibula'
  );
  const nose = add(headPivot, new THREE.ConeGeometry(0.014, 0.045, 6), skinShade, 'nariz');
  nose.position.set(0, 1.665 - hy, 0.1);
  nose.rotation.x = Math.PI * 0.06;
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    const eye = add(headPivot, ellipsoid(0.011, 0.007, 0.006, 8, 6), eyeMat, `ojo_${side}`);
    eye.position.set(sx * 0.032, 1.693 - hy, 0.09);
    const brow = add(headPivot, ellipsoid(0.019, 0.005, 0.008, 8, 4), hair, `ceja_${side}`);
    brow.position.set(sx * 0.033, 1.713 - hy, 0.091);
    const ear = add(headPivot, ellipsoid(0.01, 0.03, 0.02, 8, 6), skinShade, `oreja_${side}`);
    ear.position.set(sx * 0.078, 1.678 - hy, -0.005);
  }
  const lips = add(headPivot, ellipsoid(0.024, 0.006, 0.01, 10, 6), lipMat, 'labios');
  lips.position.set(0, 1.612 - hy, 0.083);
  // Pelo corto, más volumen arriba
  const hairGeo = new THREE.SphereGeometry(1, q.sphereW, q.sphereH, 0, Math.PI * 2, 0, Math.PI * 0.5);
  hairGeo.scale(0.081, 0.062, 0.102);
  const hairCap = add(headPivot, hairGeo, hair, 'pelo');
  hairCap.position.set(0, 1.738 - hy, -0.006);
  hairCap.rotation.x = -0.12;
  // Copete corto hacia arriba, como en la foto
  const quiff = add(headPivot, ellipsoid(0.058, 0.016, 0.055, q.sphereW, q.sphereH), hair, 'pelo_copete');
  quiff.position.set(0.004, 1.786 - hy, 0.028);
  quiff.rotation.x = 0.25;

  // ---------------- Brazos ----------------
  const rig: Record<string, THREE.Object3D> = { root, pelvisPivot, bodyPivot, neckPivot, headPivot };

  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';

    const shoulder = new THREE.Group();
    shoulder.name = `armShoulder_${side}`;
    shoulder.position.set(sx * M.shoulderX, M.shoulderY - by, -0.01);
    bodyPivot.add(shoulder);

    // Deltoides + manga
    // Deltoides alargado hacia abajo: redondea el hombro sin parecer hombrera.
    add(shoulder, ellipsoid(0.054, 0.06, 0.056, q.sphereW, q.sphereH), shirt, `hombro_${side}`).position.set(sx * 0.008, -0.042, 0);
    add(
      shoulder,
      loft(
        [
          { y: -0.01, rx: 0.058, rz: 0.058 },
          { y: -0.08, rx: 0.06, rz: 0.058 },
          { y: -0.15, rx: 0.057, rz: 0.055 }, // borde de la manga
        ],
        q.radial,
        q.sub
      ),
      shirt,
      `manga_${side}`
    );
    add(
      shoulder,
      loft(
        [
          { y: -0.05, rx: 0.054, rz: 0.054 },
          { y: -0.15, rx: 0.05, rz: 0.054, cz: 0.005 }, // bíceps
          { y: -0.24, rx: 0.044, rz: 0.045 },
          { y: -M.upperArm, rx: 0.039, rz: 0.038 },
        ],
        q.radial,
        q.sub
      ),
      skin,
      `brazo_${side}`
    );

    const elbow = new THREE.Group();
    elbow.name = `armElbow_${side}`;
    elbow.position.set(0, -M.upperArm, 0);
    shoulder.add(elbow);
    add(elbow, ellipsoid(0.039, 0.039, 0.038, q.sphereW, q.sphereH), skin, `codo_${side}`);
    add(
      elbow,
      loft(
        [
          { y: 0.0, rx: 0.039, rz: 0.038 },
          { y: -0.06, rx: 0.046, rz: 0.042, cz: 0.003 }, // masa del antebrazo
          { y: -0.16, rx: 0.035, rz: 0.031 },
          { y: -M.forearm, rx: 0.027, rz: 0.021 }, // muñeca, más plana
        ],
        q.radial,
        q.sub
      ),
      skin,
      `antebrazo_${side}`
    );

    // Mano: la palma mira al muslo, así que su ancho va en Z y su grosor en X.
    const hand = new THREE.Group();
    hand.name = `hand_${side}`;
    hand.position.set(0, -M.forearm, 0);
    elbow.add(hand);
    add(
      hand,
      loft(
        [
          { y: 0.0, rx: 0.02, rz: 0.03 },
          { y: -0.05, rx: 0.017, rz: 0.043 },
          { y: -0.1, rx: 0.015, rz: 0.044 }, // nudillos
          { y: -0.15, rx: 0.012, rz: 0.038 },
          { y: -M.hand, rx: 0.008, rz: 0.026 }, // puntas de los dedos
        ],
        q.radial,
        q.sub
      ),
      skin,
      `mano_${side}`
    );
    const thumb = add(
      hand,
      loft(
        [
          { y: 0, rx: 0.012, rz: 0.014 },
          { y: -0.05, rx: 0.01, rz: 0.011 },
          { y: -0.075, rx: 0.006, rz: 0.006 },
        ],
        Math.max(6, q.radial - 4),
        q.sub
      ),
      skinShade,
      `pulgar_${side}`
    );
    thumb.position.set(-sx * 0.006, -0.03, 0.035);
    thumb.rotation.x = 0.45;

    rig[`armShoulder_${side}`] = shoulder;
    rig[`armElbow_${side}`] = elbow;
    rig[`hand_${side}`] = hand;
  }

  // ---------------- Piernas ----------------
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';

    const hip = new THREE.Group();
    hip.name = `hip_${side}`;
    hip.position.set(sx * M.hipX, M.hipY - py, 0);
    pelvisPivot.add(hip);
    add(hip, ellipsoid(0.088, 0.085, 0.095, q.sphereW, q.sphereH), jeans, `cadera_${side}`);
    const thighLen = M.hipY - M.kneeY;
    add(
      hip,
      loft(
        [
          { y: 0.03, rx: 0.092, rz: 0.096 },
          { y: -0.06, rx: 0.091, rz: 0.094, cx: sx * 0.004 },
          { y: -0.2, rx: 0.08, rz: 0.084, cx: sx * 0.002, cz: 0.006 },
          { y: -0.34, rx: 0.064, rz: 0.068 },
          { y: -thighLen, rx: 0.055, rz: 0.058 },
        ],
        q.radial,
        q.sub
      ),
      jeans,
      `muslo_${side}`
    );

    const knee = new THREE.Group();
    knee.name = `knee_${side}`;
    knee.position.set(0, -thighLen, 0);
    hip.add(knee);
    add(knee, ellipsoid(0.055, 0.055, 0.058, q.sphereW, q.sphereH), jeans, `rodilla_${side}`);
    const shinLen = M.kneeY - M.ankleY;
    add(
      knee,
      loft(
        [
          { y: 0.0, rx: 0.054, rz: 0.057 },
          { y: -0.11, rx: 0.053, rz: 0.06, cz: -0.008 }, // pantorrilla
          { y: -0.24, rx: 0.046, rz: 0.048, cz: -0.004 },
          { y: -0.35, rx: 0.042, rz: 0.044 },
          { y: -shinLen + 0.01, rx: 0.046, rz: 0.048 }, // dobladillo un poco amontonado
        ],
        q.radial,
        q.sub
      ),
      jeans,
      `pierna_${side}`
    );

    // Pie (tenis): loft a lo largo de +Z; la suela queda en Y = 0.
    const foot = new THREE.Group();
    foot.name = `foot_${side}`;
    foot.position.set(0, -shinLen, 0);
    knee.add(foot);
    const shoeSections: Section[] = [
      { y: -0.065, rx: 0.038, rz: 0.04 },
      { y: -0.04, rx: 0.046, rz: 0.055 },
      { y: 0.03, rx: 0.05, rz: 0.055 },
      { y: 0.1, rx: 0.052, rz: 0.042 },
      { y: 0.17, rx: 0.05, rz: 0.032 },
      { y: 0.215, rx: 0.038, rz: 0.024 },
      { y: 0.235, rx: 0.018, rz: 0.014 },
    ];
    // La sección mide 2·rz de alto: la centramos para que toque el piso.
    const footSole = -M.ankleY;
    const upper = loft(
      shoeSections.map((s) => ({ ...s, cz: -(footSole + s.rz + 0.012) })),
      q.radial,
      q.sub
    );
    upper.rotateX(Math.PI / 2);
    add(foot, upper, shoe, `tenis_${side}`).position.x = sx * 0.004;
    const soleGeo = loft(
      shoeSections.map((s) => ({ ...s, rx: s.rx + 0.004, rz: 0.008, cz: -(footSole + 0.008) })),
      q.radial,
      1
    );
    soleGeo.rotateX(Math.PI / 2);
    add(foot, soleGeo, sole, `suela_${side}`).position.x = sx * 0.004;

    rig[`hip_${side}`] = hip;
    rig[`knee_${side}`] = knee;
    rig[`foot_${side}`] = foot;
  }

  return {
    group,
    rig,
    metadata: {
      id: 'hombre-realista',
      name: 'Hombre Base Realista',
      description: 'Maniquí masculino de 1.80 m con proporciones anatómicas reales y rig humanoide estándar.',
      tags: ['personaje', 'humano', 'base', 'rig'],
      defaultCamera: { position: [1.5, 1.25, 3.6], target: [0, 0.92, 0], fov: 35 },
    },
  };
}

const hombreRealista: ModelAssetDefinition = {
  id: 'hombre-realista',
  name: 'Hombre Base Realista',
  description: 'Hombre de 1.80 m con proporciones reales (camiseta gris, jeans y tenis), riggeado y sin animación.',
  tags: ['personaje', 'humano', 'base', 'rig'],
  build: buildHombreRealista,
};

export default hombreRealista;
