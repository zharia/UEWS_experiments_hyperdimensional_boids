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
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = new URL(basePath + 'taxonomy/', origin).href;
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, 'Taxonomy atlas must load');
  const treeNodes = page.locator('.taxonomy-tree-root .tree-select');
  const total = await treeNodes.count();
  assert.ok(total > 0, 'Canonical ontology nodes must populate the hierarchical tree');
  assert.equal(await page.locator('.taxonomy-tree-root [data-tree-node]').count(), total, 'Every ontology node must appear exactly once in the tree');
  assert.equal((await page.locator('#atlas-count').innerText()).toLowerCase(), total + ' entities mapped');

  const speciesNodes = page.locator('.tree-select[data-node-id^="species:"]');
  assert.ok(await speciesNodes.count() > 0, 'Species nodes must be present in the tree');
  assert.equal(await speciesNodes.evaluateAll(items => items.every(item => /^.*\/specimen\/[a-z0-9_-]+\/$/.test(item.getAttribute('data-specimen') || ''))), true, 'Every species node must link to its dedicated specimen route');
  const species = speciesNodes.first();
  const speciesId = await species.getAttribute('data-node-id');
  await species.evaluate(element => {
    let parent = element.parentElement;
    while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement; }
  });
  await species.click();
  assert.equal(await page.locator('#inspector-title').innerText(), await species.getAttribute('data-name'), 'Selecting a tree node must populate the entity inspector');
  assert.ok((await page.locator('#inspector-id').innerText()).toLowerCase().includes(speciesId.toLowerCase()), 'Inspector must expose the stable ontology identifier');
  const specimenLink = page.locator('#inspector-specimen');
  assert.equal(await specimenLink.isVisible(), true, 'Species selection must expose its dedicated specimen record');
  assert.match(await specimenLink.getAttribute('href'), /\/specimen\/[a-z0-9_-]+\/$/);

  const scientific = await species.getAttribute('data-scientific');
  const search = page.locator('#atlas-search');
  await search.fill(scientific);
  assert.equal(await species.isVisible(), true, 'Scientific names must be searchable');
  assert.ok((await page.locator('#atlas-count').innerText()).toLowerCase().includes('matching entities'));
  await search.fill('no-such-ontology-entry');
  assert.equal(await page.locator('.taxonomy-tree-root .tree-node:visible').count(), 0, 'An unmatched query must hide every branch');
  assert.ok((await page.locator('#atlas-count').innerText()).toLowerCase().startsWith('0 matching'));
  await search.fill('');
  assert.equal(await page.locator('.taxonomy-tree-root [data-tree-node]').count(), total, 'Clearing search must restore the complete hierarchy');

  await page.getByRole('button', { name: /Relationship graph/ }).click();
  assert.equal(await page.locator('#graph-view').isVisible(), true, 'Graph mode must replace the tree view');
  const graphNodeCount = await page.locator('#ecology-graph .graph-node').count();
  const graphEndpointCount = await page.locator('#ecology-graph .graph-edges line').evaluateAll(lines => new Set(lines.flatMap(line => [line.getAttribute('data-source-id'), line.getAttribute('data-target-id')])).size);
  assert.equal(graphNodeCount, graphEndpointCount, 'Graph must represent every entity participating in a directed relationship');
  const edges = page.locator('#ecology-graph .graph-edges line');
  const edgeTotal = await edges.count();
  assert.ok(edgeTotal > 0, 'Directed ecological relationships must be drawn as graph edges');
  await page.locator('#semantic-edge-index > summary').click();
  assert.equal(await page.locator('.graph-edge-list [data-relation-row]').count(), edgeTotal, 'Accessible relationship list must retain every graph edge in the document, including rows scoped out of the current selection');

  const sourceId = await edges.first().getAttribute('data-source-id');
  const targetId = await edges.first().getAttribute('data-target-id');
  const graphSource = page.locator('.graph-node[data-node-id="' + sourceId + '"]');
  await graphSource.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#inspector-id').textContent(), sourceId, 'Graph nodes must be keyboard operable and select the inspector entity');
  const scopedEdges = page.locator('.graph-edge-list [data-relation-row]:visible');
  assert.ok(await scopedEdges.count() > 0, 'Selecting a graph node must reveal incident edges');
  assert.equal(await scopedEdges.evaluateAll((items, selected) => items.every(item => item.dataset.sourceId === selected || item.dataset.targetId === selected), sourceId), true, 'Graph edge list must scope to incoming and outgoing edges');
  assert.ok((await page.locator('#inspector-relation-count').innerText()).includes('incoming'));

  await page.locator('[data-mode="tree"]').click();
  assert.equal(await page.locator('#tree-view').isVisible(), true, 'Tree mode must remain reachable after graph inspection');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const selector of ['.atlas-workspace', '#tree-view', '.entity-inspector']) {
    const dimensions = await page.locator(selector).evaluate(element => ({ width: element.clientWidth, scrollWidth: element.scrollWidth }));
    assert.ok(dimensions.scrollWidth <= dimensions.width + 1, selector + ' must not overflow a narrow mobile viewport');
  }

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  const noJsResponse = await noJs.goto(url, { waitUntil: 'domcontentloaded' });
  assert.equal(noJsResponse.status(), 200);
  assert.equal(await noJs.locator('.taxonomy-tree-root [data-tree-node]').count(), total, 'No-JavaScript baseline must retain the complete hierarchy');
  assert.equal(await noJs.locator('.graph-edge-list [data-relation-row]').count(), edgeTotal, 'No-JavaScript baseline must retain the complete semantic edge list');
  await noJs.locator('#semantic-edge-index > summary').click();
  assert.equal(await noJs.locator('.graph-edge-list [data-relation-row]:visible').count(), edgeTotal, 'No-JavaScript users must be able to expand and inspect every semantic edge');
  assert.ok(await noJs.locator('.taxonomy-tree-root details summary').count() > 0, 'Native tree branches must remain expandable without JavaScript');
  assert.deepEqual(errors, [], 'Taxonomy page must not raise browser runtime errors');
  console.log('Ontology atlas browser checks passed: ' + total + ' tree nodes, ' + edgeTotal + ' directed edges; inspector, search, graph, keyboard and mobile acceptance.');
  await noJs.close();
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
