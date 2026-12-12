import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const host = '127.0.0.1';
const port = 4177;
const origin = 'http://' + host + ':' + port;
const basePath = (process.env.ASTRO_BASE_PATH || '/').replace(/\/$/, '') + '/';
const root = resolve('dist');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url || '/', origin).pathname);
    const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.slice(1);
    const candidate = resolve(root, relative || 'index.html');
    if (candidate !== root && !candidate.startsWith(root + sep)) return res.writeHead(400).end('Bad path');
    let file = candidate;
    try { if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html'); }
    catch { return res.writeHead(404).end('Not found'); }
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch (error) { res.writeHead(500).end(error instanceof Error ? error.message : 'Server error'); }
});
const specimens = [
  ['titan_discus','Titan Leviathan','fish'],
  ['azure_discus','Azure Discus','fish'],
  ['celestial_ray','Celestial Ray','fish'],
  ['neon_tetra','Neon Tetra','fish'],
  ['golden_guppy','Golden Guppy','fish'],
  ['bioluminescent_tang','Bioluminescent Tang','fish'],
  ['garden_eel','Spotted Garden Eel','garden-eel'],
  ['hermit_crab','Scarlet Hermit Crab','microfauna'],
  ['shore_crab','Striped Shore Crab','microfauna'],
  ['ghost_shrimp','Glass Ghost Shrimp','microfauna'],
  ['firefly_ostracod','Micro-Firefly Ostracods','firefly'],
  ['nerite_snail','Zebra Nerite Snail','microfauna'],
  ['mystery_snail','Golden Mystery Snail','microfauna'],
  ['hydromedusa','Crystal Hydromedusa','microfauna'],
  ['moon_jelly','Moon Jelly','microfauna'],
  ['sea_nettle','Pacific Sea Nettle','microfauna'],
  ['crown_jelly','Atolla Crown Jelly','microfauna'],
  ['biofilm_periphyton','Benthic & Glass Biofilm Matrix','biofilm'],
];
let browser;
try {
  await new Promise((resolveListen,reject)=>{server.once('error',reject);server.listen(port,host,resolveListen);});
  browser = await chromium.launch({headless:true,args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const catalogue = await page.goto(new URL(basePath+'taxonomy/',origin).href,{waitUntil:'networkidle'});
  assert.equal(catalogue.status(),200,'Taxonomy catalogue must load');
  assert.equal(await page.locator('.specimen-card').count(),specimens.length,'Every specimen must be discoverable from the redesigned atlas');
  const registry = await page.locator('.specimen-card').evaluateAll(cards => cards.map(card => ({ name: card.querySelector('h3')?.textContent?.trim(), href: card.querySelector('a[data-specimen-id]')?.getAttribute('href') })));
  for (const [id,name,kind] of specimens) {
    console.log('Checking specimen route and renderer:', name, id, kind);
    const card = registry.find(entry => entry.name === name);
    assert.ok(card,name+' must have a specimen registry card');
    const href = card.href;
    assert.equal(href,basePath+'specimen/'+id+'/',name+' registry card must use the exact generated static route');
    const response = await page.goto(new URL(href,origin).href,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,name+' specimen page must load');
    assert.equal((await page.locator('h1').innerText()).trim(),name);
    assert.equal(await page.locator('#specimen-stage').getAttribute('data-render-kind'),kind);
    try {
      await page.locator('#specimen-stage canvas').waitFor({state:'attached',timeout:20000});
      await page.waitForFunction(() => {
        const canvas = document.querySelector('#specimen-stage canvas');
        const loading = document.querySelector('#stage-loading');
        const error = document.querySelector('#stage-error');
        return Boolean(canvas && canvas.width > 0 && canvas.height > 0 && !loading && error?.hidden);
      },null,{timeout:10000});
    } catch (error) {
      const stageText = await page.locator('#specimen-stage').innerText().catch(() => 'stage unavailable');
      throw new Error(`${name} (${id}, ${kind}) did not finish rendering. Stage: ${stageText}. Browser errors: ${errors.join(' | ')}`, { cause: error });
    }
    assert.equal(await page.locator('#stage-error').isVisible(),false,name+' renderer must initialise: '+(await page.locator('#stage-error').innerText())+'; browser errors: '+errors.join(' | '));
    assert.ok(await page.locator('.specimen-facts').count()>0,name+' profile must expose specimen facts');
    assert.ok(await page.locator('.lineage-list li').count()>0,name+' profile must expose its ontology lineage');
    await page.waitForTimeout(180);
  }
  assert.deepEqual(errors,[],'Specimen routes must not emit browser runtime errors');
  console.log('Specimen browser checks passed for all 18 records: atlas navigation, generated routes, renderer canvas initialisation and completed loading state.');
} finally {
  if(browser) await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
