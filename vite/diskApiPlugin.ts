import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const DEFAULT_PROJECTS_DATA = {
  projects: [
    {
      id: 'prehistoria-demo',
      name: 'Prehistoria Demo',
      description:
        'Proyecto inicial listo para probar flujo completo: Tigre Dientes de Sable (Smilodon) con IK analítica y escena de Bosque Nevando con separación worldGroup / fxGroup.',
      createdAt: '2026-12-12T00:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
      assets: [
        {
          id: 'smilodon',
          type: 'model',
          name: 'Smilodon (Dientes de Sable)',
          notes: 'Modelo low-poly con IK delantera/trasera, mandíbula articulada y animación de acecho.',
        },
        {
          id: 'smilodon-stalk',
          type: 'animation',
          name: 'Acecho Felino (Smilodon Stalk)',
          notes: 'Respiración tensa, compresión trasera, gruñido, latigazo de cola e impulso opcional.',
        },
        {
          id: 'snowy-forest',
          type: 'scene',
          name: 'Bosque Nevando Low-Poly',
          notes: 'Terreno, pinos facetados, rocas y Smilodon en worldGroup; nieve 3D en fxGroup.',
        },
      ],
    },
  ],
};

function sanitizeId(raw: string): string | null {
  if (!raw || raw.includes('..') || raw.includes('/') || raw.includes('\\')) {
    return null;
  }
  const cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

function readRequestBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data, null, 2));
}

