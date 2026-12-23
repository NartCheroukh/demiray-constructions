'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { useSiteLocale } from '@/components/store/site-locale-provider';

type Result={id:string; name:string; sku:string; href:string; image:string|null};

export default function SmartSearch({mobile=false}:{mobile?:boolean}) {
  const {translate}=useSiteLocale();
  const id=useId();
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Result[]>([]);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    const q=query.trim();
    if(q.length<2 || !open)return;
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch('/api/search?q='+encodeURIComponent(q),{signal:controller.signal});
        if(!response.ok)return;
        const data=await response.json() as Result[];
        if(!controller.signal.aborted)setResults(data);
      } catch { /* Typing and navigation cancel old requests. */ }
    },250);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[query,open]);
  return <form action="/urunler" className={mobile?'mobile-header-search':'header-search'} style={{position:'relative'}}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}
      onKeyDown={event=>{if(event.key==='Escape')setOpen(false);}}
      onSubmit={()=>setOpen(false)}>
    {mobile&&<Search size={15} aria-hidden="true"/>}
    <input name="q" value={query} maxLength={120} placeholder={translate('Ürün ara...')} aria-label={translate('Ürün ara')}
      aria-controls={open&&results.length?id:undefined} autoComplete="off"
      onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setResults([]);setOpen(true);}}/>
    <button type="submit" aria-label={translate('Ara')}>{mobile?translate('Ara'):<Search size={13}/>}</button>
    {open&&results.length>0&&<div id={id} style={{position:'absolute',insetInlineEnd:0,top:'100%',minWidth:'min(300px, 86vw)',maxWidth:'92vw',zIndex:1000,background:'#161616',color:'#fff',border:'1px solid #b79552',borderRadius:8,boxShadow:'0 8px 30px #0006',padding:8}}>
      {results.map(result=><Link key={result.id} href={result.href} onClick={()=>setOpen(false)} style={{display:'flex',gap:10,alignItems:'center',padding:8,color:'inherit'}}>
        {/* Public catalog image, without triggering the Next optimizer for storage routes. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={result.image||'/product-image-placeholder-dark.svg'} width={44} height={44} alt="" loading="lazy" style={{objectFit:'contain',background:'#fff',borderRadius:4}}/>
        <span><span data-no-translate>{translate(result.name)}</span><small data-no-translate style={{display:'block',opacity:.7}}>{result.sku}</small></span>
      </Link>)}
      <button type="submit" style={{width:'100%',padding:8,color:'inherit'}}>{translate('Tüm Ürünler')}</button>
    </div>}
  </form>;
}
