import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

async function main() {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [path.join(__dirname, 'index.mjs')],
    env: { ...process.env, ESTUDIO_VITE_PORT: '5185' },
  });

  const client = new Client({ name: 'estudio-e2e-test', version: '1.0.0' });
  await client.connect(transport);

  try {
    // 1. list_projects_and_assets
    const listRes = await client.callTool({
      name: 'list_projects_and_assets',
      arguments: {},
    });
    const listData = JSON.parse(listRes.content[0].text);
    assert.ok(listData.projects.some((p) => p.id === 'prehistoria-demo'), 'Prehistoria Demo missing');
    assert.ok(
      listData.registeredAssets.models.some((m) => m.id === 'smilodon'),
      'smilodon model missing'
    );
    assert.ok(
      listData.registeredAssets.scenes.some((s) => s.id === 'snowy-forest'),
      'snowy-forest scene missing'
    );
    console.log('[E2E] 1. list_projects_and_assets OK');

    // 2. validate_asset on smilodon & snowy-forest
    const valSmilodon = await client.callTool({
      name: 'validate_asset',
      arguments: { id: 'smilodon', kind: 'model' },
    });
    const valSmilodonData = JSON.parse(valSmilodon.content[0].text);
    assert.equal(valSmilodonData.ok, true, `smilodon validation failed: ${valSmilodon.content[0].text}`);
    console.log('[E2E] 2a. validate_asset(smilodon) OK:', valSmilodonData.runtimeReport.trianglesByLevel);

    const valScene = await client.callTool({
      name: 'validate_asset',
      arguments: { id: 'snowy-forest', kind: 'scene' },
    });
    const valSceneData = JSON.parse(valScene.content[0].text);
    assert.equal(valSceneData.ok, true, `snowy-forest validation failed: ${valScene.content[0].text}`);
    assert.equal(valSceneData.runtimeReport.hasFxGroup, true, 'snowy-forest must have fxGroup');
    assert.equal(valSceneData.runtimeReport.hasParticlesInWorld, false, 'worldGroup must not have particles');
    console.log('[E2E] 2b. validate_asset(snowy-forest) OK:', valSceneData.runtimeReport.trianglesByLevel);

    // 3. render_preview on smilodon
    const previewRes = await client.callTool({
      name: 'render_preview',
      arguments: {
        id: 'smilodon',
        kind: 'model',
        frame: 0.35,
        detailLevel: 'low',
        cameraPreset: 'three-quarter',
      },
    });
    const imgBlock = previewRes.content.find((c) => c.type === 'image');
    assert.ok(imgBlock && imgBlock.data.length > 1000, 'render_preview PNG image is empty');
    console.log('[E2E] 3. render_preview(smilodon) OK: PNG base64 bytes =', imgBlock.data.length);

    // 4. export_asset (.glb on smilodon)
    const expRes = await client.callTool({
      name: 'export_asset',
      arguments: {
        id: 'smilodon',
        kind: 'model',
        format: 'glb',
        detailLevel: 'low',
        fps: 24,
        durationSec: 1.0,
      },
    });
    const expData = JSON.parse(expRes.content[0].text);
    assert.equal(expData.ok, true);
    const outFile = path.join(REPO_ROOT, expData.path);
    assert.ok(fs.existsSync(outFile), `Expected exported file at ${outFile}`);
    const stat = fs.statSync(outFile);
    assert.ok(stat.size > 1000, 'Exported GLB file too small');
    console.log('[E2E] 4. export_asset(smilodon.glb) OK:', expData.path, stat.size, 'bytes');
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exit(1);
});
