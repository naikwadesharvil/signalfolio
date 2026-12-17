import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else files.push(full);
  }
  return files;
}

async function main() {
  const results = [];
  let failed = false;

  // 1. Check initial entry JS bundle (< 200 KB gzipped) loaded directly by dist/index.html
  const webDistDir = path.join(root, 'apps/web/dist');
  const webDistAssets = path.join(webDistDir, 'assets');
  const indexHtml = await fs.readFile(path.join(webDistDir, 'index.html'), 'utf-8');
  const scriptMatch = indexHtml.match(/<script[^>]+src="\/assets\/([^"]+\.js)"/i);
  const assetFiles = await fs.readdir(webDistAssets);
  const entryJsName = scriptMatch?.[1] ?? assetFiles.find((f) => /^index-.*\.js$/.test(f));
  if (!entryJsName) throw new Error('Missing built apps/web/dist/assets/index-*.js (run pnpm build first)');

  const entryBuf = await fs.readFile(path.join(webDistAssets, entryJsName));
  const entryGzKb = Number((gzipSync(entryBuf).length / 1024).toFixed(2));
  const entryPass = entryGzKb <= 200;
  if (!entryPass) failed = true;
  results.push({ gate: 'web_initial_js_gz_kb', value: entryGzKb, budget: 200, pass: entryPass });

  // 2. Check standalone 3D bundle (< 500 KB gzipped)
  const sceneBundlePath = path.join(root, 'packages/scenes/dist-bundle/sf-scene.js');
  const sceneBuf = await fs.readFile(sceneBundlePath);
  const sceneGzKb = Number((gzipSync(sceneBuf).length / 1024).toFixed(2));
  const scenePass = sceneGzKb <= 500;
  if (!scenePass) failed = true;
  results.push({ gate: 'scene_bundle_gz_kb', value: sceneGzKb, budget: 500, pass: scenePass });

  // 3. Ensure zero external 3D asset files (.glb, .gltf, .obj, .fbx) in packages/scenes or apps/web
  const sourceDirs = [path.join(root, 'packages/scenes/src'), path.join(root, 'apps/web/src')];
  const badAssets = [];
  for (const dir of sourceDirs) {
    const files = await walkFiles(dir);
    for (const f of files) {
      if (/\.(glb|gltf|obj|fbx|usdz)$/i.test(f)) badAssets.push(path.relative(root, f));
    }
  }
  const modelPass = badAssets.length === 0;
  if (!modelPass) failed = true;
  results.push({ gate: 'procedural_only_0_model_files', value: badAssets.length, budget: 0, pass: modelPass });

  console.log(JSON.stringify({ ok: !failed, results }, null, 2));
  if (failed) process.exit(1);
}

await main();
