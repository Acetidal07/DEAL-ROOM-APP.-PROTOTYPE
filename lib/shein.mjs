import {checkedUrl,CATEGORY_IDS} from './catalog.mjs';
export class SheinSourceError extends Error{constructor(code,message){super(message);this.code=code}}
const currencies=new Set(['GHS','USD','EUR','GBP','CHF','ZAR','AUD','CAD']);
export function detectChallenge(html,url=''){
 return /\/risk\/challenge|\/captcha|\/geetest\//i.test(url)||/page_risk_crawler_block|GB_RISK_CHALLEGE_LANG|GB_RISK_JS_CHALLEGE/.test(html);
}
export function readJsonValue(text,start){
 let i=start;while(/\s/.test(text[i]||'')&&i<text.length)i++;
 if(!['{','['].includes(text[i]))return null;
 const begin=i;let depth=0,quoted=false,escaped=false;
 for(;i<text.length;i++){const c=text[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue}if(c==='"'){quoted=true;continue}if(c==='{'||c==='[')depth++;if(c==='}'||c===']')depth--;if(depth===0){try{return JSON.parse(text.slice(begin,i+1))}catch{return null}}}
 return null;
}
export function embeddedSheinData(html){
 const result=[];
 for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/type\s*=\s*["']application\/(?:ld\+)?json["']/i.test(script[1])||/id\s*=\s*["']__NEXT_DATA__["']/i.test(script[1])){try{result.push(JSON.parse(script[2]))}catch{}}
  for(const match of script[2].matchAll(/(?:window\.)?(?:gbRawData|__NEXT_DATA__|__INITIAL_STATE__|__PRELOADED_STATE__)\s*=\s*/g)){const data=readJsonValue(script[2],match.index+match[0].length);if(data)result.push(data)}
 }
 return result;
}
function amount(value){if(typeof value==='number')return Number.isFinite(value)?value:null;if(typeof value!=='string'||!/^\d+(?:\.\d+)?$/.test(value.trim()))return null;return Number(value)}
function currency(value){if(typeof value!=='string')return null;const c=value.toUpperCase();return currencies.has(c)?c:null}
function imageUrl(value){if(typeof value!=='string')throw Error('Missing retailer image');return checkedUrl(value.startsWith('//')?'https:'+value:value,['ltwebstatic.com','shein.com'])}
export function normalizeShein(record,{sourceUrl,checkedAt,category='fashion',sourceCurrency=null,storefront=null}){
 if(!CATEGORY_IDS.has(category))throw Error('Unsupported category');
 const schema=record['@type']==='Product';
 const offers=Array.isArray(record.offers)?record.offers:[record.offers];
 const offer=schema?offers.find(o=>o&&amount(o.price)>0):null;
 const id=String(schema?(record.productID||(/^\d+$/.test(String(record.sku||''))?record.sku:'')||''):(record.goods_id||record.goodsId||''));
 const candidate=schema?(record.url||offer?.url):(record.goods_url||record.goodsUrl||record.productUrl||record.url);
 if(typeof candidate!=='string')throw Error('Missing exact retailer URL');
 const productUrl=checkedUrl(candidate,['shein.com'],sourceUrl);const urlId=new URL(productUrl).pathname.match(/-p-(\d+)\.html$/)?.[1];
 if(!urlId||id&&id!==urlId)throw Error('Product ID does not match destination URL');
 const priceValue=schema?offer?.price:(record.salePrice?.amount??record.sale_price?.amount??record.sale_price??record.price?.amount);
 const price=amount(priceValue);if(price===null||price<=0)throw Error('Missing numeric source price');
 const code=currency(schema?offer?.priceCurrency:(record.salePrice?.currency||record.sale_price?.currency||record.priceCurrency||record.currency))||currency(sourceCurrency);
 if(!code)throw Error('Missing explicit source currency');
 if(/OutOfStock|Discontinued|SoldOut/i.test(offer?.availability||'')||record.is_on_sale===0||record.is_on_sale==='0'||record.is_on_sale===false||record.has_stock===false)throw Error('Product is unavailable');
 const name=String(schema?record.name||'':record.goods_name||record.goodsName||record.name||'').trim();if(!name||name.length>500)throw Error('Missing product name');
 const rawImage=schema?(Array.isArray(record.image)?record.image[0]:record.image):(record.goods_img||record.goods_thumb||record.image);
 const image=imageUrl(typeof rawImage==='object'?rawImage?.url:rawImage);
 const old=amount(record.retailPrice?.amount??record.originalPrice?.amount??record.previous);
 if(!Number.isFinite(Date.parse(checkedAt)))throw Error('Source timestamp required');
 return {id:'shein-'+urlId,merchantProductId:urlId,name,category,retailer:'SHEIN',price,previous:old>price?old:null,currency:code,shipping:null,image,images:[image],productUrl,affiliateUrl:null,source:'shein-public',sourceUrl,checkedAt,storefront:storefront||new URL(sourceUrl).hostname,availability:'listed-on-source',description:'Listed on SHEIN. Price is in '+code+' for the source storefront; Ghana delivery and checkout pricing are not confirmed.',offers:[]};
}
export function sheinProductsFromPage(html,context){
 if(detectChallenge(html,context.sourceUrl))throw new SheinSourceError('verification-required','SHEIN returned a human-verification page. No products were imported.');
 const roots=embeddedSheinData(html);const products=new Map(),links=new Map();let candidates=0,rejected=0;
 // Some category records omit their URL but the page contains an exact link with the same goods ID.
 for(const anchor of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1/gi)){try{const url=checkedUrl(anchor[2].replace(/&amp;/g,'&'),['shein.com'],context.sourceUrl);const id=new URL(url).pathname.match(/-p-(\d+)\.html$/)?.[1];if(id&&!links.has(id))links.set(id,url)}catch{}}
 function walk(value,inheritedCurrency=null){if(!value||typeof value!=='object')return;const code=currency(value.currency)||currency(value.priceCurrency)||inheritedCurrency;
  if(value['@type']==='Product'||value.goods_id||value.goodsId){candidates++;try{const linked=value['@type']!=='Product'&&!value.goods_url&&!value.goodsUrl&&!value.productUrl&&!value.url?{...value,goods_url:links.get(String(value.goods_id||value.goodsId))}:value;const p=normalizeShein(linked,{...context,sourceCurrency:code||context.sourceCurrency});products.set(p.id,p)}catch{rejected++}}
  for(const child of Object.values(value))if(child&&typeof child==='object')walk(child,code);
 }
 for(const root of roots)walk(root);
 if(!products.size)throw new SheinSourceError('no-complete-products','No complete products with matching URLs, images and explicit currencies were found ('+candidates+' candidates, '+rejected+' rejected).');
 return {products:[...products.values()],candidates,rejected};
}
