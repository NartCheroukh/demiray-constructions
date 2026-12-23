import { NextResponse } from 'next/server';
import { searchCatalog } from '@/lib/catalog-search-server';
import { getProductHref } from '@/lib/product-links';

export async function GET(request:Request){
  const q=new URL(request.url).searchParams.get('q')?.trim().slice(0,120)??'';
  if(q.length<2) return NextResponse.json([]);
  try {
    const products=await searchCatalog(q);
    return NextResponse.json(products.slice(0,6).map(p=>({id:p.id,name:p.name,sku:p.sku,href:getProductHref(p.slug),image:p.images[0]?.url??null})),
      {headers:{'Cache-Control':'public, max-age=20, stale-while-revalidate=40'}});
  } catch(error) {
    console.error('Catalog search unavailable',error);
    return NextResponse.json([], {status:503});
  }
}
