import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {productsFromPage,normalizeFeedItem,serializeCatalogue} from '../lib/catalog.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);const pages=Math.min(3,Math.max(1,Number(args[args.indexOf('--pages')+1])||1));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const sources=[{category:'tech',path:'/phones-tablets/'},{category:'fashion',path:'/category-fashion-by-jumia/'},{category:'beauty',path:'/health-beauty/'},{category:'room',path:'/home-office/'},{category:'accessories',path:'/fashion-bags/'}];
async function read(url){const r=await fetch(url,{headers:{'User-Agent':'dealroom-research/0.2 (+public product discovery; no account access)','Accept':'text/html'},signal:AbortSignal.timeout(35000),redirect:'error'});if(!r.ok)throw Error('Source returned HTTP '+r.status);const length=Number(r.headers.get('content-length')||0);if(length>10*1024*1024)throw Error('Source response too large');const html=await r.text();if(html.length>10*1024*1024)throw Error('Source response too large');return {html,checkedAt:new Date(r.headers.get('date')||Date.now()).toISOString()}}
function robotsAllows(text,url){let active=false,rules=[];for(const line of text.split(/\r?\n/)){const cleaned=line.split('#')[0].trim();const pair=cleaned.match(/^([^:]+):\s*(.*)$/);if(!pair)continue;const key=pair[1].trim().toLowerCase(),value=pair[2].trim();if(key==='user-agent')active=value==='*';else if(active&&(key==='disallow'||key==='allow')&&value){const escaped=value.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\$$/,'$');if(new RegExp('^'+escaped).test(new URL(url).pathname+new URL(url).search))rules.push({allow:key==='allow',length:value.length})}}rules.sort((a,b)=>b.length-a.length||Number(b.allow)-Number(a.allow));return !rules.length||rules[0].allow}
const products=new Map(),errors=[],sourcePages=[];
let robots;try{robots=(await read('https://www.jumia.com.gh/robots.txt')).html}catch(error){console.error('Cannot check source robots policy:',error.message);process.exitCode=1;process.exit()}
for(const source of sources){for(let page=1;page<=pages;page++){
 const url='https://www.jumia.com.gh'+source.path+(page>1?'?page='+page:'');
 if(!robotsAllows(robots,url)){errors.push({url,error:'Source robots policy does not allow this path'});continue}
 try{const {html,checkedAt}=await read(url);const records=productsFromPage(html,{...source,sourceUrl:url,checkedAt});for(const record of records)if(!products.has(record.id))products.set(record.id,record);sourcePages.push({url,checkedAt,count:records.length});console.log(source.category+' page '+page+': '+records.length+' product records')}catch(error){errors.push({url,error:error.message});console.error(source.category+': '+error.message)}
 await delay(1200);
}}
// Additional stores use approved feeds, keeping each image, product ID and destination together.
try{const feed=JSON.parse(await fs.readFile(path.join(root,'config/partner-feed.json'),'utf8'));for(const record of feed){try{const item=normalizeFeedItem(record);products.set(item.id,item)}catch(error){errors.push({retailer:record.retailer,error:error.message})}}}catch(error){if(error.code!=='ENOENT')errors.push({source:'partner-feed',error:error.message})}
if(!products.size){console.error('No catalogue written. Existing catalogue is preserved.');process.exitCode=1;process.exit()}
const catalogue={version:1,sourcePages,errors,products:[...products.values()],providers:[{name:'Jumia',status:sourcePages.length?'connected':'unavailable',method:'public structured retailer records'},{name:'AliExpress',status:'needs-approved-feed'},{name:'Temu',status:'needs-approved-feed'},{name:'SHEIN',status:'needs-approved-feed'}]};
// A Jumia refresh must never erase records or connection diagnostics from other stores.
try{const text=await fs.readFile(path.join(root,'dist/catalog.js'),'utf8');const existing=JSON.parse(text.match(/window\.DEALROOM_CATALOG\s*=\s*([\s\S]*);\s*$/)[1]);for(const item of existing.products||[])if(item.retailer!=='Jumia'&&!products.has(item.id))catalogue.products.push(item);for(const provider of existing.providers||[])if(provider.name!=='Jumia'){catalogue.providers=catalogue.providers.filter(p=>p.name!==provider.name);catalogue.providers.push(provider)}for(const page of existing.sourcePages||[])if(!new URL(page.url).hostname.endsWith('jumia.com.gh')&&!catalogue.sourcePages.some(p=>p.url===page.url))catalogue.sourcePages.push(page)}catch(error){if(error.code!=='ENOENT')console.error('Previous extra-store catalogue could not be merged:',error.message)}
for(const provider of catalogue.providers)if(catalogue.products.some(p=>p.retailer===provider.name&&p.source==='approved-feed'))provider.status='connected';
const output=path.join(root,'dist/catalog.js');await fs.writeFile(output+'.tmp',serializeCatalogue(catalogue));await fs.rename(output+'.tmp',output);console.log('Saved '+products.size+' exact product records to dist/catalog.js');
