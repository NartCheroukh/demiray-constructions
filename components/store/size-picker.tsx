'use client';

import {useState,useTransition} from 'react';
import {Minus,Plus,ShoppingCart} from 'lucide-react';
import {colorSeries,sizeRule,validSizes,vestColors,vestGroups,vestModels,vestSku,vestUses} from '@/lib/workwear';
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
  const colored = colorSeries(sku);
  const seriesSize = colored?.sizes.length ?? sizes.length;
  const [counts,setCounts]=useState(()=>initial ?? sizes.map((_,i)=>series && i<seriesSize?1:0));
  const vest = sku===vestSku;
  const perGroup=vestGroups[0].sizes.length;
  const firstSelected=vest ? Math.max(0,counts.findIndex(n=>n>0)) : 0;
  const perModel=perGroup*vestColors.length;
  const [modelIndex,setModelIndex]=useState(()=>Math.floor(firstSelected/perModel));
  const model=vestModels[modelIndex];
  const [sizeIndex,setSizeIndex]=useState(()=>firstSelected%perGroup);
  const vestSizes=vestGroups[0].sizes;
  const modelStart=modelIndex*perModel;
  function choose(i:number, size:number) { setModelIndex(i); setSizeIndex(size); setMessage(''); }
  const [message,setMessage]=useState('');
  const [pending,start]=useTransition();
  const total=counts.reduce((sum,n)=>sum+n,0);
  const limits=sizes.map(size=>inventory ? inventory.find(v=>v.name===size)?.stock ?? 0 : stock);
  const available=Math.min(1000,stock);
  const seriesCount=total/seriesSize;
  const maxSeries=Math.min(Math.floor(available/sizes.length),...limits);
  const valid=validSizes(sku,counts) && total<=available && counts.every((n,i)=>n<=limits[i]);
  const unchanged=initial && initial.every((n,i)=>n===counts[i]);

  function update(index:number,n:number) {
    if (!Number.isSafeInteger(n) || n<0 || n>1000) return;
    if (colored) {
      setCounts(counts.map((old,i)=>i>=index && i<index+seriesSize ? n : old));
    } else setCounts(counts.map((old,i)=>series || i===index ? n : old));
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
      <input type="number" inputMode="numeric" aria-label={label} min={min} max={max} step={1} disabled={pending || (max===0 && (!vest || !value))}
        placeholder="0" value={value||''} onFocus={e=>e.currentTarget.select()} onChange={e=>update(index,Number(e.target.value))}/>
      <button type="button" aria-label={label+' '+t('Miktarı artır')} disabled={value>=max || pending || total>=available}
        onClick={()=>update(index,value+1)}><Plus size={14}/></button>
    </div>;
  }
  function colorRow(color:{name:string;swatch:string},index:number,label:string,max:number) {
    return <div className="wear-row coat-color" key={color.name}>
      <strong><span aria-hidden="true" style={{backgroundColor:color.swatch}}/>{t(color.name)}</strong>
      {counter(index,label,0,Math.max(0,max))}
    </div>;
  }

  return <div className="wear">
    <div className="wear-price"><span>{t('Fiyat')} / {t('adet')}</span><strong><LocalizedPrice value={price} currency="EUR"/></strong></div>
    {vest && <>
      <fieldset>
        <legend>{t('Model')}</legend>
        <div className="vest-choices">{vestModels.map((model,i)=>
          <button key={model.name} type="button" disabled={pending} aria-pressed={modelIndex===i}
            onClick={()=>choose(i,sizeIndex)}>{t(model.name)}</button>)}</div>
      </fieldset>
      {!replaceIds && <div className="vest-copy" aria-live="polite">
        <p>{t(model.description)}</p>
        <ul>{model.features.map(line=><li key={line}>{t(line)}</li>)}</ul>
        <p>{t(vestUses)}</p>
      </div>}
    </>}
    <fieldset>
      <legend>{t('Bedenler')}{vest && <small className="vest-current"> · {t(model.name)}</small>}</legend>
      <p>{t(series ? 'Bir seride her bedenden 1 adet bulunur.' : 'Bir beden seçip renklerin yanına adet girin. Model, renk ve bedenleri karıştırabilirsiniz. Toplam en az 12 adet seçin.')}</p>
      {colored ? <>
        <div className="wear-tags">{colored.sizes.map(size=><span key={size} data-no-translate>{size}</span>)}</div>
        <div className="wear-row coat-legend"><strong>{t('Renk')}</strong><strong>{t('Seri sayısı')}</strong></div>
        {colored.colors.map((color,i)=>{
          const first=i*seriesSize;
          const capacity=Math.floor(available/seriesSize)-seriesCount+counts[first];
          const max=Math.min(capacity,...limits.slice(first,first+seriesSize));
          return colorRow(color,first,t(color.name)+' '+t('Seri sayısı'),max);
        })}
      </> : series ? <>
        <div className="wear-tags">{sizes.map(size=><span key={size} data-no-translate>{size}</span>)}</div>
        <div className="wear-row"><strong>{t('Seri sayısı')}</strong>{counter(0,t('Seri sayısı'),1,maxSeries)}</div>
      </> : <>
        <div className="wear-tags vest-sizes">{vestSizes.map((size,i)=>{
          const amount=vestColors.reduce((sum,_,c)=>sum+counts[modelStart+c*perGroup+i],0);
          return <button type="button" key={size} disabled={pending} aria-pressed={sizeIndex===i}
            aria-label={size} data-no-translate onClick={()=>choose(modelIndex,i)}>
            {size}{amount>0 && <small>×{amount}</small>}
          </button>;
        })}</div>
        <div className="wear-row coat-legend"><strong>{t('Renk')}</strong><strong>{t('Adet')} · {vestSizes[sizeIndex]}</strong></div>
        {vestColors.map((color,i)=>{
          const index=modelStart+i*perGroup+sizeIndex;
          const limit=Math.min(available-total+counts[index],limits[index]);
          return colorRow(color,index,t(model.name)+' '+t(color.name)+' '+vestSizes[sizeIndex]+' '+t('adet'),limit);
        })}
      </>}
    </fieldset>
    {vest && total>0 && <div className="vest-breakdown">
      {vestGroups.map((choice,i)=>{
        const selected=counts.slice(i*perGroup,(i+1)*perGroup);
        const amount=selected.reduce((a,b)=>a+b,0);
        if (!amount) return null;
        return <button type="button" key={choice.name} disabled={pending} aria-pressed={model===choice.model && selected[sizeIndex]>0} onClick={()=>choose(Math.floor(i/vestColors.length),selected.findIndex(n=>n>0))}>
          <span>{t(choice.model.name)} / {t(choice.color.name)}
            <small data-no-translate>{selected.flatMap((n,j)=>n ? [choice.sizes[j]+' × '+n] : []).join(' · ')}</small>
          </span>
          <strong>{amount} {t('adet')}</strong>
        </button>;
      })}
    </div>}
    <div className="wear-row" aria-live="polite">
      <span>{series && <>{t('Seri sayısı')} · {seriesCount} · </>}{total} {t('adet')}</span>
      <strong><LocalizedPrice value={Math.round(price*100)*total/100} currency="EUR"/></strong>
    </div>
    {!valid && <p role="status">{colored && total===0 ? t('En az bir renk için bir seri seçin.') : !series && total<12 ? <>{t('Kalan miktar')} · {12-total} {t('adet')}</> : t('Stok ve miktarı kontrol edin.')}</p>}
    <button type="button" className="wear-submit" disabled={!valid || pending || unchanged} onClick={submit}>
      {!replaceIds && <ShoppingCart size={16}/>}{t(pending?'Ekleniyor...':replaceIds?'Güncelle':'Sepete Ekle')}
    </button>
    {message && <p role="status">{t(message)} {message==='Ürün sepete eklendi.' && <a href="/sepet">{t('Sepete Git')}</a>}</p>}
  </div>;
}
