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
    const initialNames=await page.locator('.product-card-name').allTextContents();
    const canonical=value=>value.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('tr-TR');
    if(profileName==='desktop'){
      const names=[...initialNames];
      for(let number=2;number<=10;number++){
        const auditPage=await context.newPage();
        await auditPage.goto(base+'/urunler?sayfa='+number,{waitUntil:'domcontentloaded',timeout:60000});
        await auditPage.locator('.product-card-name').first().waitFor({timeout:30000});
        names.push(...await auditPage.locator('.product-card-name').allTextContents());
        await auditPage.close();
      }
      const coverage={};
      for(const code of ['en','ar','bs','hr','sr','ro','de','fr']){
        const response=await context.request.get(base+'/api/translations?locale='+code);
        assert.equal(response.status(),200);
        const map=await response.json();
        const keys=new Map(Object.entries(map).map(([source,value])=>[canonical(source),value]));
        const descriptive=names.filter(name=>/\s/u.test(name.trim())||/[çğıöşüİÇĞÖŞÜ]/u.test(name));
        const unchanged=descriptive.filter(name=>!keys.get(canonical(name))||canonical(keys.get(canonical(name)))===canonical(name));
        coverage[code]={descriptive:descriptive.length,translated:descriptive.length-unchanged.length,unchanged:unchanged.length,sample:unchanged.slice(0,8)};
      }
      console.log(JSON.stringify({catalogCards:names.length,translationCoverage:coverage}));
    }
    const timings={};
    for(const code of ['en','ar','bs','hr','sr','ro','de','fr','tr','en']){
      const switcher=page.locator('.language-switcher-trigger');
      await switcher.click();
      // A cold mobile page can render HTML just before React attaches handlers.
      if(await switcher.getAttribute('aria-expanded')!=='true'){
        await page.waitForLoadState('load');
        if(await switcher.getAttribute('aria-expanded')!=='true') await switcher.click();
      }
      const option=page.getByRole('menuitemradio').filter({hasText:new RegExp(code.toUpperCase()+'$')});
      await option.waitFor({timeout:10000});
      const start=Date.now();
      await option.click();
      await page.waitForFunction(({code,sourceHeading})=>document.documentElement.lang===code && (code==='tr'||document.querySelector('h1')?.textContent?.trim()!==sourceHeading),{code,sourceHeading},{timeout:20000});
      timings[code]=[...(timings[code]??[]),Date.now()-start];
      assert.equal(await page.locator('html').getAttribute('dir'),code==='ar'?'rtl':'ltr');
      if(code!=='tr'){
        const translatedNames=await page.locator('.product-card-name').allTextContents();
        for(const name of ['İş t-shirt','Kare kutu profil','Alafranga tuvalet','Seramik yapıştırıcı','Beyaz alçıpan levha','İş pantolonu']){
          const index=initialNames.findIndex(value=>canonical(value)===canonical(name));
          if(index>=0) assert.notEqual(canonical(translatedNames[index]),canonical(initialNames[index]),code+': '+name);
        }
        assert.equal(await page.getByText('Bilgilendirme amaçlı; satın alma kapalı.',{exact:true}).count(),0,code+': purchase status');
      }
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
    if(profileName==='desktop'){
      await page.goto(base+'/proje-yonetimi/mimari-tasarim',{waitUntil:'domcontentloaded'});
      await page.getByText('Send these to us so we can prepare and send you a draft project.',{exact:true}).waitFor({timeout:15000});
      await page.goto(base+'/proje-yonetimi/maliyet-yonetimi',{waitUntil:'domcontentloaded'});
      await page.getByRole('heading',{name:'Let us prepare a cost plan',exact:true}).waitFor({timeout:15000});
    }
    console.log(JSON.stringify({profile:profileName,firstRenderMs,languageSwitchMs:timings,viewport:profile.viewport,search:'passed'}));
    await context.close();
  }
} finally {
  await browser.close();
}
