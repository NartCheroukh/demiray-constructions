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
    const catalogResponse=await page.goto(base+'/urunler',{waitUntil:'domcontentloaded',timeout:60000});
    assert.equal(catalogResponse.status(),200);
    assert.equal(catalogResponse.headers()['x-content-type-options'],'nosniff');
    assert.match(catalogResponse.headers()['content-security-policy']??'',/frame-ancestors 'self'/);
    assert.equal(await page.locator('main').count(),1);
    assert.equal(await page.locator('a[href="#store-main"]').count(),1);
    assert.equal(await page.locator('.product-card-media img').evaluateAll(images=>images.filter(img=>!img.alt||/capture_|IMG_|WhatsApp/i.test(img.alt)).length),0);
    await page.locator('.product-card').first().waitFor({timeout:30000});
    const firstRenderMs=Date.now()-started;
    assert.equal(await page.locator('.product-card').count(),48);
    const sourceHeading=await page.locator('h1').innerText();
    const initialNames=await page.locator('.product-card-name').allTextContents();
    const canonical=value=>value.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('tr-TR');
    const estimatedCards = [];
    async function checkEstimates(view) {
      const rows=await view.locator('.product-card').evaluateAll(cards=>cards.map(card=>({
        estimate:card.querySelector('.product-card-price-label')?.dataset.estimate === 'true',
        label:card.querySelector('.product-card-price-label')?.textContent?.trim(),
        action:card.querySelector('.product-card-action')?.textContent?.trim(),
        oldWarning:card.textContent.includes('satın alma kapalı'),
        url:card.querySelector('.product-card-name')?.getAttribute('href'),
      })));
      for (const row of rows) {
        assert.equal(row.oldWarning,false);
        assert.doesNotMatch(row.label,/Tahmini fiyat/i);
        if (!row.estimate) continue;
        assert.match(row.label,/^Fiyat \/ \S/);
        assert.equal(row.action,'Ürün Detayı');
        estimatedCards.push(row.url);
      }
    }
    await checkEstimates(page);
    if(profileName==='desktop'){
      const names=[...initialNames];
      for(let number=2;number<=10;number++){
        const auditPage=await context.newPage();
        await auditPage.goto(base+'/urunler?sayfa='+number,{waitUntil:'domcontentloaded',timeout:60000});
        await auditPage.locator('.product-card-name').first().waitFor({timeout:30000});
        names.push(...await auditPage.locator('.product-card-name').allTextContents());
        await checkEstimates(auditPage);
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
    console.log(JSON.stringify({profile:profileName,estimateCount:estimatedCards.length,sample:estimatedCards.slice(0,3)}));
    for(const path of estimatedCards) {
      const item=await context.newPage();
      await item.goto(new URL(path,base).href,{waitUntil:'domcontentloaded',timeout:60000});
      const option=item.locator('.variant-option:has(.price-estimate-label)').first();
      if(await option.count()) {
        await item.waitForLoadState('load');
        await option.click();
        assert.match(await option.locator('.price-estimate-label').textContent(),/^Fiyat \/ \S/);
      }
      await item.locator('.price-estimate-notice').waitFor({timeout:15000});
      assert.equal(await item.locator('.price-estimate-notice').textContent(),'Fiyat ve stok talebiniz üzerine teyit edilir.');
      assert.match(await item.locator('.purchase-price > span').textContent(),/^Fiyat \/ \S/);
      const add=item.locator('.purchase-submit');
      assert.ok(await add.isVisible(),path);
      assert.ok(await add.isEnabled(),path);
      assert.equal((await add.textContent()).trim(),'Sepete Ekle');
      assert.equal(await item.locator('.quote-request-form').count(),0);
      await item.close();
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
        assert.equal(await page.locator('.product-card-price-label').filter({hasText:/^Fiyat \//}).count(),0,code+': untranslated price label');
      }
    }
    const input=page.locator(profile.name==='mobile'?'.mobile-header-search input[name=q]':'.header-search input[name=q]');
    await input.fill('cmento');
    const suggestion=page.locator(profile.name==='mobile'?'.mobile-header-search a[href*="/urun/"]':'.header-search a[href*="/urun/"]').first();
    await suggestion.waitFor({timeout:20000});
    const rect=await suggestion.boundingBox();
    assert.ok(rect&&rect.x>=-1&&rect.x+rect.width<=profile.viewport.width+1,'suggestion fits viewport');
    assert.match(await suggestion.innerText(),/cement|çimento/i);
    await input.press('ArrowDown');
    assert.ok(await input.getAttribute('aria-activedescendant'));
    assert.equal(await suggestion.getAttribute('aria-selected'),'true');
    await input.press('Escape');
    assert.equal(await input.getAttribute('aria-expanded'),'false');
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
    const detail=page.locator('.product-card-name').first();
    await detail.click();
    await page.locator('.product-page h1').waitFor({timeout:30000});
    const graph=JSON.parse(await page.locator('.product-page script[type="application/ld+json"]').textContent())['@graph'];
    assert.ok(graph.some(item=>item['@type']==='Product'&&item.sku&&item.name));
    assert.ok(graph.some(item=>item['@type']==='BreadcrumbList'&&item.itemListElement.length>=3));
    assert.doesNotMatch(await page.locator('.product-page').innerText(),/Miktar \(/);
    await page.route('**/api/search?*',route=>route.fulfill({status:200,json:[]}));
    await input.fill('empty-search-check');
    await page.locator('.store-suggestions [role="status"]').filter({hasText:'No products found'}).waitFor({timeout:8000});
    await page.route('**/api/search?*',route=>route.fulfill({status:503,json:[]}));
    await input.fill('unavailable-search-check');
    await page.locator('.store-suggestions [role="status"]').filter({hasText:'Suggestions unavailable'}).waitFor({timeout:8000});
    await input.press('Escape');
    await page.unrouteAll({behavior:'wait'});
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
