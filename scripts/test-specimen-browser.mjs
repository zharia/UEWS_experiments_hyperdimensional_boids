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
  assert.equal(await page.locator('#specimen-frame').count(),1,'The unified atlas must provide one live specimen viewport');
  await page.locator('#ontology-search').fill('Neon Tetra');
  await page.locator('.search-result').filter({hasText:'Neon Tetra'}).first().click();
  assert.equal(await page.locator('#integrated-specimen').isVisible(),true,'Selecting a species must reveal the integrated renderer');
  assert.equal(await page.locator('#specimen-frame').getAttribute('src'),basePath+'specimen/neon_tetra/?embed=1','The atlas must load the selected specimen in embedded mode');
  const registry = specimens.map(([id,name]) => ({name,href:basePath+'specimen/'+id+'/'}));
  for (const [id,name,kind] of specimens) {
    console.log('Checking specimen route and renderer:', name, id, kind);
    const card = registry.find(entry => entry.name === name);
    assert.ok(card,name+' must remain represented in the unified specimen registry');
    const href = card.href;
    assert.equal(href,basePath+'specimen/'+id+'/',name+' must retain its canonical static renderer route');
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
    assert.equal(await page.locator('#specimen-stage').getAttribute('data-viewer-ready'),'true',name+' camera must fit the specimen into the visible stage');
    const initialDistance=Number(await page.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(initialDistance>0,name+' camera must expose a valid fitted distance');
    await page.locator('#specimen-zoom-in').click();
    const zoomedIn=Number(await page.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(zoomedIn<initialDistance,name+' zoom-in control must move the camera closer');
    await page.locator('#specimen-zoom-out').click();
    const zoomedOut=Number(await page.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(zoomedOut>zoomedIn,name+' zoom-out control must move the camera farther away');
    await page.locator('#specimen-reset-view').click();
    assert.ok(Math.abs(Number(await page.locator('#specimen-stage').getAttribute('data-camera-distance'))-initialDistance)<0.01,name+' reset control must restore the fitted view');
    assert.ok(await page.locator('.specimen-facts').count()>0,name+' profile must expose specimen facts');
    assert.ok(await page.locator('.lineage-list li').count()>0,name+' profile must expose its ontology lineage');
    await page.waitForTimeout(180);
  }
  await page.setViewportSize({width:390,height:844});
  const ghost=await page.goto(new URL(basePath+'specimen/ghost_shrimp/',origin).href,{waitUntil:'domcontentloaded'});
  assert.equal(ghost.status(),200,'Ghost shrimp must remain available at mobile dimensions');
  await page.locator('#specimen-stage canvas').waitFor({state:'attached',timeout:20000});
  await page.waitForFunction(()=>document.querySelector('#specimen-stage')?.dataset.viewerReady==='true',null,{timeout:15000});
  const mobileStage=await page.locator('#specimen-stage').evaluate(element=>({height:element.getBoundingClientRect().height,viewport:window.innerHeight}));
  assert.ok(mobileStage.height<=mobileStage.viewport*0.62+2,'Specimen stage must remain within the visible mobile viewport');
  assert.ok(await page.locator('#specimen-zoom-in').isVisible() && await page.locator('#specimen-zoom-out').isVisible(),'Mobile specimen zoom controls must remain visible');
  assert.deepEqual(errors,[],'Specimen routes must not emit browser runtime errors');
  console.log('Specimen browser checks passed for all 18 records: generated routes, fitted camera, zoom in/out/reset, completed renderer initialisation and mobile ghost-shrimp framing.');
} finally {
  if(browser) await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
