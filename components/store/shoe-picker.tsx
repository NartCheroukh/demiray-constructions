'use client';

import {useSiteLocale} from './site-locale-provider';
import LocalizedPrice from './localized-price';
import type {ProductVariantOption} from './product-variant-experience';
import './shoe-picker.css';

import {shoeChoice,shoeModel,shoeModels} from '@/lib/shoe-models';
import ResilientImage from './resilient-image';

type ShoePickerProps = {
  variants:ProductVariantOption[];
  selected:ProductVariantOption;
  select:(id:string)=>void;
  pending:boolean;
};

export function ShoeNumbers({variants,selected,select,pending}:ShoePickerProps) {
  const {translate:t}=useSiteLocale();
  return <fieldset>
    <legend>{t('Numara')}</legend>
    <div className="shoe-numbers">{variants.map(v=>
      <button type="button" key={v.id} disabled={pending||v.stock<1||v.price===null} data-no-translate
        aria-pressed={v.id===selected.id} onClick={()=>select(v.id)}>{v.name.split(' / ').at(-1)}</button>
    )}</div>
  </fieldset>;
}

export default function ShoePicker({variants,selected,select,pending}:ShoePickerProps) {
  const {translate:t}=useSiteLocale();
  const model=shoeModel(selected.sku);
  const [,grade,number]=selected.name.split(' / ');
  const options=variants.filter(v=>shoeModel(v.sku)===model);
  const grades=Array.from(new Set(options.map(v=>v.name.split(' / ')[1])));
  const numbers=options.filter(v=>v.name.split(' / ')[1]===grade);
  const air=model?.sku.startsWith('BM-MAX-FLEX-');
  return <div className="shoe-picker">
    <fieldset>
      <legend>{t('Model')}</legend>
      <div className="shoe-models">{shoeModels.map(choice=>{
        const target=shoeChoice(variants,choice.sku,number,grade);
        if(!target) return null;
        return <button type="button" key={choice.sku} aria-pressed={model===choice}
          disabled={pending} onClick={()=>select(target.id)}>
          <ResilientImage src={target.imageUrl??choice.image} fallbackSrc="/product-image-placeholder-dark.svg"
            alt="" width={84} height={62} />
          <span dir="ltr" data-no-translate>{t(choice.name)}</span>
          {target.price!==null && <strong><LocalizedPrice value={target.price} currency="EUR"/></strong>}
        </button>;
      })}</div>
    </fieldset>
    <fieldset>
      <legend>{t('Koruma sınıfı')}</legend>
      <div className="shoe-options">{grades.map(code=>{
        const matching=options.filter(v=>v.name.split(' / ')[1]===code);
        const option=matching.find(v=>v.name.endsWith(' / '+code+' / '+number))??matching[0];
        const detail=air?'Kompozit Burun':code==='S1P'||code==='S3'?'Çelik Burun + Çelik Ara Taban':'Çelik Burun';
        return <button type="button" key={code} aria-pressed={grade===code} disabled={pending}
          onClick={()=>select(option.id)}>
          <span data-no-translate>{code}</span>
          <small>{t(detail)}</small>
        </button>;
      })}</div>
    </fieldset>
    <ShoeNumbers variants={numbers} selected={selected} select={select} pending={pending}/>
    <p>{t('Kutu adeti')} · {t('1 çift')} &nbsp; | &nbsp; {t('Koli adeti')} · {t('10 çift')}</p>
  </div>;
}
