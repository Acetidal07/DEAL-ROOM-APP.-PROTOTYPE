/* Only complete retailer listings are shown in the app. Demo records stay in data.js for fixture tests. */
const catalogue=window.DEALROOM_CATALOG;
const listingHosts=['www.jumia.com.gh','jumia.com.gh','www.aliexpress.com','aliexpress.com','www.temu.com','temu.com','www.shein.com','shein.com'];
function validListing(record){try{const url=new URL(record.productUrl),image=new URL(record.image);return listingHosts.some(host=>url.hostname===host||(host==='shein.com'&&url.hostname.endsWith('.shein.com')))&&url.protocol==='https:'&&image.protocol==='https:'&&typeof record.id==='string'&&typeof record.merchantProductId==='string'&&typeof record.name==='string'&&Number.isFinite(record.price)&&record.price>0&&['GHS','USD','EUR','GBP','CHF','ZAR','AUD','CAD'].includes(record.currency)&&CATEGORIES.some(c=>c.id===record.category)&&!['/catalog/','/search','/search_result.html'].includes(url.pathname)}catch{return false}}
const liveProducts=catalogue?.version===1&&Array.isArray(catalogue.products)?catalogue.products.filter(validListing):[];
const saleSources = window.DEALROOM_PUBLIC_DEALS?.sources || [];
const publicByStore = new Map();
for (const source of saleSources) {
  if (!publicByStore.has(source.retailer)) publicByStore.set(source.retailer, new Map());
  for (const product of source.products.filter(validListing)) {
    const items = publicByStore.get(source.retailer);
    if (!items.has(product.id) || items.get(product.id).checkedAt < product.checkedAt) items.set(product.id,product);
  }
}
const groups = [...publicByStore.values()].map(items => [...items.values()]);
const combined = new Map();
for (let i = 0; groups.some(group => i < group.length); i++) {
  for (const group of groups) if (group[i]) combined.set(group[i].id,group[i]);
}
const publicIds = new Set(combined.keys());
function currentDiscount(product, now = Date.now()) {
  const age = now - Date.parse(product.checkedAt);
  return publicIds.has(product.id) && product.previous > product.price && age >= -300000 && age < 86400000;
}
for (const item of liveProducts) if (!combined.has(item.id) || combined.get(item.id).checkedAt<item.checkedAt) combined.set(item.id,item);
DEALS.splice(0, DEALS.length, ...combined.values());
function mergeSearchProducts(products) {
  for(const item of products.filter(validListing)){
    publicIds.add(item.id);
    if(!combined.has(item.id)||combined.get(item.id).checkedAt<=item.checkedAt)combined.set(item.id,item);
  }
  DEALS.splice(0,DEALS.length,...combined.values());
}
function priceAgeLabel(product){
 const checked=Date.parse(product.checkedAt);
 if(Number.isFinite(checked) && Date.now()-checked<86400000)return '';
 const label=Number.isFinite(checked)?'Last seen '+new Date(checked).toLocaleDateString():'Price check pending';
 return '<div class="product-shipping">'+label+' · confirm at store</div>';
}
function productDestination(deal){return deal.productUrl}
