export const CATEGORY_IDS=new Set(['tech','fashion','beauty','room','accessories']);
const retailerHosts={Jumia:['www.jumia.com.gh','jumia.com.gh'],AliExpress:['www.aliexpress.com','aliexpress.com'],Temu:['www.temu.com','temu.com'],SHEIN:['www.shein.com','shein.com']};
const imageHosts={Jumia:['gh.jumia.is'],AliExpress:['alicdn.com','aliexpress-media.com'],Temu:['kwcdn.com'],SHEIN:['ltwebstatic.com','shein.com']};
function hostMatches(host,allowed){return allowed.some(value=>host===value||host.endsWith('.'+value))}
export function checkedUrl(value,hosts,base){const u=new URL(value,base);if(u.protocol!=='https:'||u.username||u.password||!hostMatches(u.hostname,hosts))throw Error('Unexpected URL host');return u.href}
export function parseMoney(value){if(typeof value==='number')return Number.isFinite(value)?value:null;if(typeof value!=='string')return null;const parsed=Number(value.replace(/[^\d.]/g,''));return Number.isFinite(parsed)&&/[\d]/.test(value)?parsed:null}
export function categoryFor(path,fallback){const text=path.join(' ').toLowerCase();if(/beauty|skin care|fragrance|makeup|cosmetics/.test(text))return 'beauty';if(/watch|bag|jewel|sunglasses|backpack/.test(text))return 'accessories';if(/fashion|clothing|shoes|apparel/.test(text))return 'fashion';if(/phone|comput|tablet|electronic|headphone|earphone|audio|power bank/.test(text))return 'tech';if(/home|kitchen|furniture|bedding/.test(text))return 'room';return fallback}
export function normalizeJumia(record,{category='tech',sourceUrl,checkedAt}){
 if(!record||!record.sku||record.isBuyable===false)throw Error('Not an available product');
 const price=parseMoney(record.prices?.rawPrice);if(price===null||price<=0)throw Error('Missing GHS item price');
 const productUrl=checkedUrl(record.url,retailerHosts.Jumia,'https://www.jumia.com.gh');
 if(!/\/[^/]+-\d+\.html$/.test(new URL(productUrl).pathname))throw Error('Expected an exact product page');
 const image=checkedUrl(record.image,imageHosts.Jumia);
 const name=String(record.displayName||record.name||'').trim();if(!name||name.length>500)throw Error('Missing product name');
 const old=parseMoney(record.prices.oldPrice);
 return {id:'jumia-'+record.sku,merchantProductId:String(record.sku),name,category:categoryFor(record.categories||[],category),retailer:'Jumia',price,previous:old>price?old:null,currency:'GHS',shipping:null,image,images:[...new Set([image,...(record.images||[]).map(i=>{try{return checkedUrl(i.img,imageHosts.Jumia)}catch{return null}}).filter(Boolean)])].slice(0,10),productUrl,affiliateUrl:null,description:'Listed by '+(record.brand||'a seller')+' on Jumia Ghana. See the exact listing for specifications, seller, warranty, size and colour options.',source:'jumia-public',sourceUrl,checkedAt,availability:'listed-available',brand:record.brand||null,rating:record.rating?.average||null,offers:[]};
}
export function extractStore(html){
 const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>/^\s*window\.__STORE__\s*=/.test(s));
 if(!script)throw Error('Jumia structured catalogue was not found; reader needs updating.');
 return JSON.parse(script.replace(/^\s*window\.__STORE__\s*=\s*/,'').replace(/;\s*$/,''));
}
export function collectRecords(store){const records=new Map();function walk(value){if(!value||typeof value!=='object')return;if(value.sku&&value.url&&value.image&&value.prices?.rawPrice){if(!records.has(value.sku))records.set(value.sku,value);return}for(const child of Object.values(value))walk(child)}walk(store);return [...records.values()]}
export function productsFromPage(html,context){
 let store;try{store=extractStore(html)}catch{/* Try the retailer's product JSON-LD next. */}
 if(store&&store.countryCode!=='GH')throw Error('Wrong destination market');
 const products=[];if(store)for(const record of collectRecords(store)){try{products.push(normalizeJumia(record,context))}catch{/* Reject incomplete, unavailable or mismatched records. */}}
 if(products.length)return products;
 const seen=new Set();
 function walk(value){if(!value||typeof value!=='object')return;
  if(value['@type']==='Product'){
   const offer=(Array.isArray(value.offers)?value.offers:[value.offers]).find(o=>o?.priceCurrency==='GHS'&&o.price!==undefined);
   if(offer&&!/OutOfStock|Discontinued|SoldOut/i.test(offer.availability||''))try{
    const url=value.url||offer.url,image=Array.isArray(value.image)?value.image[0]:value.image;
    const sku=value.sku||value.productID||new URL(url,'https://www.jumia.com.gh').pathname.match(/-(\d+)\.html$/)?.[1];
    const item=normalizeJumia({sku,name:value.name,displayName:value.name,brand:typeof value.brand==='string'?value.brand:value.brand?.name,prices:{rawPrice:offer.price},url,image:typeof image==='string'?image:image?.url,categories:[],isBuyable:true},context);
    item.source='jumia-jsonld';if(!seen.has(item.id)){seen.add(item.id);products.push(item)}
   }catch{/* A missing ID, image, local price or exact URL disqualifies the item. */}
  }
  for(const child of Object.values(value))walk(child);
 }
 for(const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{walk(JSON.parse(script[1]))}catch{/* Ignore malformed unrelated metadata. */}}
 if(!products.length)throw Error('No complete product records on this page');return products;
}
export function normalizeFeedItem(record){
 const {retailer}=record;if(!retailerHosts[retailer]||!CATEGORY_IDS.has(record.category))throw Error('Unsupported retailer or category');
 if(record.currency!=='GHS')throw Error('Feed must supply Ghana cedi prices; do not invent exchange rates');
 const productUrl=checkedUrl(record.productUrl,retailerHosts[retailer]);
 const parsed=new URL(productUrl),pathname=parsed.pathname;
 const exact={Jumia:/\/[^/]+-\d+\.html$/.test(pathname),AliExpress:/\/item\/\d+\.html$/.test(pathname),Temu:/-g-\d+\.html$/.test(pathname)||(pathname==='/goods.html'&&/^\d+$/.test(parsed.searchParams.get('goods_id')||'')),SHEIN:/-p-\d+\.html$/.test(pathname)};
 if(!exact[retailer]||!record.merchantProductId)throw Error('Feed needs an exact product ID and listing URL');
 const image=checkedUrl(record.image,imageHosts[retailer]);
 if(typeof record.name!=='string'||!record.name.trim()||record.name.length>500||!Number.isFinite(record.price)||record.price<=0)throw Error('Incomplete feed product');
 if(!Number.isFinite(Date.parse(record.checkedAt)))throw Error('Feed needs a source timestamp');
 const allowedAffiliate=[...retailerHosts[retailer],...({Jumia:['c.jumia.io','kol.jumia.com'],AliExpress:['s.click.aliexpress.com'],Temu:[],SHEIN:[]}[retailer])];
 const affiliateUrl=record.affiliateUrl?checkedUrl(record.affiliateUrl,allowedAffiliate):null;
 return {...record,id:retailer.toLowerCase()+'-'+String(record.merchantProductId),name:record.name.trim(),price:record.price,previous:Number.isFinite(record.previous)&&record.previous>record.price?record.previous:null,shipping:Number.isFinite(record.shipping)&&record.shipping>=0?record.shipping:null,productUrl,image,images:[image],affiliateUrl,source:'approved-feed',offers:[],description:String(record.description||'See the retailer listing for current details.').slice(0,2000)};
}
export function serializeCatalogue(catalog){return '// Generated from retailer records. Refresh with scripts/sync-catalog.mjs.\nwindow.DEALROOM_CATALOG = '+JSON.stringify(catalog).replace(/</g,'\\u003c')+';\n'}
