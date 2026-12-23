import { slugify } from './utils';

const electricToolBrands = ['Catpower', 'Bosch', 'Osaka'] as const;
const excludedElectricToolSkus = new Set(['ELAL-010', 'ELAL-020', 'ELAL-030']);
const ceramicBrands = ['Kütahya Seramik', 'VitrA Seramik', 'Yurtbay Seramik'] as const;
const hiddenBrandSkus = new Set(['ZK-020', 'ZK-030', 'ZK-040', 'ZK-100', 'ZK-110', 'ZK-120']);
const hiddenCeramicAccessoryIds: Readonly<Record<string, string>> = {
  'ZK-050': 'cmv6h5e8e000jxx5sig7t376s',
  'ZK-060': 'cmv6h15x40006rrm8zzpw2bk0',
  'ZK-070': 'cmv6h46y60006tcqs7l79ezkb',
};

const requestedBrands = {
  welding: ['Askaynak', 'Magmaweld'],
  flooring: ['Çamsan Parke', 'Peli Parke'],
  engineeredFlooring: ['Şerifoğlu'],
  bathroom: ['VitrA', 'E.C.A.'],
  cabinet: ['ORKA'],
} as const;

const exactSkuBrands: Readonly<Record<string, readonly string[]>> = {
  'KM-050': ['Doka'],
  'KM-060': ['İntek'],
  'KM-030': ['Nippy'],
  'KM-130': ['Nippy'],
  'KM-140': ['Nippy'],
  'KM-210': ['Nippy'],
  'KİM-030': ['Kalekim', 'Sika', 'Demiray'],
  'KİM-040': ['Kalekim', 'Sika', 'Demiray'],
  'KİM-050': ['Kalekim', 'Sika', 'Demiray'],
  'KİM-150': ['Fırat', 'Hakan', 'Dizayn'],
  'KİM-160': ['Fırat', 'Hakan', 'Dizayn'],
  'KİM-170': ['Fırat', 'Hakan', 'Dizayn'],
  'DCM-010': ['Kılıç'],
  'DCM-050': ['Kılıç'],
  'DCM-060': ['Kılıç'],
  'DCM-070': ['Kılıç'],
  'DCM-080': ['Kılıç'],
  'DCM-150': ['Kalekim'],
  'YK-080': ['Kalekim'],
  'DCM-160': ['Kalekim', 'Sika', 'Demiray', 'Onduline'],
  'DCM-170': ['Kalekim', 'Sika', 'Demiray', 'Onduline'],
  'DCM-290': ['Nippy'],
  'DCM-300': ['Nippy'],
  'DCM-310': ['Nippy'],
  'DCM-320': ['Nippy'],
  'DCM-330': ['Nippy'],
  'DCM-340': ['Nippy'],
  'İD-010': ['Demiray', 'Siemens'],
  'İD-020': ['Hes', 'Öznur'],
  'İD-030': ['Hes', 'Demiray'],
  'İD-040': ['Hes', 'Öznur'],
  'İD-050': ['Fırat', 'Hakan', 'Dizayn'],
  'İD-060': ['Fırat', 'Hakan', 'Dizayn'],
  'İD-070': ['Fırat', 'Hakan', 'Dizayn'],
  'DC-010': ['Vinsa', 'Fırat', 'Şişecam'],
  'DC-020': ['Asaş', 'Şişecam'],
  'DC-030': ['Asaş', 'Şişecam'],
  'DC-040': ['Asaş', 'Şişecam'],
  'DC-050': ['Asaş', 'Şişecam'],
  'DC-060': ['Asaş', 'Şişecam'],
  'DC-070': ['Variodoor', 'Düzcedoor'],
  'DC-080': ['Variodoor', 'Düzcedoor'],
  'DC-090': ['Demiray', 'Variodoor', 'Düzcedoor'],
  'DC-120': ['Kütahya', 'Ege', 'Yurtbay'],
  'DC-130': ['Kalekim', 'Onduline'],
  'DC-190': ['Nippy'],
  'DC-200': ['Kalekim', 'Sika', 'Demiray'],
  'DC-270': ['Variodoor', 'Düzcedoor'],
  'İC-040': ['Knauf', 'Bordex'],
  'İC-220': ['Knauf', 'ABS'],
  'İC-211': ['Nippy'],
  'ZK-010': ['Kütahya', 'Ege', 'Yurtbay'],
  'ZK-180': ['Catpower', 'Nippy', 'Demiray'],
  'ELA-020': ['Viko'],
  'ELA-110': ['Variodoor', 'Düzcedoor'],
  'MD-160': ['Variodoor', 'Düzcedoor'],
  'BE-180': ['Knauf', 'ABS'],
  'BE-190': ['Knauf', 'ABS'],
  'CU-050': ['Catpower', 'Demiray'],
};

