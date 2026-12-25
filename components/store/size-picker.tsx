'use client';

import {useState,useTransition} from 'react';
import {Minus,Plus,ShoppingCart} from 'lucide-react';
import {sizeRule,validSizes} from '@/lib/workwear';
import {saveSizes} from '@/app/sepet/actions';
import {useSiteLocale} from './site-locale-provider';
import LocalizedPrice from './localized-price';
import './size-picker.css';

type Props = {
  sku:string; productId:string; price:number; stock:number;
  inventory?: {name:string;stock:number}[];
  initial?: number[]; replaceIds?: string[];
};

export default function SizePicker({sku,productId,price,stock,inventory,initial,replaceIds}:Props) {
  const {translate:t}=useSiteLocale();
  const {sizes,series}=sizeRule(sku)!;
  const [counts,setCounts]=useState(()=>initial ?? sizes.map(()=>series?1:0));
  const [message,setMessage]=useState('');
  const [pending,start]=useTransition();
  const total=counts.reduce((sum,n)=>sum+n,0);
  const limits=sizes.map(size=>inventory ? inventory.find(v=>v.name===size)?.stock ?? 0 : stock);
  const available=Math.min(1000,stock);
  const maxSeries=Math.min(Math.floor(available/sizes.length),...limits);
  const valid=validSizes(sku,counts) && total<=available && counts.every((n,i)=>n<=limits[i]);
  const unchanged=initial && initial.every((n,i)=>n===counts[i]);

  function update(index:number,n:number) {
    if (!Number.isSafeInteger(n) || n<0 || n>1000) return;
    setCounts(counts.map((old,i)=>series || i===index ? n : old));
    setMessage('');
  }
  function submit() {
    if (!valid || pending) return;
    start(async()=>{
      const result=await saveSizes(productId,counts,replaceIds);
      setMessage(result.error || (replaceIds ? 'Sepet güncellendi.' : 'Ürün sepete eklendi.'));
      if (!result.error && !replaceIds) window.dispatchEvent(new CustomEvent('demiray:cart-added',{
        detail:{text:t('Ürün sepete eklendi.'),link:t('Sepete Git')},
      }));
    });
  }

  function counter(index:number,label:string,min:number,max:number) {
    const value=counts[index];
    return <div className="wear-step">
      <button type="button" aria-label={label+' '+t('Miktarı azalt')} disabled={value<=min || pending}
        onClick={()=>update(index,value-1)}><Minus size={14}/></button>
      <input type="number" inputMode="numeric" aria-label={label} min={min} max={max} step={1} disabled={pending || max===0}
        placeholder="0" value={value||''} onFocus={e=>e.currentTarget.select()} onChange={e=>update(index,Number(e.target.value))}/>
      <button type="button" aria-label={label+' '+t('Miktarı artır')} disabled={value>=max || pending || total>=available}
        onClick={()=>update(index,value+1)}><Plus size={14}/></button>
    </div>;
  }
  return <div className="wear">
    <div className="wear-price"><span>{t('Fiyat')} / {t('adet')}</span><strong><LocalizedPrice value={price} currency="EUR"/></strong></div>
    <fieldset>
      <legend>{t('Bedenler')}</legend>
      <p>{t(series ? 'Bir seride her bedenden 1 adet bulunur.' : 'Bedenleri karıştırabilirsiniz. En az 12 adet seçin.')}</p>
      {series ? <>
        <div className="wear-tags">{sizes.map(size=><span key={size} data-no-translate>{size}</span>)}</div>
        <div className="wear-row"><strong>{t('Seri sayısı')}</strong>{counter(0,t('Seri sayısı'),1,maxSeries)}</div>
      </> : <div className="wear-sizes">{sizes.map((size,i)=><div key={size}>
        <strong data-no-translate>{size}</strong>{counter(i,size,0,limits[i])}
      </div>)}</div>}
    </fieldset>
    <div className="wear-row" aria-live="polite">
      <span>{series && <>{counts[0]} {t('seri')} · </>}{total} {t('adet')}</span>
      <strong><LocalizedPrice value={Math.round(price*100)*total/100} currency="EUR"/></strong>
    </div>
    {!valid && <p role="status">{!series && total<12 ? <>{t('Kalan miktar')} · {12-total} {t('adet')}</> : t('Stok ve miktarı kontrol edin.')}</p>}
    <button type="button" className="wear-submit" disabled={!valid || pending || unchanged} onClick={submit}>
      {!replaceIds && <ShoppingCart size={16}/>}{t(pending?'Ekleniyor...':replaceIds?'Güncelle':'Sepete Ekle')}
    </button>
    {message && <p role="status">{t(message)} {message==='Ürün sepete eklendi.' && <a href="/sepet">{t('Sepete Git')}</a>}</p>}
  </div>;
}
