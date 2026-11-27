import fs from 'node:fs/promises';import vm from 'node:vm';import {productsFromPage} from '../lib/catalog.mjs';
const sandbox={window:{}};vm.runInNewContext(await fs.readFile('dist/catalog.js','utf8'),sandbox);const catalog=sandbox.window.DEALROOM_CATALOG;
let count=0;
for(const category of ['tech','fashion','room']){
 const item=catalog.products.find(p=>p.category===category);if(!item)continue;
 const r=await fetch(item.productUrl,{redirect:'error',signal:AbortSignal.timeout(35000)});if(!r.ok)throw Error('Product page HTTP '+r.status);
 const products=productsFromPage(await r.text(),{category,sourceUrl:item.productUrl,checkedAt:new Date(r.headers.get('date')||Date.now()).toISOString()});
 const matched=products.find(p=>p.merchantProductId===item.merchantProductId);if(!matched)throw Error('Product ID mismatch: '+item.id);
 function imageKey(url){return new URL(url).pathname.match(/\/product\/.*$/)?.[0]}
 if(imageKey(matched.image)!==imageKey(item.image))throw Error('Product image mismatch: '+item.id);
 if(matched.productUrl!==item.productUrl)throw Error('Product URL mismatch');
 console.log('Verified exact product ID, URL and image on '+category+' listing: '+item.merchantProductId);count++;
}
console.log('Verified '+count+' actual destination pages.');
