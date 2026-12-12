import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.PRODUCTION_BASE_URL || 'https://zharia.github.io/UEWS_experiments_hyperdimensional_boids/';
const taxonomyUrl = new URL('taxonomy/', baseUrl).href;
const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(taxonomyUrl, { waitUntil: 'networkidle', timeout: 60000 });
  assert.equal(response.status(), 200, 'Live taxonomy route must return HTTP 200');
  await page.locator('#ontology-chart canvas').waitFor({ state: 'attached', timeout: 90000 });
  assert.match(await page.locator('#chart-status').innerText(), /Interactive chart ready/i, 'Live Apache ECharts bundle must initialise');
  assert.equal(await page.locator('.specimen-card').count(), 18, 'Live taxonomy must publish all 18 specimen records');
  const specimenLink = page.locator('.specimen-card a[data-specimen-id="neon_tetra"]');
  assert.equal(await specimenLink.getAttribute('href'), new URL('specimen/neon_tetra/', baseUrl).pathname, 'Taxonomy specimen link must resolve under the published Pages base path');
  const specimenResponse = await page.goto(new URL('specimen/neon_tetra/', baseUrl).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  assert.equal(specimenResponse.status(), 200, 'Live Neon Tetra specimen route must return HTTP 200');
  assert.equal((await page.locator('h1').innerText()).trim(), 'Neon Tetra');
  await page.locator('#specimen-stage canvas').waitFor({ state: 'attached', timeout: 30000 });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('#specimen-stage canvas');
    const loading = document.querySelector('#stage-loading');
    const error = document.querySelector('#stage-error');
    return Boolean(canvas && canvas.width > 0 && canvas.height > 0 && !loading && error?.hidden);
  }, null, { timeout: 30000 });
  assert.deepEqual(errors, [], 'Live taxonomy and specimen routes must not raise uncaught browser errors');
  console.log('Live production smoke test passed: ECharts taxonomy, 18 specimen cards, Neon Tetra route and completed WebGL renderer initialisation.');
} finally {
  await browser.close();
}
