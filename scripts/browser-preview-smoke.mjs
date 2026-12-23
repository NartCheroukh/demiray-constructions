import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const base=process.env.PREVIEW_URL;
assert.match(base,/^https:\/\/deploy-preview-\d+--demiray-constructions\.netlify\.app$/);
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
try {
  for(const profile of [
    {name:'desktop',viewport:{width:1440,height:900}},
    {name:'mobile',viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2},
  ]){
    const {name:profileName,...contextOptions}=profile;
    const context=await browser.newContext({...contextOptions,locale:'tr-TR'});
    const page=await context.newPage();
    const started=Date.now();
    await page.goto(base+'/urunler',{waitUntil:'domcontentloaded',timeout:60000});
    await page.locator('.product-card').first().waitFor({timeout:30000});
    const firstRenderMs=Date.now()-started;
    assert.equal(await page.locator('.product-card').count(),48);
    const sourceHeading=await page.locator('h1').innerText();
    const timings={};
    for(const code of ['en','ar','bs','hr','sr','ro','de','fr','tr','en']){
      await page.locator('.language-switcher-trigger').click();
      const option=page.getByRole('menuitemradio').filter({hasText:new RegExp(code.toUpperCase()+'$')});
      await option.waitFor({timeout:10000});
      const start=Date.now();
      await option.click();
      await page.waitForFunction(({code,sourceHeading})=>document.documentElement.lang===code && (code==='tr'||document.querySelector('h1')?.textContent?.trim()!==sourceHeading),{code,sourceHeading},{timeout:20000});
      timings[code]=[...(timings[code]??[]),Date.now()-start];
      assert.equal(await page.locator('html').getAttribute('dir'),code==='ar'?'rtl':'ltr');
    }
    const input=page.locator(profile.name==='mobile'?'.mobile-header-search input[name=q]':'.header-search input[name=q]');
    await input.fill('cmento');
    const suggestion=page.locator(profile.name==='mobile'?'.mobile-header-search a[href*="/urun/"]':'.header-search a[href*="/urun/"]').first();
    await suggestion.waitFor({timeout:20000});
    const rect=await suggestion.boundingBox();
    assert.ok(rect&&rect.x>=-1&&rect.x+rect.width<=profile.viewport.width+1,'suggestion fits viewport');
    assert.match(await suggestion.innerText(),/cement|çimento/i);
    await input.press('Enter');
    await page.waitForURL('**/urunler?q=cmento',{timeout:30000});
    await page.locator('.product-card').first().waitFor({timeout:30000});
    assert.match(await page.locator('.product-card-name').first().innerText(),/cement|çimento/i);
    for(const q of ['Zement','أسمنت','Цемент','seramk yapstrici','ZK-020']){
      const response=await context.request.get(base+'/api/search?q='+encodeURIComponent(q));
      assert.equal(response.status(),200,q);
      const items=await response.json();
      assert.ok(items.length>0,q);
      if(q==='ZK-020')assert.equal(items[0].sku,q);
    }
    console.log(JSON.stringify({profile:profileName,firstRenderMs,languageSwitchMs:timings,viewport:profile.viewport,search:'passed'}));
    await context.close();
  }
} finally {
  await browser.close();
}
