import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const basePath = process.env.VITE_BASE_PATH || '/UEWS_experiments_hyperdimensional_boids/crab-lab/';
const productionBase = process.env.PRODUCTION_BASE_URL;
const localOrigin = process.env.CRAB_LAB_PREVIEW_ORIGIN || 'http://127.0.0.1:4173';
const localUrl = new URL('crab-lab/', new URL(basePath.replace(/\/$/, '') + '/', localOrigin)).href;
const targetUrl = productionBase ? new URL('crab-lab/', productionBase).href : localUrl;
let preview;

if (!productionBase) {
  preview = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', 'preview',
    '--config', 'vite.crab-lab.config.ts',
    '--host', '127.0.0.1', '--port', '4173', '--strictPort',
  ], { stdio: 'inherit', env: { ...process.env, VITE_BUILD_OUT_DIR: 'dist/crab-lab' } });
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (preview.exitCode !== null) throw new Error('Vite preview exited before becoming ready');
    try {
      const response = await fetch(localUrl);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, 'Crab laboratory preview did not become reachable');
}

const browser = await chromium.launch({
  headless: true,
  args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack || error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push('console: ' + message.text());
  });
  const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  assert.equal(response?.status(), 200, 'Crab laboratory route must return HTTP 200');
  await page.locator('#root .lab-shell').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('.viewport-panel canvas').waitFor({ state: 'attached', timeout: 45000 });
  await page.waitForFunction(() => {
    const label = document.querySelector('.viewport-foot')?.textContent || '';
    return label.includes('Selected chain:') && !label.includes('initialising');
  }, null, { timeout: 45000 });
  const canvas = page.locator('.viewport-panel canvas');
  const dimensions = await canvas.evaluate(node => ({ width: node.width, height: node.height }));
  assert.ok(dimensions.width > 0 && dimensions.height > 0, 'WebGL canvas must have non-zero drawing dimensions');
  assert.match(await page.locator('.live-state').innerText(), /RAPIER PHYSICS/i);
  assert.equal(await page.locator('.run-button').count(), 1, 'Simulation controls must be mounted');
  await page.locator('.run-button').click();
  await page.waitForTimeout(1200);
  assert.deepEqual(errors, [], 'Crab laboratory must initialise without uncaught browser or console errors');
  console.log(JSON.stringify({
    targetUrl,
    title: await page.title(),
    canvas: dimensions,
    selectedChain: (await page.locator('.viewport-foot').innerText()).trim(),
    rapierStatus: (await page.locator('.live-state').innerText()).trim(),
    browserErrors: errors.length,
  }, null, 2));
} finally {
  await browser.close();
  if (preview && preview.exitCode === null) preview.kill('SIGTERM');
}