export function getSkuRequestedBrands(sku: string): readonly string[] {
  if (exactSkuBrands[sku]) return exactSkuBrands[sku];
  if (/^ELAL-/i.test(sku)) {
    const code = Number(sku.replace(/^ELAL-(?:ELAL-)?/i, '').replace(/\D.*$/, ''));
    if (Number.isFinite(code) && code >= 40) return ['Catpower', 'Bosch', 'Osaka'];
  }
  if (/^EAL-/i.test(sku) || /^BE-/i.test(sku)) {
    if (sku === 'BE-180' || sku === 'BE-190') return exactSkuBrands[sku];
    return ['Nippy'];
  }
  return [];
}

const requestedProductBrands: Readonly<Record<string, { id: string; brands: readonly string[] }>> = {
  'CU-010': { id: 'cmvo5yawv000abcu8x9qe0cz1', brands: requestedBrands.welding },
  'CU-020': { id: 'cmvo5ypin0006zt37kf6xwwts', brands: requestedBrands.welding },
  'CU-030': { id: 'cmvo5z8y0000jzt372ms19mxv', brands: requestedBrands.welding },
  'CU-040': { id: 'cmwi7dhxw0002121ce1smfk6g', brands: requestedBrands.welding },
  'CU-110': { id: 'cmvo61030001mzt37bjy69bwu', brands: requestedBrands.welding },
  'CU-120': { id: 'cmvo60m1f0019zt37kc61mrtx', brands: requestedBrands.welding },
  'CU-210': { id: 'cmw1130ow000frh0mhisjt5xn', brands: requestedBrands.welding },
  'CU-220': { id: 'cmvyyo9nj0006pyh2gpeq4swj', brands: requestedBrands.welding },
  'ZK-080': { id: 'cmv0usktq0006cpybbpy6a04l', brands: requestedBrands.flooring },
  'ZK-090': { id: 'cmw7kvsch000nswvdtc4dj5wh', brands: requestedBrands.flooring },
  'ZK-100': { id: 'cmv6dh4hy000d14ldkktyjd64', brands: requestedBrands.engineeredFlooring },
  'BW-010': { id: 'cmv0wfg0f0006wdsvwcnqt1i8', brands: requestedBrands.bathroom },
  'BW-020': { id: 'cmv0v40mn000z4k4g02yg3p1k', brands: requestedBrands.bathroom },
  'BW-030': { id: 'cmv0v2go8000m4k4gjfeg17k0', brands: requestedBrands.bathroom },
  'BW-041': { id: 'cmwl4pa1z0003xzw4d8fa5nz4', brands: requestedBrands.bathroom },
  'BW-050': { id: 'cmv0uyykg0006m25achpgbu1w', brands: requestedBrands.bathroom },
  'BW-060': { id: 'cmv0v0fix0019cpyb4a5gwc4h', brands: requestedBrands.bathroom },
  'BW-070': { id: 'cmv0uzocq000b4k4grxf2n53i', brands: requestedBrands.bathroom },
  'Lavabo sıvı sabunluk': { id: 'cmv8g8o5b000j4xtflmtcm38x', brands: requestedBrands.bathroom },
  'BW-080': { id: 'cmv8g7l0200064kkhma8xkinw', brands: requestedBrands.bathroom },
  'BW-090': { id: 'cmv8gdnh50006jizk5jux4k1r', brands: requestedBrands.bathroom },
  'BW-100': { id: 'cmv8gfoow000jjizk0kyki0md', brands: requestedBrands.bathroom },
  'BW-120': { id: 'cmv8g5s8n00064xtfw3lrlovp', brands: requestedBrands.bathroom },
  'BW-130': { id: 'cmv8fzp2y000f6z8lz59hefhy', brands: requestedBrands.bathroom },
  'BW-140': { id: 'cmv8fygk30006efnwplsz1cb2', brands: requestedBrands.cabinet },
};

export function formatBrandName(name: string): string {
  return name.toLocaleLowerCase('tr-TR');
}

