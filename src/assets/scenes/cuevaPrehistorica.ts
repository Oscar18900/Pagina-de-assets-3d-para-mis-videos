import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import fogataLlamasAnimation from '../animations/fogataLlamas';
import { buildFogataPrehistorica } from '../models/fogataPrehistorica';
import type {
  DetailLevel,
  SceneAssetDefinition,
  SceneBuildOptions,
  SceneBuildResult,
  SceneObjectEntry,
} from '../types';

/*
 * Cueva prehistórica low-poly.
 * Distribución (1 unidad = 1 m, el espectador mira hacia -Z):
 *  - Fogata al centro en (0.3, 0, 1.0).
 *  - Pared del fondo en z ≈ -5.4 con pinturas rupestres.
 *  - Túnel oscuro en la pared izquierda (x ≈ -8.2).
 *  - Entrada con luz fría y niebla en la pared derecha (x ≈ 8.2), hacia un cañón rocoso.
 */

const FIRE_X = 0.3;
const FIRE_Z = 1.0;
const BACK_Z = -5.0;
const LEFT_X = -6.6;
const RIGHT_X = 6.6;
const TUNNEL = { z: -1.6, y: 1.5, rz: 1.35, ry: 1.25 };
const ENTRANCE = { z: -1.9, y: 1.55, rz: 2.0, ry: 2.3 };
const PAINT = { x: -0.6, y: 2.3, w: 6.6, h: 2.3 };

// ---------- Ruido determinista ----------
function hash2(x: number, y: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function noise2(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number): number {
  return 0.6 * noise2(x, y, seed) + 0.28 * noise2(x * 2.03, y * 2.03, seed + 7) + 0.12 * noise2(x * 4.1, y * 4.1, seed + 13);
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const smooth = THREE.MathUtils.smoothstep;

function detailSegs(detailLevel: DetailLevel, low: number, mid: number, high: number): number {
  return detailLevel === 'ultra-low' ? low : detailLevel === 'low' ? mid : high;
}

// ---------- Formas de la cueva ----------
function tunnelDist(z: number, y: number): number {
  return Math.hypot((z - TUNNEL.z) / TUNNEL.rz, (y - TUNNEL.y) / TUNNEL.ry);
}

function entranceDist(z: number, y: number): number {
  return Math.hypot((z - ENTRANCE.z) / ENTRANCE.rz, (y - ENTRANCE.y) / ENTRANCE.ry);
}

/** Altura del piso: plano alrededor del fuego, sube hacia las paredes para esconder las uniones. */
function floorY(x: number, z: number): number {
  const dFire = Math.hypot(x - FIRE_X, z - FIRE_Z);
  let y = (fbm(x * 0.6, z * 0.6, 3) - 0.5) * 0.24 * smooth(dFire, 1.1, 2.4);
  const entranceBand = 1 - smooth(Math.abs(z - ENTRANCE.z), 1.3, 2.3);
  const tunnelBand = 1 - smooth(Math.abs(z - TUNNEL.z), 1.0, 1.8);
  y += smooth(-x, 4.4, 6.9) * (0.75 - 0.35 * tunnelBand);
  y += smooth(x, 4.4, 6.9) * 0.75 * (1 - entranceBand);
  y += smooth(-z, 3.3, 5.4) * 0.55;
  return y;
}

function ceilingY(x: number, z: number): number {
  let y = 4.5 - 0.75 * fbm(x * 0.32, z * 0.32, 21) - 0.25 * fbm(x * 1.1, z * 1.1, 23);
  y -= 0.5 * smooth(-z, 3.0, 5.4); // baja hacia el saliente del fondo
  y -= 0.5 * smooth(Math.abs(x), 4.0, 7.5);
  y -= 0.6 * smooth(z, 5.0, 9.2); // borde cercano a cámara
  return y;
}

/** Desplazamiento de la pared del fondo hacia la cámara (+Z): estratos, rugosidad y panel de pinturas. */
function backWallOffset(x: number, y: number): number {
  // Estratos: cada banda sobresale distinto y la transición entre bandas es una rampa (no un escalón).
  const f = y * 1.3 + 0.9 * fbm(x * 0.22, 0.5, 5);
  const band = Math.floor(f);
  const ramp = smooth(f - band, 0.55, 1.0);
  const jut = (hash2(band, 3, 9) * (1 - ramp) + hash2(band + 1, 3, 9) * ramp) * 0.55;
  const rough = (fbm(x * 0.9, y * 0.9, 11) - 0.5) * 0.5;
  const normal = 0.22 + jut + rough;
  const paintMask =
    (1 - smooth(Math.abs(x - PAINT.x) / (PAINT.w / 2), 0.85, 1.12)) *
    (1 - smooth(Math.abs(y - PAINT.y) / (PAINT.h / 2), 0.8, 1.15));
  const panel = 0.12 + 0.04 * fbm(x * 1.5, y * 1.5, 17);
  let off = normal + (panel - normal) * paintMask;
  off += 1.0 * smooth(y, 3.4, 6.2); // saliente superior
  off += 0.85 * smooth(Math.abs(x), 4.4, 7.8); // se curva hacia las paredes laterales
  return off;
}

/** Desplazamiento de una pared lateral hacia el interior. */
function sideWallOffset(z: number, y: number, seed: number): number {
  const band = Math.floor(y * 1.2 + 0.9 * fbm(z * 0.2, 0.3, seed));
  const jut = hash2(band, seed, 4) * 0.32;
  const rough = (fbm(z * 0.8, y * 0.8, seed + 3) - 0.5) * 0.55;
  let off = 0.2 + jut + rough;
  off += 1.3 * smooth(y, 2.6, 6.2); // las paredes se cierran hacia el techo
  off += 0.9 * smooth(-z, 3.4, 6.0); // se curvan hacia el fondo
  return off;
}

// ---------- Utilidades de geometría ----------
/**
 * Superficie en rejilla: `pointAt(u, v)` da el punto final (ya desplazado) y `holeAt(u, v)`
 * permite quitar celdas para hacer aberturas (túnel, entrada).
 */
function buildSurface(
  segU: number,
  segV: number,
  pointAt: (u: number, v: number) => THREE.Vector3,
  holeAt?: (u: number, v: number) => boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      const p = pointAt(i / segU, j / segV);
      positions.push(p.x, p.y, p.z);
    }
  }
  const index: number[] = [];
  const row = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      if (holeAt && holeAt((i + 0.5) / segU, (j + 0.5) / segV)) continue;
      const a = j * row + i;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  return geo;
}

