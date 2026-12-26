'use client';

import {useState,useTransition} from 'react';
import {Minus,Plus,ShoppingCart} from 'lucide-react';
import {sizeRule,validSizes,vestModels,vestSku,vestUses} from '@/lib/workwear';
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
  const {sizes,labels,colors,minimum}=sizeRule(sku)!;
  const vest=sku===vestSku;
  const [counts,setCounts]=useState(()=>initial ?? sizes.map(()=>0));
  const limits=sizes.map(size=>inventory ? inventory.find(v=>v.name===size)?.stock ?? 0 : stock);
  const available=Math.min(1000,stock);
  const total=counts.reduce((sum,n)=>sum+n,0);
  const groupSize=labels.length;
  const colorCount=colors.length || 1;
  const [group,setGroup]=useState(()=>{
    const first=counts.findIndex(n=>n>0);
    return Math.floor(Math.max(0,first>=0 ? first : limits.findIndex(n=>n>0))/groupSize);
  });
  const modelIndex=Math.floor(group/colorCount);
  const model=vestModels[modelIndex];
  const [message,setMessage]=useState('');
  const [pending,start]=useTransition();
  const [editing,setEditing]=useState<number|null>(null);
  const valid=validSizes(sku,counts) && total<=available && counts.every((n,i)=>n<=limits[i]);
  const unchanged=initial && initial.every((n,i)=>n===counts[i]);

  function update(index:number,n:number) {
    if (!Number.isSafeInteger(n) || n<0 || n>1000) return;
    setCounts(previous=>previous.map((old,i)=>i===index ? n : old));
    setMessage('');
  }
  function choose(next:number) {
    setGroup(next);
    setMessage('');
  }
  function submit() {
    if (!valid || pending || unchanged) return;
    start(async()=>{
      const result=await saveSizes(productId,counts,replaceIds);
      setMessage(result.error || (replaceIds ? 'Sepet güncellendi.' : 'Ürün sepete eklendi.'));
      if (!result.error && !replaceIds) setCounts(sizes.map(()=>0));
      if (!result.error && !replaceIds) window.dispatchEvent(new CustomEvent('demiray:cart-added',{
        detail:{text:t('Ürün sepete eklendi.'),link:t('Sepete Git')},
      }));
    });
  }

  function counter(index:number) {
    const value=counts[index];
    const label=t(sizes[index])+' '+t('adet');
    const max=Math.max(0,Math.min(limits[index],available-total+value));
    return <div className="wear-row wear-item" key={sizes[index]}>
      <bdi>{t(sizes[index])}</bdi>
      <div className="wear-step">
        <button type="button" aria-label={label+' '+t('Miktarı azalt')} disabled={!value || pending}
          onClick={()=>update(index,value-1)}><Minus size={14}/></button>
        <input type="number" inputMode="numeric" aria-label={label} min={0} max={max} step={1}
          disabled={pending} placeholder="0" value={value||''} aria-invalid={value>max}
          onFocus={e=>{setEditing(index);e.currentTarget.select();}} onBlur={()=>setEditing(null)}
          onChange={e=>update(index,Number(e.target.value))}/>
        <button type="button" aria-label={label+' '+t('Miktarı artır')} disabled={value>=max || pending}
          onClick={()=>update(index,value+1)}><Plus size={14}/></button>
      </div>
    </div>;
  }

  return <div className="wear">
    <div className="wear-price"><span>{t('Fiyat')} / {t('adet')}</span><strong><LocalizedPrice value={price} currency="EUR"/></strong></div>
    {vest && <>
      <fieldset>
        <legend>{t('Model')}</legend>
        <div className="vest-choices">{vestModels.map((model,i)=>
          <button key={model.name} type="button" disabled={pending} aria-pressed={modelIndex===i}
            onClick={()=>choose(i*colorCount+group%colorCount)}>{t(model.name)}</button>)}</div>
      </fieldset>
      {!replaceIds && <div className="vest-copy" aria-live="polite">
        <p>{t(model.description)}</p>
        <ul>{model.features.map(line=><li key={line}>{t(line)}</li>)}</ul>
        <p>{t(vestUses)}</p>
      </div>}
    </>}
    {colors.length>0 && <fieldset>
      <legend>{t('Renk')}</legend>
      <div className="vest-choices">{colors.map((color,i)=>
        <button type="button" key={color.name} disabled={pending} aria-pressed={group%colorCount===i}
          onClick={()=>choose(modelIndex*colorCount+i)}>
          <span className="wear-swatch" aria-hidden="true" style={{backgroundColor:color.swatch}}/>
          {t(color.name)}
        </button>)}</div>
    </fieldset>}
    <fieldset>
      <legend>{t('Bedenler')}</legend>
      <p>{t('Birden fazla beden seçebilir, her bedenin adedini ayrı ayrı ayarlayabilirsiniz.')}</p>
      {vest && <p>{t('Model, renk ve bedenleri karıştırabilirsiniz. Toplam en az 12 adet seçin.')}</p>}
      <div className="wear-tags vest-sizes">{labels.map((size,i)=>{
        const index=group*groupSize+i;
        const value=counts[index];
        return <button type="button" key={size} disabled={pending || (!value && (limits[index]<=0 || total>=available))}
          aria-pressed={value>0} aria-label={size} data-no-translate
          onClick={()=>update(index,value ? 0 : 1)}>
          {size}{value>0 && <small>×{value}</small>}
        </button>;
      })}</div>
    </fieldset>
    {(total>0 || editing!==null) && <div className="wear-items">
      {counts.map((n,i)=>n>0 || editing===i ? counter(i) : null)}
    </div>}
    <div className="wear-row" aria-live="polite">
      <span>{total} {t('adet')}</span>
      <strong><LocalizedPrice value={Math.round(price*100)*total/100} currency="EUR"/></strong>
    </div>
    {!valid && <p role="status">{total<minimum && available>=minimum && limits.some(n=>n>0)
      ? <>{t('Kalan miktar')} · {minimum-total} {t('adet')}</> : t('Stok ve miktarı kontrol edin.')}</p>}
    <button type="button" className="wear-submit" disabled={!valid || pending || unchanged} onClick={submit}>
      {!replaceIds && <ShoppingCart size={16}/>}{t(pending?'Ekleniyor...':replaceIds?'Güncelle':'Sepete Ekle')}
    </button>
    {message && <p role="status">{t(message)} {message==='Ürün sepete eklendi.' && <a href="/sepet">{t('Sepete Git')}</a>}</p>}
  </div>;
}
