export const shoeSku = 'CG-050';
export const shoeModels = [
  {name:'MAX FLEX - 05 AIR Mavi',slug:'baymax-max-flex-05-air-mavi',sku:'BM-MAX-FLEX-05-AIR-MAVI',image:'/images/baymax/air-mavi.webp'},
  {name:'MAX FLEX - 05 AIR Gri',slug:'baymax-max-flex-05-air-gri',sku:'BM-MAX-FLEX-05-AIR-GRI',image:'/images/baymax/air-gri.webp'},
  {name:'BX-01',slug:'baymax-bx-01',sku:'BM-BX-01',image:'/images/baymax/bx-01.webp'},
  {name:'BX-02',slug:'baymax-bx-02',sku:'BM-BX-02',image:'/images/baymax/bx-02.webp'},
  {name:'BX-03',slug:'baymax-bx-03',sku:'BM-BX-03',image:'/images/baymax/bx-03.webp'},
  {name:'BX-07',slug:'baymax-bx-07',sku:'BM-BX-07',image:'/images/baymax/bx-07.webp'},
  {name:'BX-08 ARMOR',slug:'baymax-bx-08-armor',sku:'BM-BX-08-ARMOR',image:'/images/baymax/bx-08.webp'},
];

type Option = {sku:string|null; name:string; price:number|null; stock:number};

export function shoeModel(sku:string|null) {
  return shoeModels.find(m=>sku?.startsWith(m.sku+'-'));
}

export function shoeChoice<T extends Option>(variants:T[], modelSku:string, size:string, grade?:string) {
  const options=variants.filter(v=>v.sku?.startsWith(modelSku+'-'));
  const forSize=options.filter(v=>v.name.endsWith(' / '+size));
  const available=(v:T)=>v.stock>0 && v.price!==null;
  return forSize.find(v=>v.name.endsWith(' / '+grade+' / '+size) && available(v))
    ?? forSize.find(available) ?? options.find(available) ?? options[0];
}

export function shoeGallery<T extends {url:string}>(images:T[], imageUrl:string) {
  const prefix=imageUrl.replace(/\.webp$/,'-');
  return images.filter(i=>i.url===imageUrl || i.url.startsWith(prefix));
}