export function diskApiPlugin(rootDir: string = process.cwd()): Plugin {
  const dataDir = path.join(rootDir, 'data');
  const scenesDir = path.join(dataDir, 'scenes');
  const animationsDir = path.join(dataDir, 'animations');
  const theatreDir = path.join(dataDir, 'theatre');
  const exportsDir = path.join(rootDir, 'exports');
  const projectsFile = path.join(dataDir, 'projects.json');

  const ensureDirectories = () => {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(scenesDir, { recursive: true });
    fs.mkdirSync(animationsDir, { recursive: true });
    fs.mkdirSync(theatreDir, { recursive: true });
    fs.mkdirSync(exportsDir, { recursive: true });
    if (!fs.existsSync(projectsFile)) {
      fs.writeFileSync(projectsFile, JSON.stringify(DEFAULT_PROJECTS_DATA, null, 2), 'utf-8');
    }
  };

  return {
    name: 'estudio-disk-api',
    configureServer(server) {
      ensureDirectories();

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        const urlPath = rawUrl.split('?')[0];
        if (!urlPath.startsWith('/api/')) {
          return next();
        }

        ensureDirectories();
        const method = (req.method ?? 'GET').toUpperCase();

        try {
          // /api/projects
          if (urlPath === '/api/projects') {
            if (method === 'GET') {
              const content = fs.readFileSync(projectsFile, 'utf-8');
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(content);
              return;
            }
            if (method === 'POST') {
              const body = (await readRequestBody(req)).toString('utf-8');
              const parsed = JSON.parse(body);
              fs.writeFileSync(projectsFile, JSON.stringify(parsed, null, 2), 'utf-8');
              sendJson(res, 200, { ok: true, path: 'data/projects.json' });
              return;
            }
          }

          // /api/scenes
          if (urlPath === '/api/scenes' && method === 'GET') {
            const files = fs
              .readdirSync(scenesDir)
              .filter((f) => f.endsWith('.json'))
              .map((f) => f.replace(/\.json$/, ''));
            sendJson(res, 200, { scenes: files });
            return;
          }

          // /api/scenes/:id
          if (urlPath.startsWith('/api/scenes/')) {
            const id = sanitizeId(decodeURIComponent(urlPath.slice('/api/scenes/'.length)));
            if (!id) {
              sendJson(res, 400, { error: 'ID de escena inválido' });
              return;
            }
            const filePath = path.join(scenesDir, `${id}.json`);
            if (method === 'GET') {
              if (!fs.existsSync(filePath)) {
                sendJson(res, 404, { error: 'Escena no encontrada', id });
                return;
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(fs.readFileSync(filePath, 'utf-8'));
              return;
            }
            if (method === 'POST') {
              const body = (await readRequestBody(req)).toString('utf-8');
              const parsed = JSON.parse(body);
              fs.writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf-8');
              sendJson(res, 200, { ok: true, id, path: `data/scenes/${id}.json` });
              return;
            }
          }

          // /api/animations/:id
          if (urlPath.startsWith('/api/animations/')) {
            const id = sanitizeId(decodeURIComponent(urlPath.slice('/api/animations/'.length)));
            if (!id) {
              sendJson(res, 400, { error: 'ID de animación inválido' });
              return;
            }
            const filePath = path.join(animationsDir, `${id}.json`);
            if (method === 'GET') {
              if (!fs.existsSync(filePath)) {
                sendJson(res, 404, { error: 'Clip de keyframes no encontrado', id });
                return;
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(fs.readFileSync(filePath, 'utf-8'));
              return;
            }
            if (method === 'POST') {
              const body = (await readRequestBody(req)).toString('utf-8');
              const parsed = JSON.parse(body);
              fs.writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf-8');
              sendJson(res, 200, { ok: true, id, path: `data/animations/${id}.json` });
              return;
            }
          }

          // /api/theatre-state/:id
          if (urlPath.startsWith('/api/theatre-state/')) {
            const id = sanitizeId(decodeURIComponent(urlPath.slice('/api/theatre-state/'.length)));
            if (!id) {
              sendJson(res, 400, { error: 'ID de estado Theatre.js inválido' });
              return;
            }
            const filePath = path.join(theatreDir, `${id}.json`);
            if (method === 'GET') {
              if (!fs.existsSync(filePath)) {
                sendJson(res, 404, { error: 'Estado de Theatre.js no encontrado', id });
                return;
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(fs.readFileSync(filePath, 'utf-8'));
              return;
            }
            if (method === 'POST') {
              const body = (await readRequestBody(req)).toString('utf-8');
              const parsed = JSON.parse(body);
              fs.writeFileSync(filePath, JSON.stringify(parsed, null, 2), 'utf-8');
              sendJson(res, 200, { ok: true, id, path: `data/theatre/${id}.json` });
              return;
            }
          }

          // /api/exports
          if (urlPath === '/api/exports') {
            if (method === 'GET') {
              const files = fs
                .readdirSync(exportsDir)
                .filter((f) => f !== '.gitkeep')
                .map((f) => {
                  const stat = fs.statSync(path.join(exportsDir, f));
                  return { filename: f, size: stat.size, updatedAt: stat.mtime.toISOString() };
                });
              sendJson(res, 200, { exports: files });
              return;
            }
            if (method === 'POST') {
              const contentType = req.headers['content-type'] ?? '';
              const headerFilename = req.headers['x-filename'];
              let filename: string | null = null;
              let fileBuffer: Buffer;

              if (contentType.includes('application/json')) {
                const raw = (await readRequestBody(req)).toString('utf-8');
                const payload = JSON.parse(raw) as { filename?: string; dataBase64?: string };
                filename = sanitizeId(payload.filename ?? '');
                if (!filename || typeof payload.dataBase64 !== 'string') {
                  sendJson(res, 400, { error: 'Se requiere filename válido y dataBase64' });
                  return;
                }
                const cleanBase64 = payload.dataBase64.replace(/^data:[^;]+;base64,/, '');
                fileBuffer = Buffer.from(cleanBase64, 'base64');
              } else {
                const rawName = Array.isArray(headerFilename) ? headerFilename[0] : headerFilename ?? '';
                filename = sanitizeId(rawName);
                if (!filename) {
                  sendJson(res, 400, { error: 'Header x-filename requerido y válido' });
                  return;
                }
                fileBuffer = await readRequestBody(req);
              }

              const outPath = path.join(exportsDir, filename);
              fs.writeFileSync(outPath, fileBuffer);
              sendJson(res, 200, {
                ok: true,
                filename,
                path: `exports/${filename}`,
                size: fileBuffer.length,
              });
              return;
            }
          }

          sendJson(res, 404, { error: 'Endpoint no encontrado', url: urlPath });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          sendJson(res, 500, { error: message });
        }
      });
    },
  };
}