/** Colorea cada cara con un color plano (look low-poly) según su centro. */
function colorizeFaces(
  geo: THREE.BufferGeometry,
  colorAt: (center: THREE.Vector3, out: THREE.Color) => void
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const center = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    center.set(
      (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
      (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
      (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
    );
    colorAt(center, color);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r;
      colors[(i + k) * 3 + 1] = color.g;
      colors[(i + k) * 3 + 2] = color.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Roca facetada. El dodecaedro trae vértices duplicados por cara: el desplazamiento depende
 * de la posición (no del orden), así los vértices compartidos se mueven igual y no se abren grietas.
 */
function rockGeometry(radius: number, rand: () => number, detail: number, squash = 0.7): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, detail);
  const seed = rand() * 100;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = hash2(Math.round(x * 1000) + Math.round(z * 1000) * 0.37, Math.round(y * 1000), seed);
    const k = 0.8 + key * 0.36;
    pos.setXYZ(i, x * k, y * k * squash, z * k);
  }
  return geo;
}

function placed(geo: THREE.BufferGeometry, x: number, y: number, z: number, rotY: number): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  return geo.applyMatrix4(m);
}

function mergeNonIndexed(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    n.deleteAttribute('normal');
    return n;
  });
  const merged = mergeGeometries(prepared, false);
  return merged ?? new THREE.BufferGeometry();
}

function addNamed(parent: THREE.Object3D, mesh: THREE.Object3D, name: string): void {
  mesh.name = name;
  parent.add(mesh);
}

