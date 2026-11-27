import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {sheinProductsFromPage,detectChallenge,SheinSourceError} from '../lib/shein.mjs';import {serializeCatalogue} from '../lib/catalog.mjs';
import {robotsAllows} from '../lib/robots.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),args=process.argv.slice(2);
const argument=name=>{const i=args.indexOf(name);return i<0?null:args[i+1]};
const sourceUrl=argument('--source-url')||'https://www.shein.com/Women-Clothing-c-2030.html';
const allowed=url=>url.protocol==='https:'&&(url.hostname==='shein.com'||url.hostname.endsWith('.shein.com'));
if(!allowed(new URL(sourceUrl)))throw Error('Only official HTTPS SHEIN storefronts are supported.');
const cataloguePath=path.join(root,'dist/catalog.js');
const previous=await fs.readFile(cataloguePath,'utf8');const match=previous.match(/window\.DEALROOM_CATALOG\s*=\s*([\s\S]*);\s*$/);if(!match)throw Error('Cannot safely read existing catalogue');const catalog=JSON.parse(match[1]);
async function fetchPublic(start){let url=start;for(let i=0;i<4;i++){
 if(detectChallenge('',url))throw new SheinSourceError('verification-required','SHEIN redirected to human verification. Automatic import stopped.');
 const response=await fetch(url,{headers:{'User-Agent':'dealroom-research/0.3 (public catalogue prototype)','Accept':'text/html','Accept-Language':'en'},redirect:'manual',signal:AbortSignal.timeout(30000)});
 if(response.status>=300&&response.status<400){const next=new URL(response.headers.get('location'),url);if(!allowed(next))throw Error('Unexpected redirect host');url=next.href;continue}
 if(!response.ok)throw new SheinSourceError('source-unavailable','SHEIN returned HTTP '+response.status);
 const html=await response.text();if(html.length>12*1024*1024)throw Error('Page exceeds size limit');
 return {html,sourceUrl:url,checkedAt:new Date(response.headers.get('date')||Date.now()).toISOString()};
 }throw Error('Too many storefront redirects')}
let result,error;
try{
 const input=argument('--input');let page;
 if(input){const stat=await fs.stat(path.resolve(input));if(stat.size>12*1024*1024)throw Error('Saved page exceeds 12 MB');page={html:await fs.readFile(path.resolve(input),'utf8'),sourceUrl,checkedAt:argument('--checked-at')||stat.mtime.toISOString()}}
 else{
  const robots=await fetchPublic(new URL('/robots.txt',sourceUrl).href);
  // Public category paths are used, never user, cart, coupon, captcha or session endpoints.
  if(/\/(?:user|cart|geetest|atomic|risk)\//i.test(new URL(sourceUrl).pathname))throw Error('Not a public category path');
  if(!robotsAllows(robots.html,sourceUrl))throw Error('Storefront robots policy disallows this path');
  page=await fetchPublic(sourceUrl);
 }
 result=sheinProductsFromPage(page.html,{sourceUrl:page.sourceUrl,checkedAt:page.checkedAt,category:argument('--category')||'fashion'});
 const records=new Map(catalog.products.map(p=>[p.id,p]));for(const p of result.products)records.set(p.id,p);catalog.products=[...records.values()];
 catalog.sourcePages=catalog.sourcePages.filter(p=>p.url!==page.sourceUrl);catalog.sourcePages.push({url:page.sourceUrl,checkedAt:page.checkedAt,count:result.products.length});
 catalog.providers=catalog.providers.filter(p=>p.name!=='SHEIN');catalog.providers.push({name:'SHEIN',status:'connected',method:input?'saved public category HTML':'public structured category records',currencies:[...new Set(result.products.map(p=>p.currency))]});
 console.log('Imported '+result.products.length+' exact SHEIN product records. Jumia records preserved.');
}catch(e){error=e;catalog.providers=catalog.providers.filter(p=>p.name!=='SHEIN');catalog.providers.push({name:'SHEIN',status:e.code==='verification-required'?'verification-required':'unavailable',method:'public category connector',detail:e.message});console.error(e.message);console.error('Existing products have not been removed or replaced.');}
await fs.writeFile(cataloguePath+'.tmp',serializeCatalogue(catalog));await fs.rename(cataloguePath+'.tmp',cataloguePath);if(error)process.exitCode=1;
