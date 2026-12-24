'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { useSiteLocale } from '@/components/store/site-locale-provider';
import { storefrontCopy } from '@/lib/storefront-copy';

type Result = { id:string; name:string; sku:string; href:string; image:string|null };

export default function SmartSearch({mobile=false}:{mobile?:boolean}) {
  const {translate,locale}=useSiteLocale();
  const copy=storefrontCopy[locale];
  const router=useRouter();
  const id=useId();
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Result[]>([]);
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState(-1);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const q=query.trim();
  const visible=open&&q.length>=2;
  const expanded=visible&&results.length>0;

  function close(){
    setOpen(false);
    setActive(-1);
  }
  useEffect(()=>{
    if(!visible)return;
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch('/api/search?q='+encodeURIComponent(q),{signal:controller.signal});
        if(!response.ok)throw new Error('Search unavailable');
        const data=await response.json() as Result[];
        if(controller.signal.aborted)return;
        setResults(data);
        setState('ready');
      } catch {
        if(controller.signal.aborted)return;
        setResults([]);
        setState('error');
      }
    },250);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[q,visible]);
  const status=state==='loading'?copy.searching:state==='error'?copy.unavailable:copy.empty;

  return <form action="/urunler" role="search" className={mobile?'mobile-header-search':'header-search'} style={{position:'relative'}}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close();}}
      onKeyDown={event=>{if(event.key==='Escape')close();}}
      onSubmit={close}>
    {mobile&&<Search size={15} aria-hidden="true"/>}
    <input name="q" value={query} maxLength={120} placeholder={translate('Ürün ara...')} aria-label={translate('Ürün ara')}
      role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded?id:undefined}
      aria-activedescendant={expanded&&results[active]?id+'-'+active:undefined} autoComplete="off"
      onKeyDown={event=>{
        if(event.nativeEvent.isComposing)return;
        if((event.key==='ArrowDown'||event.key==='ArrowUp')&&results.length){
          event.preventDefault();
          const next=event.key==='ArrowDown'?(active+1)%results.length:active<=0?results.length-1:active-1;
          setOpen(true);
          setActive(next);
          requestAnimationFrame(()=>document.getElementById(id+'-'+next)?.scrollIntoView({block:'nearest'}));
        }else if(event.key==='Enter'&&expanded&&results[active]){
          event.preventDefault();
          router.push(results[active].href);
          close();
        }
      }}
      onFocus={()=>setOpen(true)} onChange={e=>{
        if(e.target.value.trim()!==q){setResults([]);setState('loading');}
        setQuery(e.target.value);setActive(-1);setOpen(true);
      }}/>
    <button type="submit" aria-label={translate('Ara')}>{mobile?translate('Ara'):<Search size={13}/>}</button>
    {visible&&<div data-no-translate className="store-suggestions">
      {!results.length?<div role="status" style={{padding:10}}>{status}</div>:<>
        <div id={id} role="listbox" aria-label={translate('Ürünler')}>
          {results.map((result,index)=><Link key={result.id} href={result.href} prefetch={false}
            id={id+'-'+index} role="option" aria-selected={index===active} tabIndex={-1}
            onClick={close} onMouseDown={event=>event.preventDefault()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.image||'/product-image-placeholder-dark.svg'} width={44} height={44} alt="" loading="lazy" style={{objectFit:'contain',background:'#fff',borderRadius:4}}/>
            <span>{translate(result.name)}<small dir="ltr" style={{display:'block',opacity:.75}}>{result.sku}</small></span>
          </Link>)}
        </div>
        <Link href={'/urunler?q='+encodeURIComponent(q)} prefetch={false} onClick={close}>{copy.results}</Link>
      </>}
    </div>}
  </form>;
}
