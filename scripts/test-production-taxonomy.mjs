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
  assert.equal(await page.locator('#specimen-frame').count(), 1, 'Live taxonomy must expose its integrated specimen viewport');
  assert.equal(await page.locator('.entity-panel #integrated-specimen').count(), 1, 'Live specimen must share the selected entity details panel');
  await page.locator('#ontology-search').fill('Neon Tetra');
  await page.locator('.search-result').filter({ hasText: 'Neon Tetra' }).first().click();
  assert.equal(await page.locator('#integrated-specimen').isVisible(), true, 'Selecting Neon Tetra must reveal the integrated renderer');
  const specimenFrame = page.frameLocator('#specimen-frame');
  await specimenFrame.locator('#specimen-stage canvas').waitFor({ state: 'attached', timeout: 30000 });
  await specimenFrame.locator('#specimen-stage[data-viewer-ready="true"]').waitFor({ state: 'attached', timeout: 30000 });
  assert.equal(await specimenFrame.locator('.site-header').isVisible(), false, 'Embedded specimen must hide repeated site navigation');
  assert.equal(await specimenFrame.locator('.specimen-layout').isVisible(), false, 'Embedded specimen must hide repeated ontology details');
  assert.deepEqual(errors, [], 'Live taxonomy and specimen routes must not raise uncaught browser errors');
  console.log('Live production smoke test passed: ECharts taxonomy and integrated Neon Tetra WebGL renderer without duplicate page chrome.');
} finally {
  await browser.close();
}
