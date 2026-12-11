import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4173;
const origin = `http://${host}:${port}`;
const appPath = process.env.VITE_BASE_PATH || '/';
const appUrl = new URL(appPath, origin).toString();
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--outDir', 'dist/simulation', '--host', host, '--port', String(port), '--strictPort'],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

let serverOutput = '';
server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null) throw new Error(`Vite preview exited early.\n${serverOutput}`);
    try {
      const response = await fetch(origin);
      if (response.ok) { ready = true; break; }
    } catch { /* server is still starting */ }
    await delay(250);
  }
  if (!ready) throw new Error(`Vite preview did not become ready.\n${serverOutput}`);

  browser = await chromium.launch({
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const failures = [];

  // The production build embeds the GitHub Pages repository prefix in every
  // asset URL. Vite preview serves the same dist directory at its local root,
  // so mirror that prefix locally without changing the generated artefact.
  const basePath = new URL(appPath, origin).pathname;
  const basePrefix = basePath.endsWith('/') ? basePath : `${basePath}/`;
  if (basePrefix !== '/') {
    await page.route(`${origin}/**`, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith(basePrefix)) {
        url.pathname = url.pathname.slice(basePrefix.length - 1) || '/';
        return route.continue({ url: url.toString() });
      }
      return route.continue();
    });
  }

  page.on('pageerror', (error) => failures.push(`Uncaught browser exception: ${error.stack || error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`Browser console error: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url.startsWith(origin)) failures.push(`Failed application request: ${url} (${request.failure()?.errorText || 'unknown'})`);
  });

  await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  try {
    await page.waitForSelector('#root > *', { timeout: 30_000 });
  } catch {
    const diagnostic = await page.evaluate(() => ({
      url: location.href,
      rootHtml: document.querySelector('#root')?.innerHTML.slice(0, 2000) || null,
      scripts: [...document.scripts].map((script) => script.src),
    }));
    throw new Error(`React root did not mount. Browser diagnostics: ${JSON.stringify(diagnostic)}\\n${failures.join('\\n')}\\nVite output:\\n${serverOutput}`);
  }
  await page.waitForFunction(() => document.querySelectorAll('canvas').length > 0, { timeout: 30_000 });
  await page.waitForTimeout(8_000);

  const startupFailure = await page.locator('[role="alert"]').filter({ hasText: 'Aquarium initialisation failed' }).count();
  if (startupFailure > 0) {
    const detail = await page.locator('[role="alert"]').innerText();
    failures.push(`Three.js scene startup failed: ${detail}`);
  }

  const runtime = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll('canvas')];
    return {
      title: document.title,
      canvasCount: canvases.length,
      webglCanvasCount: canvases.filter((canvas) =>
        Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
      ).length,
      rootHasContent: Boolean(document.querySelector('#root')?.firstElementChild),
    };
  });

  if (!runtime.rootHasContent) failures.push('React application did not mount into #root.');
  if (runtime.canvasCount === 0) failures.push('Three.js did not attach a rendering canvas.');
  if (runtime.webglCanvasCount === 0) failures.push('No canvas exposes a working WebGL context.');

  if (failures.length) {
    throw new Error(`Browser runtime smoke test failed:\n- ${failures.join('\n- ')}\n\nVite output:\n${serverOutput}`);
  }

  console.log('Browser runtime smoke test passed:', JSON.stringify(runtime));
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
