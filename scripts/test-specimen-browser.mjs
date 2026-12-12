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
  const catalogue = await page.goto(new URL(basePath+'taxonomy/',origin).href,{waitUntil:'domcontentloaded'});
  assert.equal(catalogue.status(),200,'Taxonomy catalogue must load');
  for (const [id,name,kind] of specimens) {
    console.log('Checking specimen renderer:', name, id, kind);
    await page.goto(new URL(basePath+'taxonomy/',origin).href,{waitUntil:'domcontentloaded'});
    const node = page.locator('.tree-select').filter({has:page.getByText(name,{exact:true})}).first();
    assert.ok(await node.count(), name+' must be present in the ontology hierarchy');
    // Species leaves may be nested beneath several collapsed <details> branches.
    // Expand their ancestors before clicking, matching the user's tree-navigation model.
    await node.evaluate((element) => {
      let ancestor = element.parentElement;
      while (ancestor) {
        if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
        ancestor = ancestor.parentElement;
      }
    });
    await node.click();
    const link = page.locator('#inspector-specimen');
    await link.waitFor({state:'visible'});
    assert.equal(await link.getAttribute('href'),basePath+'specimen/'+id+'/',name+' must link to its live specimen record from the entity inspector');
    const response = await page.goto(new URL(basePath+'specimen/'+id+'/',origin).href,{waitUntil:'domcontentloaded'});
    assert.equal(response.status(),200,name+' specimen page must load');
    assert.equal((await page.locator('h1').innerText()).trim(),name);
    assert.equal(await page.locator('#specimen-stage').getAttribute('data-render-kind'),kind);
    try {
      await page.locator('#specimen-stage canvas').waitFor({state:'attached',timeout:15000});
    } catch (error) {
      const stageText = await page.locator('#specimen-stage').innerText().catch(() => 'stage unavailable');
      throw new Error(`${name} (${id}, ${kind}) renderer did not attach a canvas. Stage: ${stageText}. Browser errors: ${errors.join(' | ')}`, { cause: error });
    }
    assert.equal(await page.locator('#stage-error').isVisible(),false,name+' renderer must initialise: '+(await page.locator('#stage-error').innerText())+'; browser errors: '+errors.join(' | '));
    assert.ok(await page.locator('.specimen-facts').count()>0,name+' profile must expose specimen facts');
    assert.ok(await page.locator('.lineage-list li').count()>0,name+' profile must expose its ontology lineage');
    await page.waitForTimeout(250);
  }
  assert.deepEqual(errors,[],'Specimen routes must not emit browser errors');
  console.log('Specimen atlas browser checks passed for all 18 ontology species: catalogue links, profile content, and fish, benthic, planktonic, medusa and microbial renderers.');
} finally {
  if(browser) await browser.close();
  await new Promise(resolveClose=>server.close(resolveClose));
}