function shadowed<T extends THREE.Mesh>(mesh: T, cast = true): T {
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Texturas pintadas en canvas ----------
function hasDom(): boolean {
  return typeof document !== 'undefined';
}

function makeSoftDotTexture(): THREE.Texture | null {
  if (!hasDom()) return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pinturas rupestres en ocre rojo: mamuts, bisontes, ciervos, manos y puntos. */
function makeCavePaintingTexture(): THREE.Texture | null {
  if (!hasDom()) return null;
  const W = 1536;
  const H = 536;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const rand = seeded(4242);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const ochre = (a: number) => `rgba(${178 + Math.floor(rand() * 35)}, ${58 + Math.floor(rand() * 22)}, 34, ${Math.min(1, a * 1.5)})`;

  // Trazo "a mano": se repite con pequeños desfases.
  const stroke = (draw: () => void, width: number) => {
    for (let pass = 0; pass < 3; pass++) {
      ctx.save();
      ctx.translate((rand() - 0.5) * 3, (rand() - 0.5) * 3);
      ctx.strokeStyle = ochre(0.35 + rand() * 0.3);
      ctx.lineWidth = width * (0.7 + rand() * 0.5);
      ctx.beginPath();
      draw();
      ctx.stroke();
      ctx.restore();
    }
  };

  const mammoth = (x: number, y: number, s: number, flip = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip ? -s : s, s);
    ctx.fillStyle = ochre(0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, 70, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    stroke(() => {
      ctx.moveTo(-70, 10);
      ctx.bezierCurveTo(-78, -40, -30, -66, 8, -58);
      ctx.bezierCurveTo(30, -78, 62, -58, 66, -30);
      ctx.bezierCurveTo(80, -10, 86, 30, 76, 58); // trompa
      ctx.moveTo(60, -8);
      ctx.quadraticCurveTo(92, 6, 98, -14); // colmillo
      ctx.moveTo(-70, 10);
      ctx.quadraticCurveTo(-60, 40, -30, 42);
      ctx.lineTo(30, 42);
      for (const lx of [-52, -30, 22, 44]) {
        ctx.moveTo(lx, 30);
        ctx.lineTo(lx + 2, 80);
      }
      ctx.moveTo(-70, 0);
      ctx.lineTo(-84, 20); // cola
    }, 11);
    ctx.restore();
  };

  const bison = (x: number, y: number, s: number, flip = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip ? -s : s, s);
    ctx.fillStyle = ochre(0.3);
    ctx.beginPath();
    ctx.ellipse(10, -6, 56, 34, -0.15, 0, Math.PI * 2);
    ctx.fill();
    stroke(() => {
      ctx.moveTo(-50, 0);
      ctx.bezierCurveTo(-46, -30, 0, -44, 40, -42);
      ctx.quadraticCurveTo(68, -40, 72, -12);
      ctx.lineTo(64, 14);
      ctx.moveTo(56, -36);
      ctx.quadraticCurveTo(66, -54, 58, -60); // cuerno
      for (const lx of [-36, -18, 30, 48]) {
        ctx.moveTo(lx, 18);
        ctx.lineTo(lx - 3, 56);
      }
      ctx.moveTo(-50, 0);
      ctx.quadraticCurveTo(-40, 26, 0, 26);
      ctx.lineTo(60, 18);
    }, 10);
    ctx.restore();
  };

  const deer = (x: number, y: number, s: number, flip = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip ? -s : s, s);
    stroke(() => {
      ctx.ellipse(0, 0, 38, 16, 0, 0, Math.PI * 2);
      ctx.moveTo(30, -8);
      ctx.lineTo(48, -40); // cuello
      ctx.lineTo(62, -36); // cabeza
      ctx.moveTo(48, -42);
      ctx.lineTo(40, -74);
      ctx.moveTo(44, -58);
      ctx.lineTo(30, -66);
      ctx.moveTo(50, -42);
      ctx.lineTo(62, -72);
      ctx.moveTo(56, -58);
      ctx.lineTo(70, -62); // astas
      for (const lx of [-26, -14, 18, 28]) {
        ctx.moveTo(lx, 12);
        ctx.lineTo(lx + (rand() - 0.5) * 8, 50);
      }
    }, 8);
    ctx.restore();
  };

  const hand = (x: number, y: number, s: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = ochre(0.45);
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let f = 0; f < 5; f++) {
      const a = -1.1 + f * 0.45;
      ctx.beginPath();
      ctx.ellipse(Math.sin(a) * 22, -Math.cos(a) * 24, 4, 11, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  mammoth(360, 220, 1.35);
  mammoth(640, 300, 1.0);
  mammoth(190, 380, 0.8, true);
  bison(930, 200, 1.1, true);
  bison(1150, 330, 0.9);
  deer(1360, 220, 0.95);
  deer(800, 420, 0.7, true);
  hand(70, 150, 1.1);
  hand(1470, 400, 0.9);
  hand(1040, 450, 0.75);

  // Puntos y rayas sueltas
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = ochre(0.3 + rand() * 0.4);
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, 2 + rand() * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Desgaste: se borran manchas al azar para que parezca pintura vieja.
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.1 + rand() * 0.35})`;
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, 3 + rand() * 16, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- Partes de la escena ----------
function buildCaveShell(detailLevel: DetailLevel): THREE.Group {
  const shell = new THREE.Group();
  shell.name = 'cueva_roca';
  const rand = seeded(9001);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const wetRockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.08,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  const dirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  // Piso
  const floorGeo = colorizeFaces(
    buildSurface(
      detailSegs(detailLevel, 30, 46, 70),
      detailSegs(detailLevel, 26, 40, 60),
      (u, v) => {
        const x = -7.6 + 15.2 * u;
        const z = 9 - 15 * v;
        return new THREE.Vector3(x, floorY(x, z), z);
      }
    ),
    (c, out) => {
      const dFire = Math.hypot(c.x - FIRE_X, c.z - FIRE_Z);
      const n = fbm(c.x * 0.9, c.z * 0.9, 31);
      out.setHex(0x6b4a30).lerp(new THREE.Color(0x4a3322), smooth(c.y, 0.1, 0.8) * 0.7);
      out.lerp(new THREE.Color(0x7d5a3a), (1 - smooth(dFire, 0.8, 3.0)) * 0.6);
      out.multiplyScalar(0.82 + n * 0.36);
    }
  );
  addNamed(shell, shadowed(new THREE.Mesh(floorGeo, dirtMat), false), 'cueva_piso');

  const rockColor = (c: THREE.Vector3, out: THREE.Color, seed: number) => {
    const n = fbm(c.x * 0.7 + c.z * 0.7, c.y * 0.9, seed);
    const band = hash2(Math.floor(c.y * 1.35), seed, 2);
    out.setHex(0x8a5a36).lerp(new THREE.Color(0x5e3c26), band * 0.6);
    out.lerp(new THREE.Color(0xa77448), smooth(n, 0.55, 0.8) * 0.5);
    out.lerp(new THREE.Color(0x2e221b), smooth(c.y, 3.2, 5.8) * 0.55); // hollín arriba
    out.multiplyScalar(0.8 + n * 0.4);
  };

  // Pared del fondo
  const backGeo = colorizeFaces(
    buildSurface(detailSegs(detailLevel, 26, 42, 64), detailSegs(detailLevel, 12, 20, 30), (u, v) => {
      const x = -8 + 16 * u;
      const y = -0.6 + 6.6 * v;
      return new THREE.Vector3(x, y, BACK_Z + backWallOffset(x, y));
    }),
    (c, out) => rockColor(c, out, 41)
  );
  addNamed(shell, shadowed(new THREE.Mesh(backGeo, rockMat)), 'cueva_pared_fondo');

  // Paredes laterales (con túnel a la izquierda y entrada a la derecha)
  const sideSegU = detailSegs(detailLevel, 22, 36, 54);
  const sideSegV = detailSegs(detailLevel, 12, 20, 30);
  const leftGeo = colorizeFaces(
    buildSurface(
      sideSegU,
      sideSegV,
      (u, v) => {
        const z = 9.2 - 15.8 * u;
        const y = -0.6 + 7.0 * v;
        const hole = 1 - smooth(tunnelDist(z, y), 1.0, 1.75);
        return new THREE.Vector3(LEFT_X + sideWallOffset(z, y, 51) - 1.0 * hole, y, z);
      },
      (u, v) => tunnelDist(9.2 - 15.8 * u, -0.6 + 7.0 * v) < 1
    ),
    (c, out) => {
      rockColor(c, out, 51);
      out.multiplyScalar(0.55 + 0.45 * smooth(tunnelDist(c.z, c.y), 1.0, 1.9)); // borde del túnel en sombra
    }
  );
  addNamed(shell, shadowed(new THREE.Mesh(leftGeo, rockMat)), 'cueva_pared_izquierda');

  const rightGeo = colorizeFaces(
    buildSurface(
      sideSegU,
      sideSegV,
      (u, v) => {
        const z = 9.2 - 15.8 * u;
        const y = -0.6 + 7.0 * v;
        const hole = 1 - smooth(entranceDist(z, y), 1.0, 1.9);
        return new THREE.Vector3(RIGHT_X - sideWallOffset(z, y, 61) + 1.1 * hole, y, z);
      },
      (u, v) => entranceDist(9.2 - 15.8 * u, -0.6 + 7.0 * v) < 1
    ),
    (c, out) => {
      rockColor(c, out, 61);
      // La roca del borde de la entrada toma el gris azulado de afuera.
      const near = 1 - smooth(entranceDist(c.z, c.y), 1.0, 2.2);
      out.lerp(new THREE.Color(0x6c7584), near * 0.65);
    }
  );
  addNamed(shell, shadowed(new THREE.Mesh(rightGeo, rockMat)), 'cueva_pared_derecha');

  // Techo
  const ceilingGeo = colorizeFaces(
    buildSurface(detailSegs(detailLevel, 26, 42, 64), detailSegs(detailLevel, 22, 36, 54), (u, v) => {
      const x = -8.2 + 16.4 * u;
      const z = -6.4 + 15.8 * v;
      return new THREE.Vector3(x, ceilingY(x, z), z);
    }),
    (c, out) => {
      const n = fbm(c.x * 0.8, c.z * 0.8, 71);
      out.setHex(0x5a3b26).lerp(new THREE.Color(0x8a5c38), smooth(n, 0.45, 0.8) * 0.6);
      out.multiplyScalar(0.75 + n * 0.4);
    }
  );
  addNamed(shell, shadowed(new THREE.Mesh(ceilingGeo, wetRockMat)), 'cueva_techo');

  // Estalactitas (y algunas estalagmitas al pie del fondo)
  const clusters: Array<[number, number, number]> = [
    [-2.4, -3.9, 5],
    [-0.4, -4.2, 4],
    [1.6, -3.7, 5],
    [3.4, -4.0, 4],
    [-4.6, -2.4, 3],
    [5.7, -3.0, 4],
    [0.6, -1.2, 3],
    [-1.4, 1.6, 2],
    [2.8, 0.4, 3],
    [-5.2, 2.6, 2],
  ];
  const perCluster = detailLevel === 'ultra-low' ? 0.5 : detailLevel === 'low' ? 0.8 : 1;
  const coneSegs = detailLevel === 'medium' ? 6 : 5;
  const stalactites: THREE.BufferGeometry[] = [];
  for (const [cx, cz, n] of clusters) {
    const count = Math.max(1, Math.round(n * perCluster));
    for (let i = 0; i < count; i++) {
      const x = cx + (rand() - 0.5) * 1.4;
      const z = cz + (rand() - 0.5) * 1.0;
      const h = 0.3 + rand() * (i === 0 ? 1.3 : 0.7);
      const r = 0.05 + h * 0.12 + rand() * 0.04;
      const cone = new THREE.ConeGeometry(r, h, coneSegs, 2);
      cone.rotateX(Math.PI);
      stalactites.push(placed(cone, x, ceilingY(x, z) - h / 2 + 0.08, z, rand() * Math.PI));
    }
  }
  for (let i = 0; i < Math.round(6 * perCluster); i++) {
    const x = -5 + rand() * 10;
    const z = -4.4 - rand() * 0.5;
    const h = 0.2 + rand() * 0.45;
    stalactites.push(placed(new THREE.ConeGeometry(0.07 + h * 0.15, h, coneSegs, 1), x, floorY(x, z) + h / 2 - 0.03, z, rand() * 3));
  }
  const stalactiteGeo = colorizeFaces(mergeNonIndexed(stalactites), (c, out) => {
    out.setHex(0x9b8470).multiplyScalar(0.75 + hash2(c.x * 9, c.z * 9, 5) * 0.4);
  });
  addNamed(shell, shadowed(new THREE.Mesh(stalactiteGeo, wetRockMat)), 'cueva_estalactitas');

  // Rocas al pie de las paredes
  const boulders: THREE.BufferGeometry[] = [];
  const boulderDetail = detailLevel === 'medium' ? 1 : 0;
  const addBoulder = (x: number, z: number, r: number) => {
    boulders.push(placed(rockGeometry(r, rand, boulderDetail), x, floorY(x, z) + r * 0.3, z, rand() * Math.PI));
  };
  for (let x = -5.4; x <= 5.2; x += 0.7 + rand() * 1.1) addBoulder(x, BACK_Z + 0.9 - rand() * 0.6, 0.2 + rand() * rand() * 0.8);
  for (let z = -3.4; z <= 6; z += 1.1 + rand() * 0.8) {
    if (Math.abs(z - TUNNEL.z) > 1.3) addBoulder(LEFT_X + 1.2 - rand() * 0.4, z, 0.3 + rand() * 0.5);
    if (Math.abs(z - ENTRANCE.z) > 1.6) addBoulder(RIGHT_X - 1.2 + rand() * 0.4, z, 0.3 + rand() * 0.5);
  }
  // Rocas grandes que enmarcan la entrada y el túnel
  addBoulder(RIGHT_X - 0.6, ENTRANCE.z + 1.9, 0.75);
  addBoulder(RIGHT_X - 0.4, ENTRANCE.z - 1.8, 0.6);
  addBoulder(RIGHT_X - 1.4, ENTRANCE.z + 0.7, 0.35);
  addBoulder(LEFT_X + 0.6, TUNNEL.z + 1.5, 0.7);
  addBoulder(LEFT_X + 0.9, TUNNEL.z - 1.4, 0.55);
  const boulderGeo = colorizeFaces(mergeNonIndexed(boulders), (c, out) => {
    out.setHex(0x7a5236).lerp(new THREE.Color(0x737b86), smooth(c.x, 4.0, 6.4) * smooth(-Math.abs(c.z - ENTRANCE.z), -2.6, -0.5) * 0.7);
    out.multiplyScalar(0.7 + hash2(c.x * 5, c.z * 5, 8) * 0.5);
  });
  addNamed(shell, shadowed(new THREE.Mesh(boulderGeo, rockMat)), 'cueva_rocas');

  // Piedritas sueltas en el piso
  const pebbles: THREE.BufferGeometry[] = [];
  const pebbleCount = detailSegs(detailLevel, 40, 85, 140);
  for (let i = 0; i < pebbleCount; i++) {
    const x = -5.2 + rand() * 10.4;
    const z = -3.8 + rand() * 10.5;
    if (Math.hypot(x - FIRE_X, z - FIRE_Z) < 0.9) continue;
    const r = 0.03 + rand() * rand() * 0.14;
    pebbles.push(placed(rockGeometry(r, rand, 0, 0.6), x, floorY(x, z) + r * 0.2, z, rand() * 6));
  }
  const pebbleGeo = colorizeFaces(mergeNonIndexed(pebbles), (c, out) => {
    out.setHex(0x8c7a68).multiplyScalar(0.6 + hash2(c.x * 13, c.z * 13, 3) * 0.6);
  });
  addNamed(shell, shadowed(new THREE.Mesh(pebbleGeo, rockMat)), 'cueva_piedritas');

  // Túnel oscuro detrás del hueco izquierdo
  const tunnelMat = new THREE.MeshStandardMaterial({ color: 0x1b130d, roughness: 1, flatShading: true, side: THREE.DoubleSide });
  const tunnelGeo = new THREE.CylinderGeometry(1.5, 0.9, 5, detailSegs(detailLevel, 7, 9, 12), 3, true);
  tunnelGeo.rotateZ(Math.PI / 2);
  const tunnel = new THREE.Mesh(tunnelGeo, tunnelMat);
  tunnel.name = 'cueva_tunel';
  tunnel.position.set(LEFT_X - 2.3, TUNNEL.y, TUNNEL.z);
  tunnel.scale.set(1, 0.95, 1.05);
  shell.add(shadowed(tunnel, false));
  const tunnelEnd = new THREE.Mesh(new THREE.CircleGeometry(0.95, 8), new THREE.MeshBasicMaterial({ color: 0x030303 }));
  tunnelEnd.name = 'cueva_tunel_fondo';
  tunnelEnd.position.set(LEFT_X - 4.75, TUNNEL.y, TUNNEL.z);
  tunnelEnd.rotation.y = Math.PI / 2;
  shell.add(tunnelEnd);

  // Rebote cálido del fuego sobre la pared del fondo (sin sombras, solo relleno).
  const fireBounce = new THREE.PointLight(0xff9a55, 9, 9, 2);
  fireBounce.name = 'cueva_rebote_fuego';
  fireBounce.position.set(PAINT.x + 0.4, 2.2, BACK_Z + 2.6);
  shell.add(fireBounce);

  // Pinturas rupestres sobre el panel liso de la pared del fondo
  const paintTex = makeCavePaintingTexture();
  if (paintTex) {
    const paintMat = new THREE.MeshStandardMaterial({
      map: paintTex,
      transparent: true,
      roughness: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      flatShading: true,
    });
    const paint = new THREE.Mesh(new THREE.PlaneGeometry(PAINT.w * 0.92, PAINT.h * 0.92), paintMat);
    paint.name = 'cueva_pinturas_rupestres';
    paint.position.set(PAINT.x, PAINT.y, BACK_Z + 0.19);
    paint.receiveShadow = true;
    shell.add(paint);
  }

  return shell;
}

function buildOutside(detailLevel: DetailLevel): THREE.Group {
  const outside = new THREE.Group();
  outside.name = 'exterior_canon';
  const rand = seeded(777);

  // El cañón sale en diagonal desde la entrada.
  const pathCenterZ = (x: number) => ENTRANCE.z - (x - RIGHT_X) * 1.3;
  const groundY = (x: number, z: number) => {
    const side = Math.abs(z - pathCenterZ(x));
    const along = Math.max(0, x - RIGHT_X);
    return (
      (fbm(x * 0.5, z * 0.5, 91) - 0.5) * 0.3 +
      along * 0.08 +
      3.4 * smooth(side, 1.8 + along * 0.35, 6 + along * 0.6)
    );
  };
  // Neblina "pintada": lo lejano se aclara hacia el azul de la niebla (y no usa la niebla oscura de la escena).
  const mistColor = new THREE.Color(0x9fb4cf);
  const mistAmount = (c: THREE.Vector3) => smooth(Math.hypot(c.x - RIGHT_X, c.z - ENTRANCE.z), 2, 18) * 0.75;

  const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.7, metalness: 0.05, flatShading: true, side: THREE.DoubleSide, fog: false });
  const groundGeo = colorizeFaces(
    buildSurface(detailSegs(detailLevel, 18, 28, 40), detailSegs(detailLevel, 18, 28, 40), (u, v) => {
      const x = RIGHT_X - 0.6 + 16 * u;
      const z = 4 - 28 * v;
      return new THREE.Vector3(x, groundY(x, z), z);
    }),
    (c, out) => {
      const side = Math.abs(c.z - pathCenterZ(c.x));
      out.setHex(0x6a6258).lerp(new THREE.Color(0x5d6673), smooth(side, 1.2, 3.5));
      out.multiplyScalar(0.75 + fbm(c.x, c.z, 93) * 0.5);
      out.lerp(mistColor, mistAmount(c));
    }
  );
  addNamed(outside, shadowed(new THREE.Mesh(groundGeo, groundMat), false), 'exterior_suelo');

  const boulders: THREE.BufferGeometry[] = [];
  // Rocas a los lados del cañón (avanzan junto con el camino).
  const specs: Array<[number, number, number]> = [];
  for (const along of [1.2, 2.6, 4.2, 6.0, 8.2, 10.6, 13.0]) {
    const x = RIGHT_X + along;
    const spread = 2.0 + along * 0.32;
    specs.push([x, pathCenterZ(x) + spread + rand() * 0.6, 0.5 + along * 0.14 + rand() * 0.3]);
    specs.push([x + 0.4, pathCenterZ(x) - spread - rand() * 0.6, 0.45 + along * 0.16 + rand() * 0.3]);
  }
  specs.push([RIGHT_X + 2.4, pathCenterZ(RIGHT_X + 2.4) + 0.6, 0.35]);
  specs.push([RIGHT_X + 4.6, pathCenterZ(RIGHT_X + 4.6) - 0.8, 0.45]);
  for (const [x, z, r] of specs) {
    boulders.push(placed(rockGeometry(r, rand, detailLevel === 'medium' ? 1 : 0, 0.85), x, groundY(x, z) + r * 0.35, z, rand() * 6));
  }
  const boulderMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.08, flatShading: true, fog: false });
  const boulderGeo = colorizeFaces(mergeNonIndexed(boulders), (c, out) => {
    out.setHex(0x8790a0).multiplyScalar(0.7 + hash2(c.x * 4, c.y * 4, 6) * 0.45);
    out.lerp(mistColor, mistAmount(c));
  });
  addNamed(outside, shadowed(new THREE.Mesh(boulderGeo, boulderMat)), 'exterior_rocas');

  // Fondo con niebla fría (sin iluminación ni niebla de escena para que brille como en la foto).
  const backdropGeo = new THREE.PlaneGeometry(60, 26, 1, 6);
  const colors: number[] = [];
  const top = new THREE.Color(0x3e5677);
  const mid = new THREE.Color(0xa7bdd6);
  const low = new THREE.Color(0x6d829c);
  const pos = backdropGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const h = (pos.getY(i) + 13) / 26;
    const col = h < 0.3 ? low.clone().lerp(mid, h / 0.3) : mid.clone().lerp(top, (h - 0.3) / 0.7);
    colors.push(col.r, col.g, col.b);
  }
  backdropGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const backdrop = new THREE.Mesh(
    backdropGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })
  );
  backdrop.name = 'exterior_fondo_niebla';
  backdrop.position.set(24, 7, -27);
  backdrop.lookAt(0.5, 1.8, 6.4);
  outside.add(backdrop);

  return outside;
}

/** Piel de animal tendida en el piso (sigue las irregularidades del suelo). */
function buildPelt(name: string, x: number, z: number, rotY: number, scale: number, seed: number, tint: number): THREE.Group {
  const rand = seeded(seed);
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, floorY(x, z) + 0.02, z);
  group.rotation.y = rotY;

  // Media silueta (lado derecho, de la cabeza a la cola); se refleja para el lado izquierdo.
  const half: Array<[number, number]> = [
    [0.1, 1.12], [0.22, 0.98], [0.4, 0.96], [0.66, 1.06], [0.74, 0.92], [0.6, 0.7], [0.56, 0.42],
    [0.6, 0.12], [0.58, -0.22], [0.54, -0.5], [0.72, -0.72], [0.66, -0.88], [0.4, -0.84],
    [0.22, -0.94], [0.08, -1.24],
  ];
  const outline: Array<[number, number]> = [
    [0, 1.16],
    ...half,
    ...half
      .slice()
      .reverse()
      .map(([px, pz]): [number, number] => [-px, pz]),
  ];
  const shape = new THREE.Shape();
  outline.forEach(([px, pz], i) => {
    const jx = px * (0.94 + rand() * 0.12) * 0.95 * scale;
    const jz = pz * (0.94 + rand() * 0.12) * 1.15 * scale;
    if (i === 0) shape.moveTo(jx, jz);
    else shape.lineTo(jx, jz);
  });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2); // queda acostada: el grosor va hacia +Y
  const pos = geo.attributes.position;
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const baseY = floorY(x, z);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    pos.setY(i, pos.getY(i) + floorY(wx, wz) - baseY + 0.03 * Math.sin(lx * 5 + lz * 3));
  }
  const furColor = new THREE.Color(tint);
  const colored = colorizeFaces(geo, (c, out) => {
    const spine = 1 - smooth(Math.abs(c.x), 0.05, 0.3 * scale);
    out.copy(furColor).lerp(new THREE.Color(0x4a3829), spine * 0.5);
    out.multiplyScalar(0.72 + hash2(c.x * 11, c.z * 11, seed) * 0.55);
  });
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide });
  const mesh = shadowed(new THREE.Mesh(colored, mat), false);
  mesh.name = `${name}_malla`;
  group.add(mesh);
  return group;
}

/** Huesos y astas tirados por el piso (una sola malla). */
function buildRemains(detailLevel: DetailLevel): THREE.Group {
  const group = new THREE.Group();
  group.name = 'restos_huesos';
  const rand = seeded(1234);
  const segs = detailLevel === 'ultra-low' ? 4 : 5;
  const parts: THREE.BufferGeometry[] = [];

  const pushPiece = (pieces: THREE.BufferGeometry[], x: number, z: number, rotY: number, lift: number) => {
    for (const p of pieces) parts.push(placed(p, x, floorY(x, z) + lift, z, rotY));
  };

  const bone = (len: number): THREE.BufferGeometry[] => {
    const shaft = new THREE.CylinderGeometry(0.022, 0.026, len, segs);
    shaft.rotateZ(Math.PI / 2);
    const k1 = new THREE.DodecahedronGeometry(0.042, 0);
    k1.translate(len / 2, 0, 0);
    const k2 = new THREE.DodecahedronGeometry(0.038, 0);
    k2.translate(-len / 2, 0, 0);
    return [shaft, k1, k2];
  };

  const antler = (len: number): THREE.BufferGeometry[] => {
    const out: THREE.BufferGeometry[] = [];
    let px = 0;
    let pz = 0;
    let angle = 0;
    const seg = len / 3;
    for (let i = 0; i < 3; i++) {
      const g = new THREE.CylinderGeometry(0.018 - i * 0.003, 0.026 - i * 0.003, seg, segs);
      g.rotateZ(Math.PI / 2);
      g.rotateY(angle);
      g.translate(px + (Math.cos(angle) * seg) / 2, 0, pz - (Math.sin(angle) * seg) / 2);
      out.push(g);
      // púa
      const tine = new THREE.CylinderGeometry(0.008, 0.016, seg * 0.7, segs);
      tine.rotateZ(Math.PI / 2);
      const ta = angle + (i % 2 === 0 ? 0.9 : -0.9);
      tine.rotateY(ta);
      tine.translate(px + Math.cos(angle) * seg * 0.7 + (Math.cos(ta) * seg * 0.35), 0.01, pz - Math.sin(angle) * seg * 0.7 - Math.sin(ta) * seg * 0.35);
      out.push(tine);
      px += Math.cos(angle) * seg;
      pz -= Math.sin(angle) * seg;
      angle += 0.35 + rand() * 0.2;
    }
    return out;
  };

  const spots: Array<{ kind: 'bone' | 'antler'; x: number; z: number; size: number }> = [
    { kind: 'antler', x: -3.4, z: -2.5, size: 0.9 },
    { kind: 'bone', x: -2.0, z: -2.0, size: 0.4 },
    { kind: 'bone', x: 1.2, z: -2.5, size: 0.45 },
    { kind: 'bone', x: 1.9, z: -2.2, size: 0.3 },
    { kind: 'antler', x: 3.8, z: -1.6, size: 0.8 },
    { kind: 'bone', x: 4.4, z: 0.4, size: 0.42 },
    { kind: 'bone', x: 4.9, z: 0.9, size: 0.34 },
    { kind: 'bone', x: 3.7, z: 2.6, size: 0.38 },
    { kind: 'antler', x: -2.6, z: 4.6, size: 1.0 },
    { kind: 'bone', x: 1.0, z: 4.4, size: 0.25 },
    { kind: 'bone', x: 4.2, z: 4.6, size: 0.5 },
    { kind: 'antler', x: 4.9, z: 1.9, size: 0.7 },
  ];
  const keep = detailLevel === 'ultra-low' ? 7 : spots.length;
  spots.slice(0, keep).forEach((s) => {
    pushPiece(s.kind === 'bone' ? bone(s.size) : antler(s.size), s.x, s.z, rand() * Math.PI * 2, 0.03);
  });

  const geo = colorizeFaces(mergeNonIndexed(parts), (c, out) => {
    out.setHex(0xd6c7a6).multiplyScalar(0.8 + hash2(c.x * 17, c.z * 17, 4) * 0.3);
  });
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, flatShading: true });
  const mesh = shadowed(new THREE.Mesh(geo, mat));
  mesh.name = 'restos_huesos_malla';
  group.add(mesh);
  return group;
}

/** Luz fría que entra por la boca de la cueva (se puede mover desde la lista de objetos). */
function buildEntranceLight(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'luz_entrada';
  group.position.set(12, 8, -11);

  const spot = new THREE.SpotLight(0xa9c0e4, 420, 0, 0.5, 0.7, 2);
  spot.name = 'luz_entrada_spot';
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0015;
  spot.shadow.normalBias = 0.03;
  group.add(spot);

  const target = new THREE.Object3D();
  target.name = 'luz_entrada_objetivo';
  target.position.set(-8.5, -8, 11); // apunta a (3.5, 0, 0)
  group.add(target);
  spot.target = target;

  // Rebote frío dentro de la cueva, junto a la entrada.
  const bounce = new THREE.PointLight(0x7f9cc6, 5, 9, 2);
  bounce.name = 'luz_entrada_rebote';
  bounce.position.set(-7, -6, 9.2); // queda en (5, 2, -1.8)
  group.add(bounce);
  return group;
}

// ---------- Partículas (solo fxGroup) ----------
interface ParticleSystem {
  points: THREE.Points;
  base: Float32Array;
  speeds: Float32Array;
}

function makePoints(
  count: number,
  init: (i: number, rand: () => number, out: Float32Array) => number,
  material: THREE.PointsMaterial,
  name: string,
  seed: number
): ParticleSystem {
  const rand = seeded(seed);
  const base = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const tmp = new Float32Array(3);
  for (let i = 0; i < count; i++) {
    speeds[i] = init(i, rand, tmp);
    base.set(tmp, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(base), 3));
  const points = new THREE.Points(geo, material);
  points.name = name;
  points.frustumCulled = false;
  return { points, base, speeds };
}

export function buildCuevaPrehistorica({ detailLevel }: SceneBuildOptions): SceneBuildResult {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'cueva-prehistorica-world';
  const fxGroup = new THREE.Group();
  fxGroup.name = 'cueva-prehistorica-fx';
  const objects: SceneObjectEntry[] = [];

  const shell = buildCaveShell(detailLevel);
  worldGroup.add(shell);
  objects.push({ instanceId: 'cueva-roca', name: 'Cueva (roca)', assetType: 'terrain', object: shell, removable: false });

  const outside = buildOutside(detailLevel);
  worldGroup.add(outside);
  objects.push({ instanceId: 'exterior', name: 'Exterior (cañón)', assetType: 'terrain', object: outside, removable: false });

  const fogata = buildFogataPrehistorica({ detailLevel });
  fogata.group.name = 'fogata_central';
  fogata.group.position.set(FIRE_X, floorY(FIRE_X, FIRE_Z), FIRE_Z);
  worldGroup.add(fogata.group);
  objects.push({
    instanceId: 'fogata',
    name: 'Fogata',
    assetId: 'fogata-prehistorica',
    assetType: 'model',
    object: fogata.group,
    rig: fogata.rig,
    removable: true,
  });

  const peltLeft = buildPelt('piel_izquierda', -1.8, 3.1, 1.15, 1.15, 11, 0xa08568);
  const peltRight = buildPelt('piel_derecha', 3.2, 2.5, -1.3, 1.2, 23, 0x9a948a);
  worldGroup.add(peltLeft, peltRight);
  objects.push(
    { instanceId: 'piel-1', name: 'Piel de animal #1', assetType: 'prop', object: peltLeft, removable: true },
    { instanceId: 'piel-2', name: 'Piel de animal #2', assetType: 'prop', object: peltRight, removable: true }
  );

  const remains = buildRemains(detailLevel);
  worldGroup.add(remains);
  objects.push({ instanceId: 'restos', name: 'Huesos y astas', assetType: 'prop', object: remains, removable: true });

  const entranceLight = buildEntranceLight();
  worldGroup.add(entranceLight);
  objects.push({ instanceId: 'luz-entrada', name: 'Luz de la entrada', assetType: 'prop', object: entranceLight, removable: false });

  // --- FX: humo, chispas, polvo en el haz de luz y niebla en la entrada ---
  const dot = makeSoftDotTexture();
  const smoke = makePoints(
    detailSegs(detailLevel, 40, 80, 140),
    (i, rand, out) => {
      out[0] = rand() * Math.PI * 2; // ángulo
      out[1] = rand(); // fase de altura
      out[2] = 0.05 + rand() * 0.2; // radio inicial
      return 1 + (i % 2);
    },
    new THREE.PointsMaterial({ color: 0x6a625c, size: 0.5, map: dot ?? undefined, transparent: true, opacity: 0.07, depthWrite: false }),
    'fx_humo',
    61
  );
  const sparks = makePoints(
    detailSegs(detailLevel, 18, 36, 64),
    (i, rand, out) => {
      out[0] = rand() * Math.PI * 2;
      out[1] = rand();
      out[2] = rand() * 0.25;
      return 1 + (i % 3);
    },
    new THREE.PointsMaterial({ color: 0xffa040, size: 0.05, map: dot ?? undefined, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }),
    'fx_chispas',
    67
  );
  const dust = makePoints(
    detailSegs(detailLevel, 40, 90, 160),
    (i, rand, out) => {
      out[0] = 2.8 + rand() * 4;
      out[1] = 0.2 + rand() * 3.4;
      out[2] = ENTRANCE.z - 2 + rand() * 4;
      return 1 + (i % 2);
    },
    new THREE.PointsMaterial({ color: 0xc4d4ea, size: 0.04, map: dot ?? undefined, transparent: true, opacity: 0.55, depthWrite: false }),
    'fx_polvo',
    71
  );
  const mist = makePoints(
    detailSegs(detailLevel, 10, 18, 28),
    (_i, rand, out) => {
      out[0] = 5.0 + rand() * 4;
      out[1] = 0.3 + rand() * 2.4;
      out[2] = ENTRANCE.z - 1.8 + rand() * 3.6;
      return 1;
    },
    new THREE.PointsMaterial({ color: 0x9fb4cf, size: 2.4, map: dot ?? undefined, transparent: true, opacity: 0.08, depthWrite: false }),
    'fx_niebla_entrada',
    73
  );
  fxGroup.add(smoke.points, sparks.points, dust.points, mist.points);

  const update = (normalizedTime: number, options: Record<string, unknown> = {}) => {
    const t = ((normalizedTime % 1) + 1) % 1;
    const phase = t * Math.PI * 2;

    fogataLlamasAnimation.update(fogata.rig, t, options);

    // El humo y las chispas siguen a la fogata aunque la muevan.
    const fx = fogata.group.position;

    const smokePos = smoke.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < smoke.speeds.length; i++) {
      const a = smoke.base[i * 3];
      const h = (smoke.base[i * 3 + 1] + t * smoke.speeds[i]) % 1;
      const r = smoke.base[i * 3 + 2] + h * 0.9;
      const swirl = a + phase * (i % 2 === 0 ? 1 : -1);
      smokePos.setXYZ(i, fx.x + Math.cos(swirl) * r, fx.y + 0.6 + h * 3.2, fx.z + Math.sin(swirl) * r * 0.7);
    }
    smokePos.needsUpdate = true;

    const sparkPos = sparks.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sparks.speeds.length; i++) {
      const a = sparks.base[i * 3];
      const h = (sparks.base[i * 3 + 1] + t * sparks.speeds[i]) % 1;
      const r = sparks.base[i * 3 + 2] + Math.sin(h * 9 + a) * 0.12;
      sparkPos.setXYZ(i, fx.x + Math.cos(a) * r, fx.y + 0.35 + h * 2.4, fx.z + Math.sin(a) * r);
    }
    sparkPos.needsUpdate = true;

    const dustPos = dust.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dust.speeds.length; i++) {
      const s = dust.speeds[i];
      dustPos.setXYZ(
        i,
        dust.base[i * 3] + Math.sin(phase * s + i) * 0.25,
        dust.base[i * 3 + 1] + Math.sin(phase * s + i * 0.7) * 0.18,
        dust.base[i * 3 + 2] + Math.cos(phase * s + i * 1.3) * 0.25
      );
    }
    dustPos.needsUpdate = true;

    const mistPos = mist.points.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mist.speeds.length; i++) {
      mistPos.setXYZ(
        i,
        mist.base[i * 3] + Math.sin(phase + i) * 0.4,
        mist.base[i * 3 + 1] + Math.sin(phase * 2 + i * 0.5) * 0.12,
        mist.base[i * 3 + 2] + Math.cos(phase + i * 0.9) * 0.4
      );
    }
    mistPos.needsUpdate = true;
  };

  update(0, {});

  return {
    worldGroup,
    fxGroup,
    objects,
    update,
    metadata: {
      id: 'cueva-prehistorica',
      name: 'Cueva Prehistórica',
      description:
        'Cueva low-poly con fogata, pinturas rupestres, estalactitas, pieles, huesos, túnel oscuro y entrada con luz fría.',
      tags: ['prehistoria', 'cueva', 'fuego', 'escenario'],
      recommendedDurationSec: 4,
      hasFx: true,
      defaultCamera: {
        position: [0.2, 1.75, 6.6],
        target: [1.6, 1.25, -3],
        fov: 64,
      },
    },
  };
}

const cuevaPrehistorica: SceneAssetDefinition = {
  id: 'cueva-prehistorica',
  name: 'Cueva Prehistórica',
  description: 'Interior de cueva con fogata, pinturas rupestres, estalactitas y entrada con luz fría y niebla.',
  tags: ['escenario', 'prehistoria', 'cueva'],
  defaultLighting: 'interior',
  defaultDurationSec: 4,
  controls: fogataLlamasAnimation.controls,
  build: buildCuevaPrehistorica,
};

export default cuevaPrehistorica;
