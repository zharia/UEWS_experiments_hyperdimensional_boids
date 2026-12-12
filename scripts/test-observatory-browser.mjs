import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4176;
const origin = 'http://' + host + ':' + port;
const basePath = (process.env.ASTRO_BASE_PATH || '/').replace(/\/$/, '') + '/';
const mimeTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const root = resolve('dist');
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || '/', origin).pathname);
    const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.slice(1);
    const candidate = resolve(root, relative || 'index.html');
    if (candidate !== root && !candidate.startsWith(root + sep)) return response.writeHead(400).end('Bad path');
    let filePath = candidate;
    try { if ((await stat(filePath)).isDirectory()) filePath = resolve(filePath, 'index.html'); }
    catch { return response.writeHead(404).end('Not found'); }
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream' });
    response.end(await readFile(filePath));
  } catch (error) { response.writeHead(500).end(error instanceof Error ? error.message : 'Server error'); }
});

let browser;
try {
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(port, host, resolveListen); });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const url = new URL(basePath + 'observatory/', origin).href;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, 'Observatory route must load');
  assert.equal(await page.locator('h1').innerText(), 'A fourth dimension. Not a fourth wall.');
  assert.ok(await page.locator('.lab-brief-label').filter({ hasText: 'Learning objective' }).count(), 'The lab template must expose its learning objective');
  assert.match(await page.locator('.lab-objective').innerText(), /periodic fourth spatial coordinate.*elapsed time/i, 'The Observatory objective must distinguish spatial w from elapsed time');
  assert.match(await page.locator('.lab-model').innerText(), /Source-mapped educational model.*do not alter the live simulation/i, 'The lab must disclose its model classification and independence');
  assert.ok(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: '4D Observatory' }).count());

  const setRange = async (selector, value) => page.locator(selector).evaluate((node, next) => { node.value = String(next); node.dispatchEvent(new Event('input', { bubbles: true })); }, value);
  const w = page.locator('#observatory-w');
  await setRange('#observatory-w', 100);
  assert.match(await page.locator('#observatory-w-value').innerText(), /w = 0\.0 \(≡ 0\)/, 'The period endpoint must wrap to the origin');
  await setRange('#observatory-w', 25);
  assert.match(await page.locator('#observatory-biome').innerText(), /Tropical Reef Crest/, 'The w=25 biome anchor must be identified');

  assert.equal((await page.locator('#metric-dw').innerText()).trim(), '8.0', '96 to 4 must use the shorter toroidal arc');
  assert.equal((await page.locator('#metric-linear-dw').innerText()).trim(), '92.0', 'The comparison must expose naive linear separation');
  assert.equal((await page.locator('#metric-distance').innerText()).trim(), '8.07', 'Weighted distance must follow the canonical metric');
  await setRange('#metric-wa', 0);
  await setRange('#metric-wb', 50);
  assert.equal((await page.locator('#metric-dw').innerText()).trim(), '50.0', 'Antipodal separation must resolve deterministically to 50');

  assert.equal((await page.locator('#slice-result-label').innerText()).trim(), '3D slice radius: 17.89 units');
  await setRange('#slice-offset', 50);
  assert.match(await page.locator('#slice-result-label').innerText(), /No intersection/, 'A slice outside the 4D ball must report no intersection');
  assert.equal(await page.locator('#slice-result').evaluate(node => getComputedStyle(node).display), 'none');
  await setRange('#slice-offset', 10);
  assert.equal(await page.locator('#slice-result').evaluate(node => getComputedStyle(node).display), 'inline');

  await page.setViewportSize({ width: 390, height: 844 });
  const dimensions = await page.locator('.scientific-lab').evaluate(node => ({ width: node.clientWidth, scrollWidth: node.scrollWidth }));
  assert.ok(dimensions.scrollWidth <= dimensions.width + 1, 'Observatory must fit a narrow viewport without horizontal overflow');

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  const noJsResponse = await noJs.goto(url, { waitUntil: 'domcontentloaded' });
  assert.equal(noJsResponse.status(), 200);
  assert.ok(await noJs.getByRole('heading', { name: 'Three clocks. One easily confused symbol.' }).count(), 'Core explanations must remain available without JavaScript');
  assert.equal(await noJs.locator('#observatory-w').getAttribute('value'), '0', 'The static control baseline must be meaningful');
  assert.ok(await noJs.locator('#metric-distance').innerText(), 'Static metric output must remain present');
  assert.ok(await noJs.locator('.lab-boundaries li').count() >= 4, 'Model limitations must remain readable without JavaScript');

  const hydroUrl = new URL(basePath + 'hydrodynamics/', origin).href;
  const hydroResponse = await page.goto(hydroUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(hydroResponse.status(), 200, 'Hydrodynamics laboratory route must load');
  assert.ok(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Hydrodynamics' }).count(), 'Hydrodynamics laboratory must be discoverable from the primary navigation');
  assert.match(await page.locator('.lab-objective').innerText(), /linear, weakly nonlinear and solitary-wave shapes/i);
  assert.match(await page.locator('.lab-model').innerText(), /independent of the live simulation/i);
  const hydroPath = page.locator('#hydro-wave-path');
  const initialWave = await hydroPath.getAttribute('d');
  await page.locator('#hydro-mode').selectOption('linear');
  const linearWave = await hydroPath.getAttribute('d');
  assert.notEqual(linearWave, initialWave, 'Changing wave mode must change the explanatory profile');
  await page.locator('#hydro-mode').selectOption('soliton');
  assert.equal(await page.locator('#hydro-sharpness-control').isVisible(), true, 'Soliton sharpness must be exposed only for soliton mode');
  await setRange('#hydro-amplitude', 2.0);
  const largerWave = await hydroPath.getAttribute('d');
  assert.notEqual(largerWave, linearWave, 'Changing amplitude must update the plotted displacement');
  await setRange('#hydro-wavelength', 20);
  const longerWave = await hydroPath.getAttribute('d');
  assert.notEqual(longerWave, largerWave, 'Changing wavelength must alter the spatial wave profile');
  await setRange('#hydro-speed', 1.1);
  const fasterWave = await hydroPath.getAttribute('d');
  assert.notEqual(fasterWave, longerWave, 'Changing phase speed must alter the snapshot phase');
  await page.setViewportSize({ width: 390, height: 844 });
  const hydroDimensions = await page.locator('.scientific-lab').evaluate(node => ({ width: node.clientWidth, scrollWidth: node.scrollWidth }));
  assert.ok(hydroDimensions.scrollWidth <= hydroDimensions.width + 1, 'Hydrodynamics laboratory must fit a narrow viewport');
  const hydroNoJs = await browser.newPage({ javaScriptEnabled: false });
  const hydroNoJsResponse = await hydroNoJs.goto(hydroUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(hydroNoJsResponse.status(), 200);
  assert.ok(await hydroNoJs.getByRole('heading', { name: 'Light stays put. Water properties follow the isopycnal.' }).count(), 'Hydrodynamics explanation must remain readable without JavaScript');
  assert.ok(await hydroNoJs.getByRole('heading', { name: 'What this laboratory does—and does not—claim.' }).count());
  await hydroNoJs.close();

  const morphUrl = new URL(basePath + 'morphogenesis/', origin).href;
  const morphResponse = await page.goto(morphUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(morphResponse.status(), 200, 'Morphogenesis laboratory route must load');
  assert.ok(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Morphogenesis' }).count(), 'Morphogenesis laboratory must be discoverable from primary navigation');
  assert.match(await page.locator('.lab-objective').innerText(), /Gielis superformula parameters.*golden-angle divergence/i);
  assert.match(await page.locator('.lab-model').innerText(), /independent of the live simulation/i);
  const morphPath = page.locator('#morph-shape-path');
  const fusiformPath = await morphPath.getAttribute('d');
  await page.locator('#morph-preset').selectOption('mobuliform');
  const rayPath = await morphPath.getAttribute('d');
  assert.notEqual(rayPath, fusiformPath, 'Selecting the ray bauplan must change the superformula profile');
  await page.locator('#morph-preset').selectOption('amiiform');
  const discusPath = await morphPath.getAttribute('d');
  assert.notEqual(discusPath, rayPath, 'Selecting the discus bauplan must change the superformula profile');
  await setRange('#morph-n1', 3.4);
  const adjustedPath = await morphPath.getAttribute('d');
  assert.notEqual(adjustedPath, discusPath, 'Changing a Gielis exponent must update the cross-section');
  assert.match(await page.locator('#branching .equation-card .formula').innerText(), /Lₙ₊₁ = Lₙ φ⁻¹.*αᵢ = i\(2π\/φ²\)/);
  const shallowBranches = await page.locator('#branch-geometry').getAttribute('d');
  assert.ok(shallowBranches.includes('Q'), 'Branch paths must retain the source-derived golden-spiral curvature projection');
  await setRange('#branch-depth', 5);
  const deepBranches = await page.locator('#branch-geometry').getAttribute('d');
  assert.notEqual(deepBranches, shallowBranches, 'Branch depth must change the recursive geometry');
  assert.match(await page.locator('#branch-count').innerText(), /Recursive branch segments: [1-9][0-9]+/);
  await page.setViewportSize({ width: 390, height: 844 });
  const morphDimensions = await page.locator('.scientific-lab').evaluate(node => ({ width: node.clientWidth, scrollWidth: node.scrollWidth }));
  assert.ok(morphDimensions.scrollWidth <= morphDimensions.width + 1, 'Morphogenesis laboratory must fit a narrow viewport');
  const morphNoJs = await browser.newPage({ javaScriptEnabled: false });
  const morphNoJsResponse = await morphNoJs.goto(morphUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(morphNoJsResponse.status(), 200);
  assert.ok(await morphNoJs.getByRole('heading', { name: 'One radial rule. Many body plans.' }).count(), 'Morphology explanation must remain readable without JavaScript');
  assert.ok(await morphNoJs.getByRole('heading', { name: 'Growth leaves a geometric signature.' }).count(), 'Branching explanation must remain readable without JavaScript');
  assert.ok((await morphNoJs.locator('#morph-shape-path').getAttribute('d')).startsWith('M'), 'Static cross-section must be present without JavaScript');
  await morphNoJs.close();

  const renderUrl = new URL(basePath + 'rendering/', origin).href;
  const renderResponse = await page.goto(renderUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(renderResponse.status(), 200, 'Rendering laboratory route must load');
  assert.ok(await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Rendering' }).count(), 'Rendering laboratory must be discoverable from primary navigation');
  assert.match(await page.locator('.lab-objective').innerText(), /underwater light transmission.*procedural material structure/i);
  assert.match(await page.locator('.lab-model').innerText(), /independent of the live renderer/i);
  const transmission = page.locator('#render-transmission');
  const initialTransmission = await transmission.innerText();
  await setRange('#render-depth', 0.3);
  const shallowTransmission = await transmission.innerText();
  assert.notEqual(shallowTransmission, initialTransmission, 'Optical depth must change calculated transmission');
  await setRange('#render-extinction', 0.6);
  const highExtinctionTransmission = await transmission.innerText();
  assert.notEqual(highExtinctionTransmission, shallowTransmission, 'Extinction must change calculated transmission');
  const initialShadowBlur = await page.locator('#shadow-blur').getAttribute('stdDeviation');
  await setRange('#shadow-radius', 4.2);
  assert.notEqual(await page.locator('#shadow-blur').getAttribute('stdDeviation'), initialShadowBlur, 'Shadow filter radius must update the conceptual penumbra');
  const initialTerrain = await page.locator('#terrain-profile').getAttribute('d');
  await setRange('#terrain-frequency', 3.1);
  assert.notEqual(await page.locator('#terrain-profile').getAttribute('d'), initialTerrain, 'Terrain frequency must update the explanatory profile');
  await page.setViewportSize({ width: 390, height: 844 });
  const renderDimensions = await page.locator('.scientific-lab').evaluate(node => ({ width: node.clientWidth, scrollWidth: node.scrollWidth }));
  assert.ok(renderDimensions.scrollWidth <= renderDimensions.width + 1, 'Rendering laboratory must fit a narrow viewport');
  const renderNoJs = await browser.newPage({ javaScriptEnabled: false });
  const renderNoJsResponse = await renderNoJs.goto(renderUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(renderNoJsResponse.status(), 200);
  assert.ok(await renderNoJs.getByRole('heading', { name: 'Light loses its argument with depth.' }).count(), 'Optical explanation must remain readable without JavaScript');
  assert.ok(await renderNoJs.getByRole('heading', { name: 'A surface is a field of scales.' }).count(), 'Terrain explanation must remain readable without JavaScript');
  assert.ok((await renderNoJs.locator('#terrain-profile').getAttribute('d')).startsWith('M'), 'Static terrain profile must be present without JavaScript');
  await renderNoJs.close();

  console.log('Scientific laboratory browser checks passed: 4D Observatory, Hydrodynamics, Morphogenesis and Rendering routes; source-mapped parameter response, mobile layout and no-JavaScript content.');
  await noJs.close();
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
