'use client';

import {useSiteLocale} from './site-locale-provider';
import LocalizedPrice from './localized-price';
import type {ProductVariantOption} from './product-variant-experience';
import './shoe-picker.css';

const airColors=[
  {name:'Mavi',slug:'max-flex-05-air-mavi',swatch:'#3275ad'},
  {name:'Gri',slug:'max-flex-05-air-gri',swatch:'#84858a'},
];

export default function ShoePicker({sku,variants,selected,select,pending}:{
  sku:string;
  variants:ProductVariantOption[];
  selected:ProductVariantOption;
  select:(id:string)=>void;
  pending:boolean;
}) {
  const {translate:t}=useSiteLocale();
  const [grade,number]=selected.name.split(' / ');
  const grades=Array.from(new Set(variants.map(v=>v.name.split(' / ')[0])));
  const numbers=variants.filter(v=>v.name.startsWith(grade+' / '));
  const air=sku.startsWith('BM-MAX-FLEX-05-AIR-');
  return <div className="shoe-picker">
    {air && <fieldset>
      <legend>{t('Renk')}</legend>
      <div className="shoe-options">{airColors.map(color=>
        <a key={color.slug} href={'/urun/baymax-'+color.slug}
          aria-current={sku==='BM-'+color.slug.toUpperCase()?'page':undefined}>
          <i style={{backgroundColor:color.swatch}}/>{t(color.name)}
        </a>)}</div>
    </fieldset>}
    <fieldset>
      <legend>{t('Koruma sınıfı')}</legend>
      <div className="shoe-options">{grades.map(code=>{
        const matching=variants.filter(v=>v.name.startsWith(code+' / '));
        const option=matching.find(v=>v.name===code+' / '+number)??matching[0];
        const detail=air?'Kompozit Burun':code==='S1P'||code==='S3'?'Çelik Burun + Çelik Ara Taban':'Çelik Burun';
        return <button type="button" key={code} aria-pressed={grade===code} disabled={pending}
          onClick={()=>select(option.id)}>
          <span data-no-translate>{code}</span>
          {option.price!==null && <strong><LocalizedPrice value={option.price} currency="EUR"/></strong>}
          <small>{t(detail)}</small>
        </button>;
      })}</div>
    </fieldset>
    <fieldset>
      <legend>{t('Numara')}</legend>
      <div className="shoe-numbers">{numbers.map(v=>
        <button type="button" key={v.id} disabled={pending||v.stock<1||v.price===null} data-no-translate
          aria-pressed={v.id===selected.id} onClick={()=>select(v.id)}>{v.name.split(' / ')[1]}</button>
      )}</div>
    </fieldset>
    <p>{t('Kutu adeti')} · 1 {t('çift')} &nbsp; | &nbsp; {t('Koli adeti')} · 10 {t('çift')}</p>
  </div>;
}
