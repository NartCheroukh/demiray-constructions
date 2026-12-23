import assert from 'node:assert/strict';
import test from 'node:test';
import { formatBrandName, getElectricToolCardBrands, getFlooringCardBrands, getManualToolCardBrands, getProductDisplayBrand, getRequestedProductBrands, getSkuRequestedBrands, shouldHideProductBrand, withRequestedBrands } from './product-card-brands';

const categories = new Set(['electric-tools', 'electric-tools-child']);

test('formats brand labels in lowercase using Turkish casing', () => {
  assert.equal(formatBrandName('DEMİRAY'), 'demiray');
  assert.equal(formatBrandName('İZELTAŞ'), 'izeltaş');
  assert.equal(formatBrandName('KARABÜK'), 'karabük');
});

test('applies the latest workbook brand overrides by SKU', () => {
  assert.deepEqual(getSkuRequestedBrands('KM-050'), ['Doka']);
  assert.deepEqual(getSkuRequestedBrands('KM-030'), ['Nippy']);
  assert.deepEqual(getSkuRequestedBrands('KİM-030'), ['Kalekim', 'Sika', 'Demiray']);
  assert.deepEqual(getSkuRequestedBrands('KİM-150'), ['Fırat', 'Hakan', 'Dizayn']);
  assert.deepEqual(getSkuRequestedBrands('DCM-290'), ['Nippy']);
  assert.deepEqual(getSkuRequestedBrands('İD-020'), ['Hes', 'Öznur']);
  assert.deepEqual(getSkuRequestedBrands('İD-030'), ['Hes', 'Demiray']);
  assert.deepEqual(getSkuRequestedBrands('DC-010'), ['Vinsa', 'Fırat', 'Şişecam']);
  assert.deepEqual(getSkuRequestedBrands('DC-270'), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(getSkuRequestedBrands('İC-040'), ['Knauf', 'Bordex']);
  assert.deepEqual(getSkuRequestedBrands('EAL-010'), ['Nippy']);
  assert.deepEqual(getSkuRequestedBrands('BE-180'), ['Knauf', 'ABS']);
  assert.deepEqual(getSkuRequestedBrands('BE-200'), ['Nippy']);
  assert.deepEqual(getSkuRequestedBrands('ELAL-040'), ['Catpower', 'Bosch', 'Osaka']);
});

test('SKU overrides replace existing and fallback DEMİRAY labels', () => {
  assert.deepEqual(
    withRequestedBrands('Kare kalıp', [{ name: 'Existing' }], 'KM-050').map((brand) => brand.name),
    ['Doka'],
  );
  assert.deepEqual(
    withRequestedBrands('Kaba ürün', [{ name: 'Demiray' }], 'EAL-010').map((brand) => brand.name),
    ['Nippy'],
  );
});

test('shows only Asaş and Demiray for photocell doors, including products with SKU overrides', () => {
  for (const name of ['Fotosel Kapı', 'Fotoselli Kapı', 'FOTOSELLİ KAPILARI']) {
    assert.deepEqual(
      withRequestedBrands(name, [{ name: 'Existing' }], 'DC-070').map((brand) => brand.name),
      ['Asaş', 'Demiray'],
      name,
    );
  }
  assert.deepEqual(withRequestedBrands('Fotosel Sensörü', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Çelik Kapı', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
});

test('shows only Kale and Demiray for door hinges', () => {
  for (const name of ['Kapı Menteşesi', 'Kapı Menteşeleri', 'Çelik Kapı Menteşe']) {
    assert.deepEqual(
      withRequestedBrands(name, [{ name: 'Existing' }], 'DC-070').map((brand) => brand.name),
      ['Kale', 'Demiray'],
      name,
    );
  }
  assert.deepEqual(withRequestedBrands('Dolap Menteşesi', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Çelik Kapı', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
});

test('shows Delta Tuğla and Kılıç Tuğla only for red bricks', () => {
  for (const name of ['Kırmızı Tuğla', 'KIRMIZI TUĞLALARI', 'Kırmızı Duvar Tuğlası', 'Toprak Tuğla', 'Toprak Duvar Tuğlası', 'Klinker Tuğla']) {
    assert.deepEqual(
      withRequestedBrands(name, [{ name: 'Existing' }], 'DC-070').map((brand) => brand.name),
      ['Delta Tuğla', 'Kılıç Tuğla'],
      name,
    );
  }
  assert.deepEqual(withRequestedBrands('Gazbeton Tuğla', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Kırmızı Gazbeton Tuğla', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Kırmızı Bims Tuğla', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Bims Asmolen', [], 'DCM-070').map((brand) => brand.name), ['Kılıç']);
  assert.deepEqual(withRequestedBrands('Köpük Asmolen', [], 'DCM-080').map((brand) => brand.name), ['Kılıç']);
  assert.deepEqual(withRequestedBrands('Kırmızı Tuğla Yapıştırıcısı', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Klinker Karo', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
  assert.deepEqual(withRequestedBrands('Kırmızı Kiremit', [], 'DC-070').map((brand) => brand.name), ['Variodoor', 'Düzcedoor']);
});

test('shows Delta and Kılıçlar for the four specified products', () => {
  for (const name of ['Baca Tuğlası', 'Toprak Asmolen', 'Beton Kiremit', 'Toprak Kiremit']) {
    assert.deepEqual(
      withRequestedBrands(name, [{ name: 'Existing' }], 'DCM-050').map((brand) => brand.name),
      ['Delta', 'Kılıçlar'],
      name,
    );
  }
  assert.deepEqual(withRequestedBrands('Seramik Kiremit', [], 'DCM-050').map((brand) => brand.name), ['Kılıç']);
});

test('adds requested brands in order while preserving and deduplicating existing brands', () => {
  assert.deepEqual(withRequestedBrands('İç Cephe Duvar Boyası', [{ name: 'Filli Boya' }]).map((brand) => brand.name), [
    'Jotun', 'Filli Boya', 'DEMİRAY',
  ]);
});

test('matches specified product names without applying brands to unrelated names', () => {
  const cases: Array<[string, string[]]> = [
    ['Çelik Kapı', ['Variodoor', 'Düzcedoor']],
    ['Kapıları', ['Variodoor', 'Düzcedoor']],
    ['Suya Dayanıklı Alçıpan Levha', ['Knauf', 'ABS']],
    ['HEA Profil', ['KARABÜK']],
    ['Kare Kutu Profil', ['KARABÜK']],
    ['Düz Tornavida', ['İzeltaş']],
    ['Sigorta Kutusu', ['Siemens', 'Viko']],
    ['PVC Doğrama Camlar', ['VİNSA']],
  ];
  for (const [name, expected] of cases) {
    assert.deepEqual(withRequestedBrands(name, []).map((brand) => brand.name), [...expected, 'DEMİRAY'], name);
  }
  for (const name of ['Kapitone Kumaş', 'Yıldız Tornavida', 'Dış Cephe Boyası', 'Kutu Profil']) {
    assert.deepEqual(withRequestedBrands(name, [{ name: 'Demiray' }]).map((brand) => brand.name), ['Demiray'], name);
  }
});

test('shows customer-approved brands only for the verified SKU and product ID pairs', () => {
  const cases: Array<[string, string, string[]]> = [
    ['CU-010', 'cmvo5yawv000abcu8x9qe0cz1', ['Askaynak', 'Magmaweld']],
    ['CU-020', 'cmvo5ypin0006zt37kf6xwwts', ['Askaynak', 'Magmaweld']],
    ['CU-030', 'cmvo5z8y0000jzt372ms19mxv', ['Askaynak', 'Magmaweld']],
    ['CU-040', 'cmwi7dhxw0002121ce1smfk6g', ['Askaynak', 'Magmaweld']],
    ['CU-110', 'cmvo61030001mzt37bjy69bwu', ['Askaynak', 'Magmaweld']],
    ['CU-120', 'cmvo60m1f0019zt37kc61mrtx', ['Askaynak', 'Magmaweld']],
    ['CU-210', 'cmw1130ow000frh0mhisjt5xn', ['Askaynak', 'Magmaweld']],
    ['CU-220', 'cmvyyo9nj0006pyh2gpeq4swj', ['Askaynak', 'Magmaweld']],
    ['ZK-080', 'cmv0usktq0006cpybbpy6a04l', ['Çamsan Parke', 'Peli Parke']],
    ['ZK-090', 'cmw7kvsch000nswvdtc4dj5wh', ['Çamsan Parke', 'Peli Parke']],
    ['ZK-100', 'cmv6dh4hy000d14ldkktyjd64', ['Şerifoğlu']],
    ['BW-010', 'cmv0wfg0f0006wdsvwcnqt1i8', ['VitrA', 'E.C.A.']],
    ['BW-020', 'cmv0v40mn000z4k4g02yg3p1k', ['VitrA', 'E.C.A.']],
    ['BW-030', 'cmv0v2go8000m4k4gjfeg17k0', ['VitrA', 'E.C.A.']],
    ['BW-041', 'cmwl4pa1z0003xzw4d8fa5nz4', ['VitrA', 'E.C.A.']],
    ['BW-050', 'cmv0uyykg0006m25achpgbu1w', ['VitrA', 'E.C.A.']],
    ['BW-060', 'cmv0v0fix0019cpyb4a5gwc4h', ['VitrA', 'E.C.A.']],
    ['BW-070', 'cmv0uzocq000b4k4grxf2n53i', ['VitrA', 'E.C.A.']],
    ['Lavabo sıvı sabunluk', 'cmv8g8o5b000j4xtflmtcm38x', ['VitrA', 'E.C.A.']],
    ['BW-080', 'cmv8g7l0200064kkhma8xkinw', ['VitrA', 'E.C.A.']],
    ['BW-090', 'cmv8gdnh50006jizk5jux4k1r', ['VitrA', 'E.C.A.']],
    ['BW-100', 'cmv8gfoow000jjizk0kyki0md', ['VitrA', 'E.C.A.']],
    ['BW-120', 'cmv8g5s8n00064xtfw3lrlovp', ['VitrA', 'E.C.A.']],
    ['BW-130', 'cmv8fzp2y000f6z8lz59hefhy', ['VitrA', 'E.C.A.']],
    ['BW-140', 'cmv8fygk30006efnwplsz1cb2', ['ORKA']],
  ];
  for (const [sku, id, brands] of cases) {
    assert.deepEqual(getRequestedProductBrands({ sku, id }), brands, sku);
    assert.deepEqual(getRequestedProductBrands({ sku, id: 'different-id' }), [], sku);
    assert.deepEqual(getRequestedProductBrands({ sku: 'different-sku', id }), [], sku);
  }
  for (const sku of ['ZK-110', 'ZK-120', 'BW-150', 'BW-160']) {
    assert.deepEqual(getRequestedProductBrands({ sku, id: 'unrelated' }), []);
  }
  assert.deepEqual(getRequestedProductBrands({ sku: 'CU-130', id: 'cmw6ra7z3000612sgwi3hzgxs' }), []);
});

test('shows each electric tool brand in eligible categories', () => {
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools', sku: 'ELAL-040' }, categories), ['Catpower', 'Bosch', 'Osaka']);
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools-child', sku: 'ELAL-050' }, categories), ['Catpower', 'Bosch', 'Osaka']);
});

test('shows İzeltaş and Nippy only for hand-tool categories', () => {
  const manualToolCategories = new Set(['manual-tools', 'manual-tools-child']);
  assert.deepEqual(getManualToolCardBrands({ categoryId: 'manual-tools' }, manualToolCategories), ['İzeltaş', 'Nippy']);
  assert.deepEqual(getManualToolCardBrands({ categoryId: 'manual-tools-child' }, manualToolCategories), ['İzeltaş', 'Nippy']);
  assert.deepEqual(getManualToolCardBrands({ categoryId: 'electric-tools' }, manualToolCategories), []);
  assert.deepEqual(getManualToolCardBrands({ categoryId: null }, manualToolCategories), []);
});

test('excludes the three specified products and unrelated or sample products', () => {
  for (const sku of ['ELAL-010', 'ELAL-020', 'ELAL-030', 'DEV-001']) {
    assert.deepEqual(getElectricToolCardBrands({ categoryId: 'electric-tools', sku }, categories), []);
  }
  assert.deepEqual(getElectricToolCardBrands({ categoryId: 'other', sku: 'ELAL-040' }, categories), []);
  assert.deepEqual(getElectricToolCardBrands({ categoryId: null, sku: 'ELAL-040' }, categories), []);
});

test('preserves ceramic labels but never invents laminate or SPC brands', () => {
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'SER-001' }), ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik']);
  for (const name of ['Laminat Parke', 'Laminant Parke', 'SPC Parke']) {
    assert.deepEqual(getFlooringCardBrands({ name, sku: 'PAR-001' }), []);
    assert.equal(getProductDisplayBrand({ name, sku: 'PAR-001', brand: null }), null);
    const brand = { name: 'Doğrulanmış marka', isActive: true, logo: '/verified-logo.svg' };
    assert.equal(getProductDisplayBrand({ name, sku: 'PAR-001', brand }), brand);
  }
  assert.deepEqual(getFlooringCardBrands({ name: 'Seramik Kaplama', sku: 'DEV-SERAMIK' }), []);
  assert.deepEqual(getFlooringCardBrands({ name: 'Boya', sku: 'BOY-001' }), []);
});

test('hides both supplemental labels and assigned brands on excluded products, including catalog spelling variants', () => {
  for (const name of [
    'Seramik Yapıştırıcı',
    'Seramik Yapıştırıcı Tarağı',
    'seramik yapıştırcı tarağı',
    'SERAMIK YAPISTIRICI TARAGI',
    'Seramik Tokmak',
    'Lamine Parke',
    'Şerifoğlu Lamine Parke',
    'Parke Şiltesi',
    'Parke Kesim Hızarı',
  ]) {
    assert.deepEqual(getFlooringCardBrands({ name, sku: 'OTHER-001' }), [], `${name} should not show flooring/ceramic brands`);
    assert.equal(getProductDisplayBrand({ name, sku: 'OTHER-001', brand: { name: 'Kütahya Seramik', isActive: true } }), null);
    assert.equal(shouldHideProductBrand({ name, sku: 'OTHER-001' }), true);
  }
  for (const sku of ['ZK-020', 'ZK-030', 'ZK-040', 'ZK-100', 'ZK-110', 'ZK-120', 'DEV-001']) {
    assert.equal(getProductDisplayBrand({ name: 'Renamed product', sku, brand: { name: 'Other brand', isActive: true } }), null);
  }
});

test('hides ceramic accessory brands only for the verified products', () => {
  for (const [sku, id, name] of [
    ['ZK-050', 'cmv6h5e8e000jxx5sig7t376s', 'Seramik Artı'],
    ['ZK-060', 'cmv6h15x40006rrm8zzpw2bk0', 'Seramik Kesici'],
    ['ZK-070', 'cmv6h46y60006tcqs7l79ezkb', 'Seramik Takoz & klips'],
  ]) {
    const product = { sku, id, name, brand: { name: 'Existing brand', isActive: true } };
    assert.deepEqual(getFlooringCardBrands(product), []);
    assert.equal(getProductDisplayBrand(product), null);
    assert.deepEqual(getFlooringCardBrands({ ...product, id: 'different-id' }), ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik']);
    assert.equal(getProductDisplayBrand({ ...product, id: 'different-id' }), product.brand);
  }
});

test('does not confuse Lamine category names with Lamine parke products or show inactive brands', () => {
  const brand = { name: 'Şerifoğlu Parke', isActive: true };
  assert.equal(shouldHideProductBrand({ name: 'Lamine', sku: 'OTHER' }), false);
  assert.equal(getProductDisplayBrand({ name: 'Lamine Parke', sku: 'OTHER', brand }), null);
  assert.equal(getProductDisplayBrand({ name: 'Laminat Tezgâh', sku: 'OTHER', brand }), brand);
  assert.equal(getProductDisplayBrand({ name: 'Laminant Parke', sku: 'OTHER', brand: { ...brand, isActive: false } }), null);
});
