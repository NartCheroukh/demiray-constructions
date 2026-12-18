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

export function withRequestedBrands<T extends { name: string }>(productName: string, brands: readonly T[]): Array<T | { name: string; logo: null }> {
  const words = slugify(productName).split('-');
  const has = (word: string) => words.includes(word);
  const startsWith = (word: string) => words.some((item) => item.startsWith(word));
  const requested: string[] = [];

  if (words.some((word) => /^kapi(?:lar|lari|si|nin|ya|yi)?$/.test(word))) requested.push('Variodoor', 'Düzcedoor');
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

export function getFlooringCardBrands(product: { id?: string; name: string; sku: string }): readonly string[] {
  if (shouldHideProductBrand(product)) return [];

  const name = product.name.toLocaleLowerCase('tr-TR');
  if (name.includes('seramik')) return ceramicBrands;
  return [];
}
