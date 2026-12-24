import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.PRODUCTION_BASE_URL || 'https://zharia.github.io/UEWS_experiments_hyperdimensional_boids/';
const taxonomyUrl = new URL('taxonomy/', baseUrl).href;
const browser = await chromium.launch({ headless: true, args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader'] });
try {
  const errors = [];
  // The production smoke test runs immediately after deployment. GitHub Pages/CDN
  // edges may still hold an older HTML document, so use a unique URL and explicit
  // revalidation headers; otherwise the test can combine stale ontology JSON with
  // the newly deployed renderer.
  const smokeUrl = new URL(taxonomyUrl);
  smokeUrl.searchParams.set('production-smoke', [process.env.GITHUB_RUN_ID || Date.now(), process.env.GITHUB_RUN_ATTEMPT || '1'].join('-'));
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    extraHTTPHeaders: { 'Cache-Control': 'no-cache, no-store, max-age=0', Pragma: 'no-cache' },
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(smokeUrl.href, { waitUntil: 'networkidle', timeout: 60000 });
  assert.equal(response.status(), 200, 'Live taxonomy route must return HTTP 200');
  await page.locator('#ontology-chart canvas').waitFor({ state: 'attached', timeout: 90000 });
  assert.match(await page.locator('#chart-status').innerText(), /Interactive chart ready/i, 'Live Apache ECharts bundle must initialise');
  assert.equal(await page.locator('#specimen-frame').count(), 1, 'Live taxonomy must expose its integrated specimen viewport');
  assert.equal(await page.locator('.entity-panel #integrated-specimen').count(), 0, 'The specimen observation bay must be independent of the taxonomy inspector');
  assert.equal(await page.locator('#integrated-specimen').isVisible(), true, 'A live specimen must be visible on the initial page load');
  assert.match(await page.locator('#specimen-frame').getAttribute('src'), /neon_tetra\/\?embed=1$/, 'The initial observation bay must load the default Neon Tetra specimen');
  assert.equal(await page.locator('.specimen-choice.is-active').getAttribute('data-specimen-node'), 'species:neon_tetra', 'The default specimen must be visibly selected in the specimen index');
  assert.match(await page.locator('.portal-boundary').innerText(), /SEALED/, 'The live renderer must declare its containment boundary');
  const profileBox = await page.locator('.entity-panel').boundingBox();
  const portalBox = await page.locator('.specimen-portal').boundingBox();
  assert.ok(profileBox && portalBox && portalBox.width > profileBox.width, 'The specimen must dominate the secondary taxonomy inspector');
  const specimenFrame = page.frameLocator('#specimen-frame');
  await specimenFrame.locator('#specimen-stage canvas').waitFor({ state: 'attached', timeout: 30000 });
  await specimenFrame.locator('#specimen-stage[data-viewer-ready="true"]').waitFor({ state: 'attached', timeout: 30000 });
  // Exercise the actual sunburst hit targets, not the search box or specimen shortcut.
  // Species occupy the outer ring; sample its circumference until a species segment is hit.
  await page.locator('#ontology-chart').scrollIntoViewIfNeeded();
  const chartBox = await page.locator('#ontology-chart').boundingBox();
  assert.ok(chartBox, 'The taxonomy chart must have a measurable hit area');
  const ontologyPayload = JSON.parse(await page.locator('#ontology-data').textContent());
  const ontologyNodes = ontologyPayload.nodes;
  const speciesNodes = ontologyNodes.filter((node) => node.rank === 'species');
  assert.ok(speciesNodes.length > 0, 'The live ontology payload must contain species records');
  const speciesWithoutRegistryIds = speciesNodes.filter((node) => typeof node.specimenId !== 'string' || !node.specimenId.trim());
  assert.deepEqual(speciesWithoutRegistryIds.map((node) => node.id), [],
    'Every live species record must carry its canonical specimen registry ID');
  const specimenIdForNode = (id) => ontologyNodes.find((node) => node.id === id)?.specimenId;
  // #selected-id is styled with text-transform: uppercase. innerText() returns
  // presentation text, not the canonical ID; read the DOM text content instead.
  const readCanonicalNodeId = async () => (await page.locator('#selected-id').textContent() || '').trim();
  const initiallySelectedId = await readCanonicalNodeId();
  let chartSelectedSpecies = false;
  for (let angle = 0; angle < 360 && !chartSelectedSpecies; angle += 5) {
    const radians = angle * Math.PI / 180;
    const radius = Math.min(chartBox.width, chartBox.height) * 0.415;
    await page.mouse.click(chartBox.x + chartBox.width / 2 + Math.cos(radians) * radius,
      chartBox.y + chartBox.height / 2 + Math.sin(radians) * radius);
    chartSelectedSpecies = (await page.locator('#selected-rank').innerText()).trim() === 'SPECIES'
      && (await readCanonicalNodeId()) !== initiallySelectedId;
  }
  assert.ok(chartSelectedSpecies, 'Clicking a species segment in the radial taxonomy chart must select its species profile');
  const chartSpeciesId = await readCanonicalNodeId();
  const chartSpecimenId = specimenIdForNode(chartSpeciesId);
  assert.ok(chartSpecimenId,
    'The species selected through the live sunburst must map to its canonical specimen registry ID. ' +
    JSON.stringify({ chartSpeciesId, payloadSpeciesCount: speciesNodes.length,
      matchingNode: ontologyNodes.find((node) => node.id === chartSpeciesId) ?? null,
      selectedRank: (await page.locator('#selected-rank').innerText()).trim(),
      pageUrl: page.url() }));
  await page.waitForFunction((specimenId) => document.querySelector('#specimen-frame')?.getAttribute('src')?.includes('/' + encodeURIComponent(specimenId) + '/?embed=1'), chartSpecimenId, { timeout: 30000 });
  assert.equal(await page.locator('#integrated-specimen').getAttribute('data-selected-species-id'), chartSpecimenId, 'A chart selection must synchronise the live specimen registry identity');
  await page.waitForFunction(() => {
    const portal = document.querySelector('#integrated-specimen');
    if (!portal) return false;
    const bounds = portal.getBoundingClientRect();
    return bounds.top < window.innerHeight && bounds.bottom > 0;
  }, null, { timeout: 15000 });
  for (const field of ['#portal-guild', '#portal-locomotion', '#portal-habitat', '#portal-w-slice']) {
    assert.notEqual((await page.locator(field).innerText()).trim(), '—', 'The selected specimen portal must show live species details: ' + field);
  }



  await page.locator('#ontology-search').fill('Neon Tetra');
  await page.locator('.search-result').filter({ hasText: 'Neon Tetra' }).first().click();
  assert.equal(await page.locator('#integrated-specimen').isVisible(), true, 'Selecting a species must retain the always-visible specimen observation bay');
  const alternateChoice = page.locator('.specimen-choice').nth(1);
  const alternateName = await alternateChoice.locator('.choice-name').innerText();
  await alternateChoice.click();
  await page.waitForFunction((name) => {
    const stage = document.querySelector('#specimen-frame')?.contentDocument?.querySelector('#specimen-stage');
    return stage?.dataset.speciesName === name && stage.dataset.viewerReady === 'true';
  }, alternateName, { timeout: 30000 });
  const renderedName = await specimenFrame.locator('#specimen-stage').getAttribute('data-species-name');
  assert.equal(renderedName, alternateName, 'Choosing another specimen must load that species in the production renderer');
  assert.equal(await alternateChoice.getAttribute('aria-pressed'), 'true', 'The active specimen choice must be visually and accessibly selected');
  assert.equal((await page.locator('#selected-name').innerText()).trim(), alternateName, 'The taxonomy profile must identify the specimen selected in the live specimen bay');
  const alternateNodeId = await alternateChoice.getAttribute('data-specimen-node');
  assert.equal(await page.locator('#integrated-specimen').getAttribute('data-selected-species-id'), specimenIdForNode(alternateNodeId), 'The observation bay must expose the currently selected specimen registry identity');
  assert.equal(await page.locator('#relationship-deck').isVisible(), true, 'Ecological relationships must render as a dedicated full-width section after selection');
  assert.equal(await page.locator('.entity-panel #relationship-deck').count(), 0, 'Ecological relationships must not be cramped inside the entity inspector');
  assert.equal(await page.locator('#relationship-title').innerText(), 'Ecological relationships', 'The relationship panel must use the redesigned interaction-network presentation');
  const relationshipRows = page.locator('#selected-edges .connected-edge');
  if (await relationshipRows.count()) {
    assert.ok(await relationshipRows.first().locator('.connected-relation').count(), 'Ecological connections must present relationship types as distinct labels');
    assert.ok(await relationshipRows.first().locator('.edge-direction').count(), 'Ecological connections must preserve incoming/outgoing direction');
  }

  assert.equal(await specimenFrame.locator('.site-header').isVisible(), false, 'Embedded specimen must hide repeated site navigation');
  assert.equal(await specimenFrame.locator('.specimen-layout').isVisible(), false, 'Embedded specimen must hide repeated ontology details');
  const stageBox = await specimenFrame.locator('#specimen-stage').boundingBox();
  const canvasBox = await specimenFrame.locator('#specimen-stage canvas').boundingBox();
  assert.ok(stageBox && canvasBox && canvasBox.x >= stageBox.x - 1 && canvasBox.y >= stageBox.y - 1 && canvasBox.x + canvasBox.width <= stageBox.x + stageBox.width + 1 && canvasBox.y + canvasBox.height <= stageBox.y + stageBox.height + 1, 'The live canvas must remain clipped inside the specimen viewing portal');
  await specimenFrame.locator('#specimen-pause').click();
  assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-simulation-paused'), 'true', 'The embedded simulation must support pause');
  await specimenFrame.locator('#specimen-pause').click();
  await specimenFrame.locator('#specimen-rate').click();
  assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-playback-rate'), '1.5', 'The embedded simulation must support playback-rate control');
  assert.deepEqual(errors, [], 'Live taxonomy and specimen routes must not raise uncaught browser errors');
  console.log('Live production smoke test passed: ECharts taxonomy and integrated Neon Tetra WebGL renderer without duplicate page chrome.');
} finally {
  await browser.close();
}
