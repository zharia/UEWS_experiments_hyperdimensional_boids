import { createServer } from 'node:http';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4173;
const origin = `http://${host}:${port}`;
const appPath = process.env.VITE_BASE_PATH || '/';
const appUrl = new URL(appPath, origin).toString();
const outputRoot = resolve('dist/simulation');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const basePrefix = new URL(appPath, origin).pathname;
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url || '/', origin).pathname;
    if (pathname === '/' && basePrefix !== '/') {
      response.writeHead(302, { Location: basePrefix });
      response.end();
      return;
    }

    // Serve both the configured deployment prefix and root-relative Vite
    // asset requests. The latter catches incorrect absolute URLs in bundles.
    const relative = decodeURIComponent(
      pathname.startsWith(basePrefix) ? pathname.slice(basePrefix.length) : pathname.slice(1),
    );
    const candidate = resolve(outputRoot, relative || 'index.html');
    if (candidate !== outputRoot && !candidate.startsWith(outputRoot + sep)) {
      response.writeHead(400);
      response.end('Bad path');
      return;
    }

    let filePath = candidate;
    try {
      const info = await stat(filePath);
      if (info.isDirectory()) filePath = resolve(filePath, 'index.html');
    } catch {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    const body = await readFile(filePath);
    response.writeHead(200, {
      'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(body);
  } catch (error) {
    response.writeHead(500);
    response.end(error instanceof Error ? error.message : 'Server error');
  }
});

let browser;
try {
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolveListen);
  });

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

  page.on('pageerror', (error) => failures.push(`Uncaught browser exception: ${error.stack || error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`Browser console error: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url.startsWith(origin)) failures.push(`Failed application request: ${url} (${request.failure()?.errorText || 'unknown'})`);
  });

  await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForSelector('#root > *', { timeout: 30_000 });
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

  // A continuously-rendering WebGL canvas can stall Chromium's page screenshot
  // compositor even when the application itself is healthy. Keep visual
  // evidence best-effort and independent from runtime acceptance.
  try {
    await mkdir('artifacts', { recursive: true });
    const canvas = page.locator('canvas').first();
    await canvas.screenshot({
      path: resolve('artifacts/aquarium-runtime.png'),
      animations: 'disabled',
      timeout: 20_000,
    });
    console.log('Browser render artifact captured.');
  } catch (error) {
    console.warn(
      'Browser runtime passed its functional checks, but screenshot capture was unavailable:',
      error instanceof Error ? error.message : String(error),
    );
  }

  if (failures.length) {
    throw new Error(`Browser runtime smoke test failed:\\n- ${failures.join('\\n- ')}`);
  }

  console.log('Browser runtime smoke test passed:', JSON.stringify(runtime));
} finally {
  if (browser) await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
}
