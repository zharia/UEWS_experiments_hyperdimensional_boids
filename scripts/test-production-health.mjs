import assert from 'node:assert/strict';

const baseUrl = process.env.PRODUCTION_BASE_URL || 'https://zharia.github.io/UEWS_experiments_hyperdimensional_boids/';
const routes = [
  { path: '', label: 'home', markers: ['<title>', 'home-pathway'] },
  { path: 'taxonomy/', label: 'taxonomy', markers: ['id="ontology-chart"', 'id="integrated-specimen"'] },
  { path: 'observatory/', label: '4D observatory', markers: ['<title>'] },
  { path: 'research/', label: 'research catalogue', markers: ['<title>'] },
  { path: 'architecture/', label: 'architecture', markers: ['<title>'] },
  { path: 'crab-lab/', label: 'crab laboratory', markers: ['<title>', 'id="root"'] },
];

for (const route of routes) {
  const url = new URL(route.path, baseUrl);
  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, `${route.label} must return HTTP 200 (got ${response.status}) at ${url}`);
  const type = response.headers.get('content-type') || '';
  assert.match(type, /text\/html/i, `${route.label} must return HTML (got ${type})`);
  const html = await response.text();
  for (const marker of route.markers) {
    assert.ok(html.includes(marker), `${route.label} response is missing expected marker: ${marker}`);
  }
  console.log(`PASS ${route.label}: HTTP ${response.status}, ${url}`);
}
