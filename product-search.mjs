import {DatabaseSync} from 'node:sqlite';
import {publicPage,searchSource} from './public-page.mjs';
import {publicListings} from './public-discounts.mjs';

export function createProductSearch(database,read=publicPage,getSnapshot=async()=>({sources:[]})) {
  const db=new DatabaseSync(database);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, checked TEXT NOT NULL, product TEXT NOT NULL); CREATE INDEX IF NOT EXISTS recent ON items(checked);');
  const save=db.prepare('INSERT INTO items VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET product=excluded.product, checked=excluded.checked WHERE excluded.checked>=items.checked');
  const cache=new Map(),pending=new Map();
  async function lookup(query) {
    const snapshot=await getSnapshot();
    const stores=await Promise.all(['AliExpress','Temu'].map(async retailer=>{
      try{
        const source=searchSource(retailer,query);
        const recent=snapshot.sources.find(s=>s.url===source.url && s.status==='connected' &&
          Date.now()-Date.parse(s.attemptedAt)<30*60000 && Date.now()-Date.parse(s.checkedAt)<86400000);
        const requests=[];
        if(!recent)requests.push(source);
        if(retailer==='AliExpress'){
          const url=new URL(source.url);
          url.searchParams.set('SortType','price_asc');
          requests.push({...source,url:url.href});
        }
        const records=new Map((recent?.products || []).filter(p=>p.checkedAt===recent.checkedAt).map(p=>[p.id,p]));
        const responses=await Promise.allSettled(requests.map(async listingSource=>
          publicListings(listingSource,await read(listingSource))));
        let status=recent?'recent':'unavailable';
        for(const result of responses){
          if(result.status!=='fulfilled')continue;
          status='checked';
          for(const item of result.value){
            if(!records.has(item.id)||records.get(item.id).checkedAt<=item.checkedAt)records.set(item.id,item);
          }
        }
        const products=[...records.values()];
        for(const p of products)save.run(p.id,p.checkedAt,JSON.stringify(p));
        return {retailer,status,products};
      }catch{return {retailer,status:'unavailable',products:[]};}
    }));
    const ok=stores.every(s=>s.status!=='unavailable');
    if(cache.size>=150)cache.delete(cache.keys().next().value);
    cache.set(query,{expires:Date.now()+(ok?30:2)*60000,stores});
    return stores;
  }
  return async function serve(req,res,url){
    const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    if(req.method!=='GET')return reply(405,{error:'Use GET.'});
    if(url.pathname==='/api/search/index'){
      const rows=db.prepare('SELECT product FROM items WHERE checked>=? ORDER BY checked DESC LIMIT 3500').all(new Date(Date.now()-7*86400000).toISOString());
      return reply(200,{products:rows.map(r=>JSON.parse(r.product))});
    }
    const query=(url.searchParams.get('q')||'').trim().replace(/\s+/g,' ').toLowerCase();
    if(query.length<2||query.length>80||!/^[\p{L}\p{N}\s.'+&()-]+$/u.test(query))return reply(400,{error:'Use a product name of 2 to 80 characters.'});
    if(cache.get(query)?.expires>Date.now())return reply(200,{stores:cache.get(query).stores});
    if(!pending.has(query)){
      if(pending.size>=4)return reply(429,{error:'Store search is busy. Try again shortly.'});
      pending.set(query,lookup(query).finally(()=>pending.delete(query)));
    }
    return reply(200,{stores:await pending.get(query)});
  };
}
