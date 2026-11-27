import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {publicPage, salePages} from '../lib/public-page.mjs';
import {publicListings} from '../lib/public-discounts.mjs';
import {serializeCatalogue} from '../lib/catalog.mjs';

const output = fileURLToPath(new URL('../dist/public-deals.js', import.meta.url));
const prefix = 'window.DEALROOM_PUBLIC_DEALS = ';
const catalogFile=path.join(path.dirname(output),'catalog.js');
function parseCatalogue(text){
  const match=text.match(/window\.DEALROOM_CATALOG\s*=\s*([\s\S]*);\s*$/);
  const catalogue=JSON.parse(match?.[1]);
  if(catalogue.version!==1 || !Array.isArray(catalogue.products))throw Error('Invalid catalogue');
  return catalogue;
}
export async function archiveListings(products,previousDeployment=[]){
  const catalogue=parseCatalogue(await fs.readFile(catalogFile,'utf8'));
  const items=new Map();
  for(const item of [...catalogue.products,...previousDeployment,...products]){
    const old=items.get(item.id);
    if(!old || Date.parse(item.checkedAt)>=Date.parse(old.checkedAt))items.set(item.id,item);
  }
  catalogue.products=[...items.values()];
  const temp=catalogFile+'.'+process.pid+'.tmp';
  await fs.writeFile(temp,serializeCatalogue(catalogue));
  await fs.rename(temp,catalogFile);
}
function parseSnapshot(text) {
  if (!text.startsWith(prefix)) throw Error('Unrecognised public discount snapshot');
  const snapshot=JSON.parse(text.slice(prefix.length).trim().replace(/;$/, ''));
  if(!Array.isArray(snapshot.sources))throw Error('Invalid price snapshot');
  return snapshot;
}
export async function readSnapshot() {
  try {
    const text = await fs.readFile(output, 'utf8');
    return parseSnapshot(text);
  } catch (error) {
    if (error.code === 'ENOENT') return {sources:[]};
    throw error;
  }
}

export async function refreshPublicDeals(retailer) {
  const lock = output + '.lock';
  let handle;
  try { handle = await fs.open(lock,'wx'); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    if (Date.now() - (await fs.stat(lock)).mtimeMs < 15 * 60000) return;
    await fs.unlink(lock);
    handle = await fs.open(lock,'wx');
  }
  try {
    let prior = await readSnapshot();
    const bundled=prior.sources.flatMap(s=>s.products);
    let previousDeployment=[];
    const host=process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if(process.env.VERCEL && host && /^[\w.-]+$/.test(host)){
      try{
        const response=await fetch('https://'+host+'/catalog.js',{redirect:'error',signal:AbortSignal.timeout(15000)});
        if(response.ok) previousDeployment=parseCatalogue(await response.text()).products;
      }catch{console.warn('Previous catalogue unavailable. Using bundled listings.');}
      try{
        const response=await fetch('https://'+host+'/public-deals.js',{redirect:'error',signal:AbortSignal.timeout(10000)});
        if(response.ok){
          const deployed=parseSnapshot(await response.text());
          if(Date.parse(deployed.updatedAt)>Date.parse(prior.updatedAt||0)) prior=deployed;
        }
      }catch{console.warn('Previous deployment unavailable. Using bundled price history.');}
    }
    const sources = retailer ? prior.sources.filter(s=>s.retailer!==retailer) : [];
    for (const store of salePages.filter(s=>!retailer || s.retailer===retailer)) {
      const info = {url:store.url, retailer:store.retailer, attemptedAt:new Date().toISOString()};
      try {
        const page = await publicPage(store);
        const current = publicListings(store,page);
        const records = new Map(current.map(p=>[p.id,p]));
        const old = prior.sources.find(s=>s.url===store.url)?.products || [];
        for(const item of old) {
          if(records.size>=500) break;
          if(!records.has(item.id) && Date.now()-Date.parse(item.checkedAt)<7*86400000) records.set(item.id,item);
        }
        const products = [...records.values()];
        sources.push({...info, checkedAt:page.checkedAt, status:'connected', products});
        console.log(store.retailer + ' · ' + current.length + ' listings');
      } catch (error) {
        const last = prior.sources.find(s => s.url === store.url);
        const detail = error.cause?.code || error.message;
        sources.push({...last, ...info, status:/verification/i.test(detail)?'verification-required':'unavailable',
          detail, products:last?.products || []});
        console.log(store.retailer + ' · ' + detail);
      }
      if (store.retailer === 'Jumia') await new Promise(resolve => setTimeout(resolve,1200));
    }
    const updatedAt=new Date().toISOString();
    await archiveListings([...bundled,...prior.sources.flatMap(s=>s.products),...sources.flatMap(s=>s.products)],previousDeployment);
    const json = JSON.stringify({updatedAt, sources}).replaceAll('<','\\u003c');
    const temp = output + '.' + process.pid + '.tmp';
    await fs.writeFile(temp,prefix + json + ';\n');
    await fs.rename(temp,output);
    const marker=path.join(path.dirname(output),'price-version.json');
    await fs.writeFile(marker+'.tmp',JSON.stringify({updatedAt}));
    await fs.rename(marker+'.tmp',marker);
    return sources;
  } finally {
    await handle.close();
    await fs.unlink(lock);
  }
}

export function monitorPublicDeals() {
  let refreshing = false;
  async function tick() {
    if (refreshing) return;
    refreshing = true;
    try {
      const last = await readSnapshot();
      if (!last.updatedAt || Date.now() - Date.parse(last.updatedAt) >= 24 * 3600000) await refreshPublicDeals();
    } catch (error) { console.error('Public deal refresh:',error.message); }
    finally { refreshing = false; }
  }
  void tick();
  return setInterval(tick, 15 * 60000);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--watch')) monitorPublicDeals();
  else {
    const retailer=process.argv.includes('--retailer') ? process.argv[process.argv.indexOf('--retailer')+1] : null;
    if(retailer && !salePages.some(s=>s.retailer===retailer))throw Error('Unknown retailer');
    const sources = await refreshPublicDeals(retailer);
    if (sources && !sources.some(s => s.status === 'connected')) process.exitCode = 1;
  }
}