export function withRequestedBrands<T extends { name: string }>(productName: string, brands: readonly T[], sku = ''): Array<T | { name: string; logo: null }> {
  const words = slugify(productName).split('-');
  const isDoor = words.some((word) => /^kapi(?:lar|lari|si|nin|ya|yi)?$/.test(word));
  const isPhotocellDoor = isDoor && words.some((word) => /^fotosel(?:li)?$/.test(word));
  const isDoorHinge = isDoor && words.some((word) => /^mentese(?:si|leri|ler)?$/.test(word));
  const isRedBrick = !words.some((word) => /^(?:gazbeton|bims|yapistir)/.test(word)) &&
    ((words.includes('kirmizi') || words.includes('toprak') || words.includes('klinker')) &&
      words.some((word) => /^tugla(?:si|lar|lari)?$/.test(word)) ||
      /^baca-tugla(?:si)?$/.test(words.join('-')));
  const isClayAsmolen = words.includes('toprak') && words.includes('asmolen') &&
    !words.some((word) => /^(?:bims|kopuk)/.test(word));
  const isPicturedProduct = isClayAsmolen || /^(?:baca-tugla(?:si)?|(?:beton|toprak)-kiremit)$/.test(words.join('-'));
  const replacementBrands = isPicturedProduct
    ? ['Delta', 'Kılıçlar']
    : isRedBrick
    ? ['Delta Tuğla', 'Kılıç Tuğla']
    : isDoorHinge ? ['Kale', 'Demiray']
    : isPhotocellDoor ? ['Asaş', 'Demiray'] : getSkuRequestedBrands(sku);
  if (replacementBrands.length) {
    const result: Array<T | { name: string; logo: null }> = [];
    const seen = new Set<string>();
    for (const name of replacementBrands) {
      const existing = brands.find((brand) => brand.name.trim().toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
      const key = name.trim().toLocaleLowerCase('tr-TR');
      if (!seen.has(key)) {
        seen.add(key);
        result.push(existing ?? { name, logo: null });
      }
    }
    return result;
  }
  const has = (word: string) => words.includes(word);
  const startsWith = (word: string) => words.some((item) => item.startsWith(word));
  const requested: string[] = [];

  if (isDoor) requested.push('Variodoor', 'Düzcedoor');
  if (startsWith('alcipan')) requested.push('Knauf', 'ABS');
  if (has('hea') || (has('kare') && has('kutu') && startsWith('profil'))) requested.push('KARABÜK');
  if (has('duz') && startsWith('tornavida')) requested.push('İzeltaş');
  if (has('sigorta') && startsWith('kutu')) requested.push('Siemens', 'Viko');
  if (has('ic') && has('cephe') && startsWith('boya')) requested.push('Jotun', 'Filli Boya');
  if (has('pvc') && startsWith('dograma') && startsWith('cam')) requested.push('VİNSA');

  const result: Array<T | { name: string; logo: null }> = [];
  const seen = new Set<string>();
  const add = (brand: T | { name: string; logo: null }) => {
    const key = brand.name.trim().toLocaleLowerCase('tr-TR');
    if (!seen.has(key)) {
      seen.add(key);
      result.push(brand);
    }
  };
  for (const name of requested) {
    const existing = brands.find((brand) => brand.name.trim().toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
    add(existing ?? { name, logo: null });
  }
  brands.forEach(add);
  add({ name: 'DEMİRAY', logo: null });
  return result;
}

export function getRequestedProductBrands(product: { id: string; sku: string }): readonly string[] {
  const entry = requestedProductBrands[product.sku];
  return entry?.id === product.id ? entry.brands : [];
}

export function shouldHideProductBrand(product: { id?: string; name: string; sku: string }): boolean {
  if (product.sku.startsWith('DEV-') || hiddenBrandSkus.has(product.sku)) return true;
  if (product.id && hiddenCeramicAccessoryIds[product.sku] === product.id) return true;
  const name = slugify(product.name);
  return (name.includes('seramik') && ['yapistir', 'tarak', 'tarag', 'tokmak'].some((term) => name.includes(term))) ||
    (name.includes('parke') && ['lamine', 'silte', 'kesim-hizar'].some((term) => name.includes(term)));
}

export function getProductDisplayBrand<T extends { name: string; isActive: boolean }>(
  product: { id?: string; name: string; sku: string; brand?: T | null },
): T | null {
  return !shouldHideProductBrand(product) && product.brand?.isActive ? product.brand : null;
}

export function getElectricToolCardBrands(
  product: { categoryId: string | null; sku: string },
  electricToolCategoryIds: ReadonlySet<string>,
): readonly string[] {
  if (!product.categoryId || !electricToolCategoryIds.has(product.categoryId) ||
      product.sku.startsWith('DEV-') || excludedElectricToolSkus.has(product.sku)) {
    return [];
  }
  return electricToolBrands;
}

export function getManualToolCardBrands(
  product: { categoryId: string | null },
  manualToolCategoryIds: ReadonlySet<string>,
): readonly string[] {
  return product.categoryId && manualToolCategoryIds.has(product.categoryId)
    ? ['İzeltaş', 'Nippy']
    : [];
}

export function getFlooringCardBrands(product: { id?: string; name: string; sku: string }): readonly string[] {
  if (shouldHideProductBrand(product)) return [];

  const name = product.name.toLocaleLowerCase('tr-TR');
  if (name.includes('seramik')) return ceramicBrands;
  return [];
}
