import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4175;
const origin = 'http://' + host + ':' + port;
const basePath = (process.env.ASTRO_BASE_PATH || '/').replace(/\/$/, '') + '/';
const mimeTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const root = resolve('dist');
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || '/', origin).pathname);
    const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.slice(1);
    const candidate = resolve(root, relative || 'index.html');
    if (candidate !== root && !candidate.startsWith(root + sep)) return response.writeHead(400).end('Bad path');
    let filePath = candidate;
    try { const info = await stat(filePath); if (info.isDirectory()) filePath = resolve(filePath, 'index.html'); }
    catch { return response.writeHead(404).end('Not found'); }
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream' });
    response.end(await readFile(filePath));
  } catch (error) { response.writeHead(500).end(error instanceof Error ? error.message : 'Server error'); }
});

let browser;
try {
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(port, host, resolveListen); });
  browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = new URL(basePath + 'taxonomy/', origin).href;
  const response = await page.goto(url, { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200, 'Taxonomy atlas must load');
  await page.locator('#ontology-chart canvas').waitFor({ state: 'attached', timeout: 15000 });
  assert.match(await page.locator('#chart-status').innerText(), /Interactive chart ready/i, 'Apache ECharts must initialise successfully');
  const canvas = await page.locator('#ontology-chart canvas').evaluate(element => ({ width: element.width, height: element.height }));
  assert.ok(canvas.width >= 600 && canvas.height >= 400, 'ECharts canvas must be laid out at usable dimensions');
  const hierarchyPalette = await page.locator('#ontology-data').evaluate(element => {
    const root = JSON.parse(element.textContent || '{}').tree;
    const colours = new Set();
    const complements = new Set();
    const visit = node => {
      if (node.itemStyle?.color) colours.add(node.itemStyle.color);
      if (node.emphasis?.itemStyle?.borderColor) complements.add(node.emphasis.itemStyle.borderColor);
      (node.children || []).forEach(visit);
    };
    visit(root);
    return {
      colours: [...colours],
      complements: [...complements],
      branches: (root.children || []).flatMap(node => [node, ...(node.children || [])]).map(node => ({
        colour: node.itemStyle?.color,
        complement: node.emphasis?.itemStyle?.borderColor,
        hue: node.paletteHue,
        complementaryHue: node.complementaryHue,
      })),
    };
  });
  assert.ok(hierarchyPalette.colours.length >= 8, 'Sunburst must generate a broad range of lineage and depth colours');
  assert.ok(hierarchyPalette.colours.every(colour => /^#[0-9a-f]{6}$/i.test(colour)), 'Every hierarchy segment must have a valid generated colour');
  assert.ok(hierarchyPalette.branches.length >= 6, 'The ontology must expose enough major branches to validate palette diversity');
  assert.ok(new Set(hierarchyPalette.branches.map(branch => branch.colour)).size >= Math.min(6, hierarchyPalette.branches.length), 'Major lineages must receive distinct generated hues');
  assert.ok(hierarchyPalette.branches.every(branch => /^#[0-9a-f]{6}$/i.test(branch.complement || '')), 'Every major lineage must receive a calculated complementary hover colour');
  assert.ok(hierarchyPalette.branches.every(branch => Number.isFinite(branch.hue) && Number.isFinite(branch.complementaryHue)), 'Each lineage must expose its calculated OKLCH hue pair');
  assert.ok(hierarchyPalette.branches.every(branch => Math.abs((((branch.complementaryHue - branch.hue) % 360) + 360) % 360 - 180) < 0.001), 'Hover accents must be calculated at the complementary hue');
  assert.ok(hierarchyPalette.complements.length >= Math.min(6, hierarchyPalette.branches.length), 'Complementary accents must be generated across the hierarchy rather than reused from a fixed swatch list');
  assert.match(await page.locator('#chart-heading').innerText(), /RADIAL HIERARCHY/, 'Taxonomic hierarchy must use the sunburst representation');
  assert.match(await page.locator('#chart-help').innerText(), /select any segment.*species selections reveal the live specimen/i, 'Sunburst interaction guidance must explain entity selection and species specimen reveal');
  assert.ok(await page.locator('#chart-reset').isVisible(), 'The hierarchy and network must expose a reset control');
  assert.equal(await page.locator('#specimen-frame').count(), 1, 'The unified atlas must expose one embedded live specimen viewport');
  assert.equal(await page.locator('#integrated-specimen').isVisible(), true, 'The observation bay must be visible immediately on page load');
  assert.match(await page.locator('#specimen-frame').getAttribute('src'), /specimen\/neon_tetra\/\?embed=1$/, 'The default observation bay must load the Neon Tetra production renderer');
  assert.equal(await page.locator('.specimen-choice.is-active').getAttribute('data-specimen-node'), 'species:neon_tetra', 'The initial specimen must be visibly selected');


  await page.locator('#ontology-search').fill('Neon Tetra');
  const result = page.locator('.search-result').filter({ hasText: 'Neon Tetra' }).first();
  await result.click();
  assert.equal(await page.locator('#selected-name').innerText(), 'Neon Tetra', 'Search result selection must populate the inspector');
  assert.equal(await page.locator('#selected-id').innerText(), 'SPECIES:NEON_TETRA');
  assert.equal(await page.locator('#selected-guild').innerText(), 'meso omnivore', 'Inspector metadata must come from the canonical ontology node');
  assert.equal(await page.locator('#selected-specimen').getAttribute('href'), '#integrated-specimen', 'Species inspector must target the in-page live renderer');
  assert.equal(await page.locator('#integrated-specimen').isVisible(), true, 'Selecting a species must reveal its renderer in the atlas');
  assert.match(await page.locator('#specimen-frame').getAttribute('src'), /specimen\/neon_tetra\/\?embed=1$/, 'Species selection must load the matching minimal renderer');
  const specimenFrame = page.frameLocator('#specimen-frame');
  await specimenFrame.locator('#specimen-stage canvas').waitFor({ state: 'attached', timeout: 20000 });
  await specimenFrame.locator('#specimen-stage[data-viewer-ready="true"]').waitFor({ state: 'attached', timeout: 15000 });
  assert.equal(await specimenFrame.locator('.site-header').isVisible(), false, 'Embedded renderer must hide repeated site navigation');
  assert.equal(await specimenFrame.locator('.specimen-layout').isVisible(), false, 'Embedded renderer must hide the repeated atlas entity profile');

  await page.getByRole('button', { name: /Ecology network/ }).click();
  assert.equal(await page.locator('#relation-filter-wrap').isVisible(), true, 'Relationship filter must appear in network mode');
  assert.match(await page.locator('#chart-heading').innerText(), /DIRECTED INTERACTION NETWORK/);
  assert.match(await page.locator('#chart-help').innerText(), /arrowheads preserve relationship direction/i, 'Network view must explain directed ecological edges');
  const allNetworkStatus = await page.locator('#chart-status').innerText();
  assert.match(allNetworkStatus, /directed edges/i);
  await page.locator('#relation-filter').selectOption('preys-on');
  assert.match(await page.locator('#chart-status').innerText(), /directed edges/i);
  await page.getByRole('button', { name: /Hierarchy/ }).click();
  assert.equal(await page.locator('#relation-filter-wrap').isVisible(), false, 'Relationship filter must be hidden in hierarchy mode');
  await page.locator('#chart-reset').click();
  assert.match(await page.locator('#chart-heading').innerText(), /RADIAL HIERARCHY/, 'Reset must restore the selected hierarchy view');

  await page.locator('.data-index > summary').click();
  const entityIndex = page.locator('[data-index-node]');
  assert.ok(await entityIndex.count() >= 50, 'Textual index must expose every ontology entity');
  await page.locator('[data-index-node="species:neon_tetra"]').click();
  assert.equal(await page.locator('#selected-name').innerText(), 'Neon Tetra', 'Accessible entity index must select the same canonical node');
  assert.equal(await page.locator('.index-grid section:nth-child(2) li').count(), 44, 'Textual relationship index must preserve every directed edge');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  assert.ok(dimensions.scrollWidth <= dimensions.width + 1, 'Atlas must not introduce horizontal page overflow on mobile');
  const mobileCanvas = await page.locator('#ontology-chart canvas').evaluate(element => ({ width: element.width, height: element.height }));
  assert.ok(mobileCanvas.width > 0 && mobileCanvas.height > 0, 'ECharts must resize to the mobile viewport');

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  const noJsResponse = await noJs.goto(url, { waitUntil: 'domcontentloaded' });
  assert.equal(noJsResponse.status(), 200);
  assert.equal(await noJs.locator('[data-index-node^="species:"]').count(), 18, 'All species must remain discoverable in the no-JavaScript ontology index');
  await noJs.locator('.data-index > summary').click();
  assert.ok(await noJs.locator('[data-index-node]').count() >= 50, 'No-JavaScript fallback must preserve the full textual entity index');
  assert.equal(await noJs.locator('.index-grid section:nth-child(2) li').count(), 44, 'No-JavaScript fallback must preserve all directed relationships');
  assert.deepEqual(errors, [], 'Taxonomy atlas must not raise browser runtime errors');
  console.log('ECharts ontology atlas checks passed: sunburst hierarchy, directed ecological graph, relationship filtering, prominent specimen actions, search, inspector metadata, accessible index and mobile resize.');
  await noJs.close();
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
