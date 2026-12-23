export function normalizeSearch(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i').replace(/đ/g, 'd').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/([0-9])\s+(?=mm\b|cm\b|kg\b|m\b)/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Equivalent construction terms across the nine storefront languages.
const groups = [
  ['çimento','cement','أسمنت','اسمنت','zement','ciment','цемент'],
  ['seramik','fayans','ceramic','tile','tiles','keramik','carrelage','céramique','keramika','керамика','ceramică','بلاط','سيراميك'],
  ['çelik','steel','stahl','acier','čelik','челик','oțel','فولاذ','صلب'],
  ['kablo','cable','câble','kabel','kabal','кабл','cablu','كابل','سلك'],
  ['matkap','drill','bohrmaschine','perceuse','bušilica','бушилица','burghiu','مثقاب'],
  ['vida','screw','schraube','vis','vijak','šraf','вијак','șurub','برغي'],
  ['tuğla','brick','ziegel','brique','cigla','opeka','цигла','cărămidă','طوب'],
  ['kontrplak','plywood','sperrholz','contreplaqué','šperploča','шперплоча','placaj','خشب رقائقي'],
  ['yapıştırıcı','adhesive','kleber','colle','ljepilo','lepak','лепак','adeziv','لاصق'],
  ['demir','iron','eisen','fer','željezo','gvožđe','гвожђе','fier','حديد'],
  ['boru','pipe','rohr','tuyau','cijev','cev','цев','țeavă','أنبوب'],
  ['boya','paint','farbe','peinture','boja','боја','vopsea','طلاء'],
  ['alçıpan','drywall','gipskarton','placoplâtre','gipskarton','гипс картон','gips carton','جبس'],
  ['parke','parquet','parkett','parket','паркет','parchet','باركيه'],
].map(group => group.map(normalizeSearch));

function distance(a: string, b: string) {
  let previous = Array.from({length:b.length+1}, (_,i)=>i);
  let earlier = previous;
  for (let i=1;i<=a.length;i++) {
    const row = [i];
    for (let j=1;j<=b.length;j++) {
      row[j] = Math.min(row[j-1]+1, previous[j]+1, previous[j-1]+Number(a[i-1]!==b[j-1]));
      if(i>1 && j>1 && a[i-1]===b[j-2] && a[i-2]===b[j-1]) row[j]=Math.min(row[j], earlier[j-2]+1);
    }
    earlier=previous; previous=row;
  }
  return previous[b.length];
}
function tokenScore(query: string, word: string) {
  if(query===word) return 12;
  if(query.length>=2 && word.startsWith(query)) return 8;
  if (query.length<4 || /\d/.test(query) || /\d/.test(word)) return 0;
  if(query.length>=5 && /^[a-z]+$/.test(query+word) && query.replace(/[aeiou]/g,'')===word.replace(/[aeiou]/g,'')) return 4;
  const tolerance=query.length>=7?2:1;
  if(Math.abs(query.length-word.length)>tolerance) return 0;
  const edits=distance(query,word);
  return edits<=tolerance?6-edits:0;
}

export type SearchDocument = {id:string; name:string; sku:string; fields:string[]; aliases:string[]};
export function rankCatalog(query: string, documents: SearchDocument[]) {
  const normalized=normalizeSearch(query.slice(0,120));
  if (!normalized) return [];
  const terms=normalized.split(' ').slice(0,10);
  const expanded=terms.map(term=>[term,...groups.filter(group=>group.includes(term)).flatMap(group=>group.filter(value=>!value.includes(' ')))]);
  return documents.map(doc=>{
    if(normalized===normalizeSearch(doc.sku)) return {id:doc.id,score:10000};
    const name=normalizeSearch(doc.name);
    const main=[name,...doc.aliases.map(normalizeSearch)];
    const primaryWords=new Set(main.join(' ').split(' '));
    const secondaryWords=new Set(doc.fields.map(normalizeSearch).join(' ').split(' '));
    let score=main.some(field=>field===normalized)?500:main.some(field=>field.includes(normalized))?80:0;
    for(const options of expanded){
      let best=0;
      for(const option of options){
        for(const word of primaryWords) best=Math.max(best,tokenScore(option,word)*3);
        for(const word of secondaryWords) best=Math.max(best,tokenScore(option,word));
      }
      if(!best) return {id:doc.id,score:0};
      score+=best;
    }
    return {id:doc.id,score};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score);
}
