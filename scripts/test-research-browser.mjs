import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const homeUrl = new URL(basePath, origin).href;
  const homeResponse = await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(homeResponse.status(), 200, 'Homepage route must load');
  assert.match(await page.locator('h1#home-title').innerText(), /A world that/);
  assert.equal(await page.locator('.home-hero-image').count(), 1, 'Homepage must present the simulation as its visual subject');
  assert.equal(await page.locator('.home-primary-cta').getAttribute('href'), basePath + 'simulation/');
  assert.equal(await page.locator('.home-pathway').count(), 3, 'Homepage must expose three distinct exploration pathways');
  assert.equal(await page.locator('.home-simulation-frame iframe').getAttribute('loading'), 'lazy', 'Live simulation exhibit must be lazy-loaded');
  for (const route of ['research/', 'taxonomy/', 'locomotion/']) {
    assert.equal(await page.locator(`.home-pathway[href="${basePath + route}"]`).count(), 1, `Homepage pathway must lead to ${route}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Homepage must not overflow horizontally on a narrow viewport');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const ambientMotion = await page.locator('body').evaluate(element => getComputedStyle(element, '::before').animationDuration);
  assert.ok(['0.01ms', '1e-05s', '0s'].includes(ambientMotion), `Ambient motion must respect reduced-motion preference (got ${ambientMotion})`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });

  const libraryUrl = new URL(`${basePath}research/`, origin).href;
  const response = await page.goto(libraryUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200, 'Research library route must load');
  const cards = page.locator('#research-results .research-card');
  const cardCount = await cards.count();
  console.log('Research route debug:', JSON.stringify({ url: page.url(), title: await page.title(), cardCount, body: (await page.locator('body').innerText()).slice(0, 700) }));
  assert.equal(cardCount, 12, 'All twelve public monographs must be listed');
  assert.equal(await page.locator('#research-results .research-card:visible').count(), cardCount, 'All cards must initially be visible');

  const search = page.locator('#research-search');
  const domain = page.locator('#research-domain');
  const reset = page.locator('#research-reset');
  for (let index = 0; index < cardCount; index += 1) {
    const card = cards.nth(index);
    const title = (await card.locator('.card-title').innerText()).trim();
    await search.fill(title);
    assert.equal(await card.isVisible(), true, `Title search must discover: ${title}`);
    const firstTag = await card.locator('.tag-list li').first().innerText();
    await search.fill(firstTag);
    assert.equal(await card.isVisible(), true, `Topic search must discover: ${firstTag}`);
  }

  await search.fill('');
  const domainValues = await domain.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean));
  for (const value of domainValues) {
    await domain.selectOption(value);
    const visibleCards = page.locator('#research-results .research-card:visible');
    assert.ok(await visibleCards.count() > 0, `Domain filter must return entries: ${value}`);
    assert.equal(await visibleCards.evaluateAll((items, expected) => items.every(item => item.dataset.domain === expected), value), true);
  }
  await search.fill('no-such-research-term-should-match');
  assert.equal(await page.locator('#research-results .research-card:visible').count(), 0, 'Unmatched search must hide all cards');
  assert.equal(await page.locator('#research-no-results').isVisible(), true, 'No-results message must be announced');
  await reset.click();
  assert.equal(await page.locator('#research-results .research-card:visible').count(), cardCount, 'Reset must restore the full library');

  const internalHrefs = await page.locator('a[href]').evaluateAll(links => links.map(link => link.href));
  for (const href of internalHrefs) {
    const url = new URL(href);
    if (url.origin !== origin || !url.pathname.startsWith(basePath)) continue;
    const result = await page.request.get(url.href);
    assert.ok(result.status() >= 200 && result.status() < 400, `Internal link must resolve: ${url.href} (${result.status()})`);
  }

  const monographUrl = new URL(`${basePath}research/01-4d-spacetime-and-terrain/`, origin).href;
  const articleResponse = await page.goto(monographUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(articleResponse.status(), 200, 'Monograph route must load');
  assert.ok(await page.locator('.article-toc').count(), 'Monograph must expose a generated table of contents');
  assert.ok(await page.locator('.publication-record').count(), 'Monograph must expose its provenance record');
  assert.ok(await page.locator('.monograph-pagination a').count(), 'Monograph must expose forward reading navigation');
  const articleLinks = await page.locator('article a[href]').evaluateAll(links => links.map(link => link.href));
  for (const href of articleLinks) {
    const url = new URL(href);
    if (url.origin !== origin || !url.pathname.startsWith(basePath)) continue;
    const result = await page.request.get(url.href);
    assert.ok(result.status() >= 200 && result.status() < 400, `Monograph link must resolve: ${url.href} (${result.status()})`);
  }
  const structured = await page.locator('main script[type="application/ld+json"]').evaluate(node => JSON.parse(node.textContent));
  assert.equal(structured['@type'], 'TechArticle', 'Monograph must expose TechArticle structured metadata');
  assert.equal(structured.headline, await page.locator('h1.article-title').innerText());

  const noJs = await browser.newPage({ javaScriptEnabled: false });
  const noJsResponse = await noJs.goto(libraryUrl, { waitUntil: 'domcontentloaded' });
  assert.equal(noJsResponse.status(), 200);
  assert.equal(await noJs.locator('#research-results .research-card').count(), cardCount);
  assert.equal(await noJs.locator('#research-results .research-card:visible').count(), cardCount, 'No-JavaScript baseline must show every monograph');

  console.log(`Research publication browser checks passed: ${cardCount} monographs, ${domainValues.length} domains, search/filter/reset, internal links, article metadata and no-JavaScript baseline.`);
  await noJs.close();
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
