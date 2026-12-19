import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { chromium } from 'playwright';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(REPO_ROOT, 'data');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const EXPORTS_DIR = path.join(REPO_ROOT, 'exports');
const ASSETS_DIR = path.join(REPO_ROOT, 'src', 'assets');
const VITE_PORT = Number(process.env.ESTUDIO_VITE_PORT || 5173);
const VITE_URL = `http://localhost:${VITE_PORT}`;

let spawnedViteProcess = null;
let sharedBrowser = null;

function slugify(text) {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `project-${Date.now()}`
  );
}

function scanAssetFiles() {
  const categories = ['models', 'animations', 'scenes'];
  const result = { models: [], animations: [], scenes: [] };

  for (const cat of categories) {
    const dir = path.join(ASSETS_DIR, cat);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.ts'));
    for (const file of files) {
      const fullPath = path.join(dir, file);
      const source = fs.readFileSync(fullPath, 'utf-8');
      const idMatch = source.match(/id\s*:\s*['"`]([^'"`]+)['"`]/);
      const nameMatch = source.match(/name\s*:\s*['"`]([^'"`]+)['"`]/);
      const descMatch = source.match(/description\s*:\s*['"`]([^'"`]+)['"`]/);
      result[cat].push({
        id: idMatch ? idMatch[1] : file.replace(/\.ts$/, ''),
        name: nameMatch ? nameMatch[1] : file.replace(/\.ts$/, ''),
        description: descMatch ? descMatch[1] : '',
        file: path.relative(REPO_ROOT, fullPath).replace(/\\/g, '/'),
      });
    }
  }
  return result;
}

function readProjectsManifest() {
  if (!fs.existsSync(PROJECTS_FILE)) {
    return { projects: [] };
  }
  return JSON.parse(fs.readFileSync(PROJECTS_FILE, 'utf-8'));
}

async function isViteUp() {
  try {
    const res = await fetch(`${VITE_URL}/api/projects`);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureViteServer() {
  if (await isViteUp()) return VITE_URL;

  if (!spawnedViteProcess) {
    const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    console.error(`[MCP] Starting local Vite server at ${VITE_URL}...`);
    spawnedViteProcess = spawn(process.execPath, [viteBin, '--port', String(VITE_PORT), '--strictPort'], {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    spawnedViteProcess.stdout?.on('data', (d) => console.error(`[vite] ${d.toString().trimEnd()}`));
    spawnedViteProcess.stderr?.on('data', (d) => console.error(`[vite:err] ${d.toString().trimEnd()}`));
    spawnedViteProcess.on('exit', () => {
      spawnedViteProcess = null;
    });
  }

  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (await isViteUp()) return VITE_URL;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Vite server did not respond at ${VITE_URL} within 25s`);
}

async function getBrowser() {
  if (sharedBrowser && sharedBrowser.isConnected()) return sharedBrowser;
  sharedBrowser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });
  return sharedBrowser;
}

async function openStudioPage(kind, id) {
  const baseUrl = await ensureViteServer();
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const url = `${baseUrl}/?mode=studio&type=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => Boolean(window.__STUDIO_API__ && window.__STUDIO_API__.ready),
    null,
    { timeout: 25_000 }
  );
  // Wait a brief moment for first target load & exportAsset hook attachment
  await page.waitForTimeout(450);
  return page;
}

function getCameraPreset(preset) {
  switch (preset) {
    case 'front':
      return { position: [0, 1.1, 3.8], target: [0, 0.7, 0], fov: 42 };
    case 'side':
      return { position: [3.8, 1.2, 0], target: [0, 0.7, 0], fov: 42 };
    case 'top':
      return { position: [0.01, 4.8, 0.6], target: [0, 0.4, 0], fov: 45 };
    case 'three-quarter':
    default:
      return { position: [2.7, 1.6, 3.1], target: [0, 0.7, 0], fov: 42 };
  }
}

async function cleanup() {
  if (sharedBrowser) {
    try {
      await sharedBrowser.close();
    } catch {
      // ignore
    }
    sharedBrowser = null;
  }
  if (spawnedViteProcess) {
    try {
      spawnedViteProcess.kill();
    } catch {
      // ignore
    }
    spawnedViteProcess = null;
  }
}

process.on('SIGINT', () => void cleanup().finally(() => process.exit(0)));
process.on('SIGTERM', () => void cleanup().finally(() => process.exit(0)));
process.on('exit', () => {
  if (spawnedViteProcess) {
    try {
      spawnedViteProcess.kill();
    } catch {
      // ignore
    }
  }
});

const server = new McpServer({
  name: 'estudio-3d-lowpoly',
  version: '1.0.0',
});

// 1. list_projects_and_assets
server.tool(
  'list_projects_and_assets',
  'Devuelve el manifiesto de proyectos (data/projects.json) y la lista de modelos, animaciones y escenarios registrados en src/assets/.',
  {},
  async () => {
    const manifest = readProjectsManifest();
    const assets = scanAssetFiles();
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ projects: manifest.projects ?? [], registeredAssets: assets }, null, 2),
        },
      ],
    };
  }
);

// 2. create_project
server.tool(
  'create_project',
  'Crea un proyecto nuevo en data/projects.json.',
  {
    name: z.string().min(1).describe('Nombre visible del proyecto'),
    description: z.string().optional().default('').describe('Descripción del proyecto'),
    id: z.string().optional().describe('ID opcional tipo slug'),
  },
  async ({ name, description, id }) => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const manifest = readProjectsManifest();
    const projects = Array.isArray(manifest.projects) ? manifest.projects : [];
    let finalId = id ? slugify(id) : slugify(name);
    if (projects.some((p) => p.id === finalId)) {
      finalId = `${finalId}-${Date.now().toString().slice(-4)}`;
    }
    const now = new Date().toISOString();
    const newProject = {
      id: finalId,
      name,
      description,
      createdAt: now,
      updatedAt: now,
      assets: [],
    };
    projects.unshift(newProject);
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify({ projects }, null, 2), 'utf-8');
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ ok: true, project: newProject }, null, 2),
        },
      ],
    };
  }
);

// 3. validate_asset
server.tool(
  'validate_asset',
  'Valida el asset: registro y export default, separación worldGroup/fxGroup y compatibilidad .glb. Reporta como información (sin bloquear) el conteo de triángulos por nivel, si detailLevel cambia la geometría y si los materiales son facetados.',
  {
    id: z.string().min(1).describe('ID del modelo, animación o escenario (ej. smilodon, snowy-forest)'),
    kind: z.enum(['model', 'animation', 'scene']).default('model').describe('Tipo de asset'),
  },
  async ({ id, kind }) => {
    const assets = scanAssetFiles();
    const bucket = kind === 'model' ? assets.models : kind === 'animation' ? assets.animations : assets.scenes;
    const entry = bucket.find((a) => a.id === id);

    const staticChecks = {
      foundInRegistry: Boolean(entry),
      file: entry?.file ?? null,
      hasDefaultExport: false,
      mentionsDetailLevel: false,
      mentionsFlatShading: false,
    };

    if (entry) {
      const src = fs.readFileSync(path.join(REPO_ROOT, entry.file), 'utf-8');
      staticChecks.hasDefaultExport = /export\s+default\s+/.test(src);
      staticChecks.mentionsDetailLevel = /detailLevel/.test(src);
      staticChecks.mentionsFlatShading = /flatShading\s*:\s*true/.test(src);
    }

    let runtimeReport = null;
    let page = null;
    try {
      page = await openStudioPage(kind, id);
      runtimeReport = await page.evaluate(
        ({ assetKind, assetId }) => window.__STUDIO_API__.inspectAsset(assetKind, assetId),
        { assetKind: kind, assetId: id }
      );
    } finally {
      if (page) await page.close();
    }

    const ok = Boolean(
      staticChecks.foundInRegistry &&
        staticChecks.hasDefaultExport &&
        runtimeReport &&
        runtimeReport.ok
    );

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ ok, id, kind, staticChecks, runtimeReport }, null, 2),
        },
      ],
    };
  }
);

// 4. render_preview
server.tool(
  'render_preview',
  'Abre el asset o escenario en Playwright headless en un ángulo de cámara y frame (0..1) y devuelve una captura PNG en base64.',
  {
    id: z.string().min(1).describe('ID del asset o escenario'),
    kind: z.enum(['model', 'animation', 'scene']).default('model'),
    frame: z.number().min(0).max(1).default(0).describe('Tiempo normalizado [0..1]'),
    detailLevel: z.enum(['ultra-low', 'low', 'medium']).default('low'),
    lighting: z
      .enum(['dark-studio', 'sunset', 'day', 'chroma-green', 'chroma-blue', 'transparent'])
      .optional(),
    cameraPreset: z.enum(['three-quarter', 'front', 'side', 'top']).optional(),
    cameraPosition: z.tuple([z.number(), z.number(), z.number()]).optional(),
    cameraTarget: z.tuple([z.number(), z.number(), z.number()]).optional(),
    fov: z.number().min(18).max(85).optional(),
  },
  async ({
    id,
    kind,
    frame,
    detailLevel,
    lighting,
    cameraPreset,
    cameraPosition,
    cameraTarget,
    fov,
  }) => {
    let page = null;
    try {
      page = await openStudioPage(kind, id);

      const cam = cameraPreset ? getCameraPreset(cameraPreset) : null;
      const pos = cameraPosition ?? cam?.position;
      const target = cameraTarget ?? cam?.target;
      const finalFov = fov ?? cam?.fov;

      const telemetry = await page.evaluate(
        ({ lvl, f, light, p, t, fv }) => {
          const api = window.__STUDIO_API__;
          api.setDetailLevel(lvl);
          if (light) api.setLighting(light);
          if (p && t) api.setCamera(p, t, fv);
          api.setFrame(f);
          return api.getTelemetry();
        },
        {
          lvl: detailLevel,
          f: frame,
          light: lighting ?? null,
          p: pos ?? null,
          t: target ?? null,
          fv: finalFov ?? null,
        }
      );

      await page.waitForTimeout(120);
      const canvas = page.locator('canvas').first();
      const pngBuffer = await canvas.screenshot({ type: 'png' });

      return {
        content: [
          {
            type: 'image',
            data: pngBuffer.toString('base64'),
            mimeType: 'image/png',
          },
          {
            type: 'text',
            text: JSON.stringify({ id, kind, frame, detailLevel, telemetry }, null, 2),
          },
        ],
      };
    } finally {
      if (page) await page.close();
    }
  }
);

// 5. export_asset
server.tool(
  'export_asset',
  'Ejecuta una exportación headless (.glb, png-sequence o fx-pass) y guarda el archivo resultante en exports/.',
  {
    id: z.string().min(1).describe('ID del asset o escenario'),
    kind: z.enum(['model', 'animation', 'scene']).default('model'),
    format: z.enum(['glb', 'png-sequence', 'fx-pass']).default('glb'),
    detailLevel: z.enum(['ultra-low', 'low', 'medium']).default('low'),
    fps: z.number().int().min(12).max(60).default(24),
    durationSec: z.number().min(0.2).max(15).default(2.0),
    resolution: z.enum(['720p', '1080p']).default('720p'),
    holdout: z.boolean().default(true),
  },
  async ({ id, kind, format, detailLevel, fps, durationSec, resolution, holdout }) => {
    fs.mkdirSync(EXPORTS_DIR, { recursive: true });
    let page = null;
    try {
      page = await openStudioPage(kind, id);
      await page.waitForFunction(() => typeof window.__STUDIO_API__?.exportAsset === 'function', null, {
        timeout: 15_000,
      });

      const result = await page.evaluate(
        async ({ lvl, fmt, f, dur, res, hd }) => {
          const api = window.__STUDIO_API__;
          api.setDetailLevel(lvl);
          return await api.exportAsset({
            format: fmt,
            fps: f,
            durationSec: dur,
            resolution: res,
            holdout: hd,
            aspectRatio: '16:9',
          });
        },
        {
          lvl: detailLevel,
          fmt: format,
          f: fps,
          dur: durationSec,
          res: resolution,
          hd: holdout,
        }
      );

      const safeName = result.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
      const outPath = path.join(EXPORTS_DIR, safeName);
      const buf = Buffer.from(result.dataBase64, 'base64');
      fs.writeFileSync(outPath, buf);

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: true,
                filename: safeName,
                path: `exports/${safeName}`,
                sizeBytes: buf.length,
                mimeType: result.mimeType,
              },
              null,
              2
            ),
          },
        ],
      };
    } finally {
      if (page) await page.close();
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[MCP] Estudio 3D Low-Poly MCP Server ready on stdio');
