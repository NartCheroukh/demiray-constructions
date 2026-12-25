const upper = ['S','M','L','XL','XXL','XXXL'];
export const vestSku = 'CG-010';
export const vestModels = [
  {
    name: 'Filesiz',
    description: 'Fosforlu renkleri ve reflektör şeritleriyle görünürlüğü artırır. Hafif tasarımı gün boyu rahat kullanım sağlar.',
    features: ['%100 polyester, dayanıklı kumaş', '360° görünürlük sağlayan reflektör şeritler', 'Çok cepli tasarım'],
  },
  {
    name: 'Fileli',
    description: 'Hafif ve nefes alabilen fileli kumaşı sıcak ortamlarda rahatlık sağlar. Fosforlu renkleri ve reflektör şeritleriyle görünürlüğü artırır.',
    features: ['Hava geçiren delikli kumaş', '360° görünürlük sağlayan reflektör şeritler', 'Çok cepli tasarım'],
  },
];
export const vestColors = [
  {name:'Yeşil', swatch:'#c4ed39'},
  {name:'Turuncu', swatch:'#ff762c'},
];
export const vestUses = 'İnşaat, yol çalışmaları ve sanayi alanlarında kullanıma uygundur.';
export const vestGroups = vestModels.flatMap(model => vestColors.map(color => ({
  model, color, sizes:upper, name:model.name+' / '+color.name,
})));
export const vestOptions = vestGroups.flatMap(group => group.sizes.map(size => group.name+' / '+size));
export const vestDescription = vestModels.map(m=>m.name+' — '+m.description+' '+m.features.join(', ')+'.').join('\n\n')+
  '\n\nHer iki model de fosforlu yeşil ve turuncu renk seçenekleriyle sunulur. '+vestUses;

export const coatSku='CG-020';
export const coatColors=[{"name":"Yeşil","swatch":"#c4ed39","code":"YS"},{"name":"Turuncu","swatch":"#ff762c","code":"TR"}];
export const coatSizes=upper;
export const coatOptions=coatColors.flatMap(color=>coatSizes.map(size=>color.name+' / '+size));

export const trouserSku='CG-030';
export const trouserSizes=['32','34','36','38','40','42','44'];
export const trouserColors=[{"name":"Lacivert","swatch":"#263963","code":"LC"},{"name":"Gri","swatch":"#9798a3","code":"GR"}];
const trouserOptions=trouserColors.flatMap(color=>trouserSizes.map(size=>color.name+' / '+size));

export const coverallSku='CG-040';
export const coverallColors=[{"name":"Sarı","swatch":"#ffda26","code":"SR"},{"name":"Turuncu","swatch":"#ff762c","code":"TR"}];
const coverallOptions=coverallColors.flatMap(color=>upper.map(size=>color.name+' / '+size));

export function colorSeries(sku:string) {
  if (sku===coverallSku) return {colors:coverallColors,sizes:upper};
  if (sku===coatSku) return {colors:coatColors,sizes:coatSizes};
  if (sku===trouserSku) return {colors:trouserColors,sizes:trouserSizes};
  return null;
}

export const workwear: Record<string, { sizes: string[]; series: boolean }> = {
  [vestSku]: { sizes: vestOptions, series: false },
  [coatSku]: { sizes: coatOptions, series: true },
  [coverallSku]: { sizes: coverallOptions, series: true },
  [trouserSku]: { sizes: trouserOptions, series: true },
};

export function sizeRule(sku: string) {
  return Object.hasOwn(workwear, sku) ? workwear[sku] : null;
}

export function validSizes(sku: string, counts: number[]) {
  const rule = sizeRule(sku);
  if (!rule || counts.length !== rule.sizes.length || !counts.every(n => Number.isSafeInteger(n) && n >= 0)) return false;
  const sum = counts.reduce((a,b) => a+b,0);
  const perColor=colorSeries(sku)?.sizes.length;
  if (perColor) {
    return sum>0 && sum<=1000 && counts.every((n,i)=>n===counts[i-i%perColor]);
  }
  return sum <= 1000 && (rule.series ? counts[0] > 0 && counts.every(n => n === counts[0]) : sum >= 12);
}

type SizeLine = {
  product: { id: string; sku: string; stockQuantity?: number };
  variant: { id?: string; name: string; productId: string; isActive: boolean } | null;
  variantId: string | null;
  quantity: number;
};
export function sizeCounts(sku: string, lines: SizeLine[]) {
  const rule = sizeRule(sku);
  if (!rule) return null;
  const counts = rule.sizes.map(() => 0);
  for (const {product,variant,variantId,quantity} of lines) {
    if (!variant || !variantId || variant.id !== variantId || !variant.isActive ||
        variant.productId !== product.id || product.sku !== sku ||
        !Number.isSafeInteger(quantity) || quantity <= 0) return null;
    const index = rule.sizes.indexOf(variant.name);
    if (index < 0) return null;
    counts[index] += quantity;
  }
  return validSizes(sku, counts) ? counts : null;
}

export function validWorkwearCart(items: SizeLine[]) {
  const groups = new Map<string, SizeLine[]>();
  for (const item of items) {
    if (!sizeRule(item.product.sku)) continue;
    const group = groups.get(item.product.id) ?? [];
    group.push(item);
    groups.set(item.product.id, group);
  }
  for (const group of groups.values()) {
    const counts = sizeCounts(group[0].product.sku, group);
    if (!counts || counts.reduce((a,b) => a+b,0) > (group[0].product.stockQuantity ?? 1000)) return false;
  }
  return true;
}
