import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4175;
const origin = 'http://' + host + ':' + port;
const basePath = (process.env.ASTRO_BASE_PATH || '/').replace(/\/$/, '') + '/';
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const root = resolve('dist');
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || '/', origin).pathname);
    const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.slice(1);
    const candidate = resolve(root, relative || 'index.html');
    if (candidate !== root && !candidate.startsWith(root + sep)) {
      response.writeHead(400).end('Bad path');
      return;
    }
    let filePath = candidate;
    try {
      const info = await stat(filePath);
      if (info.isDirectory()) filePath = resolve(filePath, 'index.html');
    } catch {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] || 'application/octet-stream' });
    response.end(await readFile(filePath));
  } catch (error) {
    response.writeHead(500).end(error instanceof Error ? error.message : 'Server error');
  }
});

let browser;
try {
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolveListen);
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const catalogueUrl = new URL(basePath + 'taxonomy/', origin).href;
  const response = await page.goto(catalogueUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, 'Taxonomy route must load');

  const cards = page.locator('#organism-results .organism-card');
  const total = await cards.count();
  assert.ok(total > 0, 'The source ontology must populate organism entries');
  assert.equal(await page.locator('#organism-results .organism-card:visible').count(), total, 'All entries must be visible before filtering');

  const first = cards.first();
  const commonName = (await first.locator('summary strong').innerText()).trim();
  const identifier = (await first.locator('summary code').innerText()).trim();
  const search = page.locator('#organism-search');
  await page.getByLabel('Search by common name, scientific name, alias or ontology ID').focus();
  await page.keyboard.type(commonName);
  assert.equal(await first.isVisible(), true, 'Keyboard-driven common-name search must retain the matching entry');
  await search.fill(identifier);
  assert.equal(await first.isVisible(), true, 'Stable ontology ID must be searchable');

  await search.fill('');
  const guildFilters = page.locator('[data-catalogue-filter="guild"]');
  const guildCount = await guildFilters.count();
  assert.ok(guildCount > 0, 'Trophic guild filters must be derived from organism entries');
  const firstGuild = guildFilters.nth(0);
  const firstGuildValue = await firstGuild.getAttribute('value');
  await firstGuild.focus();
  await page.keyboard.press('Space');
  assert.equal(await firstGuild.isChecked(), true, 'Filter checkboxes must be keyboard operable');
  let visible = page.locator('#organism-results .organism-card:visible');
  assert.ok(await visible.count() > 0, 'A source-backed guild filter must return entries');
  assert.equal(await visible.evaluateAll((items, expected) => items.every(item => item.dataset.guild === expected), firstGuildValue), true);

  const selectedGuilds = [firstGuildValue];
  if (guildCount > 1) {
    const secondGuild = guildFilters.nth(1);
    selectedGuilds.push(await secondGuild.getAttribute('value'));
    await secondGuild.check();
    visible = page.locator('#organism-results .organism-card:visible');
    assert.ok(await visible.count() > 0, 'Multiple values within one dimension must combine with OR');
    assert.equal(await visible.evaluateAll((items, values) => items.every(item => values.includes(item.dataset.guild)), selectedGuilds), true);
  }

  const firstVisible = visible.first();
  const habitatValues = (await firstVisible.getAttribute('data-habitat')).split(/\s+/).filter(Boolean);
  assert.ok(habitatValues.length > 0, 'The selected organism must expose source habitat data');
  const habitatValue = habitatValues[0];
  await page.locator('[data-catalogue-filter="habitat"]').evaluateAll((inputs, value) => {
    const target = inputs.find(input => input.value === value);
    if (!target) throw new Error('No checkbox for source habitat ' + value);
    target.checked = true;
    target.dispatchEvent(new Event('change', { bubbles: true }));
  }, habitatValue);
  visible = page.locator('#organism-results .organism-card:visible');
  assert.ok(await visible.count() > 0, 'Cross-dimensional AND filtering must retain matching entries');
  assert.equal(await visible.evaluateAll((items, expected) => items.every(item => item.dataset.habitat.split(/\s+/).includes(expected)), habitatValue), true);

  await search.fill('no-such-organism-should-match');
  assert.equal(await page.locator('#organism-results .organism-card:visible').count(), 0, 'Unmatched query must hide every entry');
  assert.equal(await page.locator('#organism-no-results').isVisible(), true, 'No-results state must be announced');
  await page.locator('#organism-reset').click();
  assert.equal(await page.locator('#organism-results .organism-card:visible').count(), total, 'Reset must clear query and every filter');

  await cards.first().locator('summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await cards.first().locator('.organism-detail').isVisible(), true, 'Organism detail must expand by keyboard');
  assert.ok(await cards.first().locator('.organism-lineage li').count() > 0, 'Detail must expose the source hierarchy');

  await page.setViewportSize({ width: 390, height: 844 });
  const catalogueDimensions = await page.locator('.organism-catalogue').evaluate(element => ({ width: element.clientWidth, scrollWidth: element.scrollWidth }));
  assert.ok(catalogueDimensions.scrollWidth <= catalogueDimensions.width + 1, 'Catalogue must fit a narrow mobile viewport without horizontal overflow');

  const relationshipRows = page.locator('#relationship-table [data-relation-row]');
  const relationshipTotal = await relationshipRows.count();
  assert.ok(relationshipTotal > 0, 'The ontology must expose directed ecological relationships');
  assert.equal(await page.locator('#relationship-table [data-relation-row]:visible').count(), relationshipTotal, 'All encoded edges must be visible without a selection');

  const firstEdge = relationshipRows.first();
  const sourceId = await firstEdge.getAttribute('data-source-id');
  const targetId = await firstEdge.getAttribute('data-target-id');
  const sourceLink = await firstEdge.locator('td').nth(1).locator('a').getAttribute('href');
  const targetLink = await firstEdge.locator('td').nth(3).locator('a').getAttribute('href');
  assert.ok(/^#(organism|taxon)-/.test(sourceLink) || /\/specimen\/[a-z0-9_-]+\/$/.test(sourceLink), 'Source nodes must link to taxonomy anchors or dedicated specimen records');
  assert.ok(/^#(organism|taxon)-/.test(targetLink) || /\/specimen\/[a-z0-9_-]+\/$/.test(targetLink), 'Target nodes must link to taxonomy anchors or dedicated specimen records');
  const relationshipSelector = page.getByLabel('Inspect relationships for an ontology entity');
  await relationshipSelector.selectOption(sourceId);
  const relationshipDebug = await page.evaluate(() => ({
    selected: document.querySelector('#relationship-node')?.value,
    rows: [...document.querySelectorAll('[data-relation-row]')].slice(0, 4).map(row => ({
      source: row.getAttribute('data-source-id'),
      target: row.getAttribute('data-target-id'),
      hidden: row.hidden,
      direction: row.querySelector('[data-direction]')?.textContent,
    })),
  }));
  console.log('Relationship explorer debug:', JSON.stringify({ sourceId, targetId, relationshipDebug }));
  let selectedEdges = page.locator('#relationship-table [data-relation-row]:visible');
  assert.ok(await selectedEdges.count() > 0, 'Selecting a node must reveal its incident edges');
  assert.equal(await selectedEdges.evaluateAll((items, selected) => items.every(item => item.dataset.sourceId === selected || item.dataset.targetId === selected), sourceId), true, 'Node selection must hide unrelated edges');
  const outgoingRow = page.locator('#relationship-table [data-relation-row]:visible').first();
  assert.ok(['Outgoing', 'Incoming + outgoing'].includes((await outgoingRow.locator('[data-direction]').innerText()).trim()), 'Outgoing edge direction must be labelled');

  await relationshipSelector.selectOption(targetId);
  const targetRows = page.locator('#relationship-table [data-relation-row]:visible');
  assert.ok(await targetRows.count() > 0, 'Target selection must reveal incoming edges');
  assert.equal(await targetRows.evaluateAll((items, selected) => items.every(item => item.dataset.sourceId === selected || item.dataset.targetId === selected), targetId), true);
  if (sourceId !== targetId) {
    const directedRow = page.locator('#relationship-table [data-relation-row][data-source-id="' + sourceId + '"][data-target-id="' + targetId + '"]');
    assert.equal((await directedRow.locator('[data-direction]').innerText()).trim(), 'Incoming', 'Target-side relationship must be identified as incoming');
  }
  await page.locator('#relationship-reset').click();
  assert.equal(await page.locator('#relationship-table [data-relation-row]:visible').count(), relationshipTotal, 'Reset must restore every directed edge');

  const relationMobile = await page.locator('.relationship-explorer').evaluate(element => ({ width: element.clientWidth, scrollWidth: element.scrollWidth }));
  assert.ok(relationMobile.scrollWidth <= relationMobile.width + 1, 'Relationship explorer must not overflow its mobile container');

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  const noJsResponse = await noJs.goto(catalogueUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(noJsResponse.status(), 200);
  assert.equal(await noJs.locator('#organism-results .organism-card:visible').count(), total, 'No-JavaScript baseline must show the full catalogue');
  assert.ok(await noJs.locator('.organism-card details summary').count() > 0, 'No-JavaScript detail disclosure must remain available');
  assert.equal(await noJs.locator('#relationship-table [data-relation-row]:visible').count(), relationshipTotal, 'No-JavaScript baseline must expose every directed edge');

  console.log('Ontology catalogue browser checks passed: ' + total + ' entries; search, OR/AND filters, empty/reset, detail and no-JavaScript baseline.');
  await noJs.close();
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
