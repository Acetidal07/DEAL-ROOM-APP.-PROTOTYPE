/* Category definitions and shared filtering. Products come from catalog.js. */
const CATEGORIES=[{id:'all',label:'All deals',icon:'grid'},{id:'tech',label:'Tech gadgets',icon:'headphones'},{id:'fashion',label:'Fashion',icon:'shirt'},{id:'beauty',label:'Beauty',icon:'spark'},{id:'room',label:'Room essentials',icon:'home'},{id:'accessories',label:'Accessories',icon:'watch'},{id:'other',label:'Other finds',icon:'layers'}];
const RETAILERS={Jumia:{search:'https://www.jumia.com.gh/catalog/?q=',colour:'#f59b23'},SHEIN:{search:'https://www.shein.com/pdsearch/',colour:'#252525'},AliExpress:{search:'https://www.aliexpress.com/w/wholesale-',colour:'#e44a31'},Temu:{search:'https://www.temu.com/search_result.html?search_key=',colour:'#f47b23'}};
const DEALS=[];
function dealDiscount(deal){return deal.previous>deal.price?Math.round((1-deal.price/deal.previous)*100):0}
const wordCache = new WeakMap();
const productAliases = [
 ['usb flash drive','pen drive','pendrive','flashdrive','thumb drive','usb stick','memory stick','flash disk','flash drive'],
 ['game controller','gaming controller','gamepad','game pad','joystick','joy stick','joypad']
];
function aliasText(value){
 return String(value).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
function storeQuery(value){
 const query=aliasText(value);
 for(const group of productAliases){
   if(group.some(alias=>query===alias || query===alias+'s' || (query.length>=4 && alias.startsWith(query))))return group[0];
 }
 return value;
}
function searchWords(text) {
 const plain=String(text||'').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'')
   .replace(/\b(?:power[\s-]*banks?|portable chargers?)\b/g,'powerbank')
   .replace(/\b(?:back[\s-]*packs?|rucksacks?|school[\s-]*bags?)\b/g,'backpack')
   .replace(/\b(?:exercise[\s-]*books?|note[\s-]*books?|writing pads?|notepads?)\b/g,'notebook')
   .replace(/\b(?:bedsheets?|bed[\s-]*sheets?)\b/g,'bedsheet')
   .replace(/\b(?:sneakers?|trainers?)\b/g,'sneaker')
   .replace(/\b(?:ear[\s-]*buds?|earphones?)\b/g,'earbud')
   .replace(/\b(?:usb[\s-]*c|type[\s-]*c)\b/g,'usbc')
   .replace(/\bt[\s-]*shirts?\b/g,'tshirt')
   .replace(/(\d)\s+(gb|tb|mah|ml|w)\b/g,'$1$2');
 return (plain.match(/[a-z0-9]+/g)||[]).filter(w=>!['a','an','of','the','and','for','with'].includes(w))
   .map(w=>w.length>3 && w.endsWith('s') && !/(ss|us|as)$/.test(w)?w.slice(0,-1):w);
}
function productTerms(d) {
 if(!wordCache.has(d)){
   const title=searchWords(d.name);
   let name=' '+aliasText(d.name)+' ';
   if(/\bcontroller\b/.test(name) && /\b(?:ps[2-5]|xbox|playstation|nintendo)\b/.test(name))name+='game controller ';
   const aliases=productAliases.filter(group=>group.some(alias=>name.includes(' '+alias+' ')||name.includes(' '+alias+'s '))).flat();
   const words=new Set([...title,...aliasText(d.name).split(' '),...searchWords(aliases.join(' ')),...searchWords([d.brand,d.retailer,d.category].filter(Boolean).join(' '))]);
   wordCache.set(d,{title,words,prefixWords:[...words]});
 }
 return wordCache.get(d);
}
function matchScore(d,terms) {
 if(!terms.length)return 1;
 const {words,title,prefixWords}=productTerms(d);
 if(!terms.every(t=>words.has(t))){
   return terms.every(t=>words.has(t)||prefixWords.some(word=>word.startsWith(t)))?1:0;
 }
 // A laptop bag can mention a laptop as often as the computer itself.
 if(terms.length===1 && ['laptop','phone','tablet'].includes(terms[0]) && /\b(case|cover|sleeve|bag|backpack|stand|holder|protector|adapter|charger)\b/i.test(d.name))return 1;
 if(!terms.every(t=>title.includes(t)))return 2;
 return title.join(' ').includes(terms.join(' '))?4:3;
}
function featuredOrder(items) {
 const sale=[], regular=[];
 for(const item of items)(typeof currentDiscount==='function' && currentDiscount(item)?sale:regular).push(item);
 const result=[];
 let a=0,b=0;
 while(a<sale.length || b<regular.length){
   for(let i=0;i<3 && a<sale.length;i++)result.push(sale[a++]);
   if(b<regular.length)result.push(regular[b++]);
 }
 return result;
}
function itemQueries(query,listMode){
 const text=String(query||'').trim();
 if(!listMode)return text?[text]:[];
 return [...new Set(text.split(/[,;\n]+|\s+(?:and|or)\s+/i).map(item=>item.trim()).filter(Boolean))];
}
let exchangeQuote=null;
function usableQuote(quote){
 return quote?.result==='success' && quote.base_code==='GHS' && quote.rates?.GHS===1 &&
   quote.time_next_update_unix*1000>Date.now() && Number.isFinite(quote.rates.USD) && quote.rates.USD>0;
}
function cediValue(amount,currency='GHS'){
 if(currency==='GHS')return amount;
 const rate=exchangeQuote?.rates[currency];
 return Number.isFinite(rate)&&rate>0&&usableQuote(exchangeQuote)?amount/rate:Infinity;
}
function filterDeals(deals,filters,saved=[]){
 const queries=itemQueries(filters.query,filters.listMode).map(searchWords).filter(words=>words.length);
 const groups=[[],[],[],[],[]];
 for(const d of deals){
   if(filters.view==='saved' && !saved.includes(d.id))continue;
   if(filters.view!=='saved' && filters.scope==='sales' && !currentDiscount(d))continue;
   if(filters.category && filters.category!=='all' && d.category!==filters.category)continue;
   if(filters.retailer && d.retailer!==filters.retailer)continue;
   if(filters.max!=null && cediValue(d.price,d.currency)>filters.max)continue;
   const relevance=queries.length?Math.max(...queries.map(terms=>matchScore(d,terms))):1;
   if(relevance)groups[relevance].push(d);
 }
 const ranked=groups.reverse();
 const result=filters.sort==='recommended'?ranked.flatMap(featuredOrder):ranked.flat();
 if(filters.sort==='price-low')result.sort((a,b)=>cediValue(a.price,a.currency)-cediValue(b.price,b.currency) ||
   (a.currency===b.currency?a.price-b.price:String(a.currency).localeCompare(String(b.currency))));
 if(filters.sort==='discount'){
   const percent=d=>typeof currentDiscount==='function'&&!currentDiscount(d)?0:dealDiscount(d);
   result.sort((a,b)=>percent(b)-percent(a));
 }
 return result;
}
function listMatches(list){return filterDeals(DEALS,{scope:'all',listMode:true,category:list.category,query:list.query,max:list.budget})}
function retailerSearch(name,query){const r=RETAILERS[name];if(!r)throw Error('Unsupported retailer');if(name==='AliExpress')return r.search+encodeURIComponent(query.trim().replace(/\s+/g,'-'))+'.html';return r.search+encodeURIComponent(query)+(name==='SHEIN'?'/':'')}
