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
  assert.equal(await page.locator('.entity-panel #integrated-specimen').count(),0,'The live portal must have its own full-width viewing surface rather than being buried inside the text inspector');
  assert.equal((await page.locator('#selected-name').innerText()).trim(),'Neon Tetra','The inspector must show the selected species identity');
  assert.ok((await page.locator('#selected-description').innerText()).trim().length>0,'The inspector must show the selected species description');
  assert.equal(await page.locator('#specimen-frame').getAttribute('src'),basePath+'specimen/neon_tetra/?embed=1','The atlas must load the selected specimen in embedded mode');
  const inspectorBox=await page.locator('.entity-panel').boundingBox();
  const specimenBox=await page.locator('.specimen-portal').boundingBox();
  assert.ok(inspectorBox && specimenBox && specimenBox.width>inspectorBox.width,'The live specimen must occupy a dedicated full-width portal below the selected species profile');
  assert.ok(await page.locator('.portal-boundary').innerText().then(value=>/SEALED/.test(value)),'The specimen portal must declare its containment boundary');
  await page.locator('details.data-index > summary').click();
  await page.locator('[data-index-node]').filter({hasText:'Azure Discus'}).click();
  assert.equal((await page.locator('#selected-name').innerText()).trim(),'Azure Discus','Clicking another species in the ontology index must update the details');
  assert.equal(await page.locator('#specimen-frame').getAttribute('src'),basePath+'specimen/azure_discus/?embed=1','Clicking another species must switch the live specimen in place');
  await page.locator('#ontology-search').fill('Neon Tetra');
  await page.locator('.search-result').filter({hasText:'Neon Tetra'}).first().click();
  const registry = specimens.map(([id,name]) => ({name,href:basePath+'specimen/'+id+'/'}));
  for (const [id,name,kind] of specimens) {
    console.log('Checking specimen route and renderer:', name, id, kind);
    const card = registry.find(entry => entry.name === name);
    assert.ok(card,name+' must remain represented in the unified specimen registry');
    const href = card.href;
    assert.equal(href,basePath+'specimen/'+id+'/',name+' must retain its canonical static renderer route');
    const response = await page.goto(new URL(href,origin).href,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,name+' legacy specimen URL must resolve');
    assert.match(page.url(),new RegExp('taxonomy/\\?specimen='+id+'$'),name+' legacy URL must redirect into the unified atlas');
    assert.equal((await page.locator('#selected-name').innerText()).trim(),name,name+' must be selected in the atlas inspector');
    const specimenFrame=page.frameLocator('#specimen-frame');
    assert.equal(await page.locator('#integrated-specimen').isVisible(),true,name+' selection must reveal the in-page renderer');
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-render-kind'),kind,name+' must select the matching production renderer');
    try {
      await specimenFrame.locator('#specimen-stage canvas').waitFor({state:'attached',timeout:20000});
      await specimenFrame.locator('#specimen-stage[data-viewer-ready="true"]').waitFor({state:'attached',timeout:15000});
      const canvas=await specimenFrame.locator('#specimen-stage canvas').evaluate(element=>({width:element.width,height:element.height}));
      assert.ok(canvas.width>0&&canvas.height>0,name+' renderer canvas must have non-zero dimensions');
    } catch (error) {
      const stageText=await specimenFrame.locator('#specimen-stage').innerText().catch(()=>'stage unavailable');
      throw new Error(`${name} (${id}, ${kind}) did not finish rendering in the unified atlas. Stage: ${stageText}. Browser errors: ${errors.join(' | ')}`,{cause:error});
    }
    assert.equal(await specimenFrame.locator('#stage-error').isVisible(),false,name+' renderer must initialise without an error: '+(await specimenFrame.locator('#stage-error').innerText())+'; browser errors: '+errors.join(' | '));
    const initialDistance=Number(await specimenFrame.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(initialDistance>0,name+' camera must fit the specimen into the visible stage');
    await specimenFrame.locator('#specimen-zoom-in').click();
    const zoomedIn=Number(await specimenFrame.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(zoomedIn<initialDistance,name+' zoom-in control must move the camera closer');
    await specimenFrame.locator('#specimen-zoom-out').click();
    const zoomedOut=Number(await specimenFrame.locator('#specimen-stage').getAttribute('data-camera-distance'));
    assert.ok(zoomedOut>zoomedIn,name+' zoom-out control must move the camera farther away');
    await specimenFrame.locator('#specimen-reset-view').click();
    assert.ok(Math.abs(Number(await specimenFrame.locator('#specimen-stage').getAttribute('data-camera-distance'))-initialDistance)<0.01,name+' reset control must restore the fitted view');
    assert.equal(await specimenFrame.locator('.specimen-layout').isVisible(),false,name+' embedded view must not repeat specimen profile information');
    const stageBox=await specimenFrame.locator('#specimen-stage').boundingBox();
    const canvasBox=await specimenFrame.locator('#specimen-stage canvas').boundingBox();
    assert.ok(stageBox && canvasBox && canvasBox.x>=stageBox.x-1 && canvasBox.y>=stageBox.y-1 && canvasBox.x+canvasBox.width<=stageBox.x+stageBox.width+1 && canvasBox.y+canvasBox.height<=stageBox.y+stageBox.height+1,name+' live specimen canvas must remain clipped inside the viewing portal');
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-simulation-paused'),'false',name+' simulation must start live');
    await specimenFrame.locator('#specimen-pause').click();
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-simulation-paused'),'true',name+' pause control must halt specimen updates');
    await specimenFrame.locator('#specimen-pause').click();
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-simulation-paused'),'false',name+' resume control must restart specimen updates');
    await specimenFrame.locator('#specimen-rate').click();
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-playback-rate'),'1.5',name+' playback control must alter simulation time-step');
    await specimenFrame.locator('#specimen-auto-orbit').click();
    assert.equal(await specimenFrame.locator('#specimen-stage').getAttribute('data-auto-orbit'),'false',name+' orbit control must disable camera auto-rotation');
    await page.waitForTimeout(180);
  }
  await page.setViewportSize({width:390,height:844});
  const ghost=await page.goto(new URL(basePath+'specimen/ghost_shrimp/',origin).href,{waitUntil:'domcontentloaded'});
  assert.equal(ghost.status(),200,'Ghost shrimp legacy URL must redirect successfully at mobile dimensions');
  assert.match(page.url(),/taxonomy\/\?specimen=ghost_shrimp$/,'Ghost shrimp must open as the selected atlas specimen');
  const ghostFrame=page.frameLocator('#specimen-frame');
  await ghostFrame.locator('#specimen-stage[data-viewer-ready="true"]').waitFor({state:'attached',timeout:20000});
  const mobileStage=await ghostFrame.locator('#specimen-stage').evaluate(element=>({height:element.getBoundingClientRect().height}));
  const frameBox=await page.locator('#specimen-frame').boundingBox();
  assert.ok(mobileStage.height<=844*0.82+2,'Ghost Shrimp renderer must remain within the mobile viewing portal bounds');
  assert.ok(frameBox.height<=844*0.84+2,'Integrated specimen viewport must remain within the mobile viewing portal bounds');
  assert.ok(await ghostFrame.locator('#specimen-zoom-in').isVisible() && await ghostFrame.locator('#specimen-zoom-out').isVisible(),'Mobile specimen zoom controls must remain visible');
  assert.deepEqual(errors,[],'Specimen routes must not emit browser runtime errors');
  console.log('Unified atlas browser checks passed for all 18 records: legacy URL redirection, in-page renderer selection, fitted camera, zoom in/out/reset and mobile Ghost Shrimp framing.');
} finally {
  if(browser) await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
