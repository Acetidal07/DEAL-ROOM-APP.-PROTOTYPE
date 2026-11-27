import {checkedUrl, productsFromPage} from './catalog.mjs';
import {readJsonValue, sheinProductsFromPage} from './shein.mjs';

function category(name) {
  if (/\b(?:joy\s?stick|game\s?pad|(?:game|gaming) controller|pen\s?drive|flash\s?drive)s?\b/i.test(name)) return 'tech';
  if (/earbuds?|phone|electronic|computer|audio|charger|keyboard|tablet|camera|usb|bluetooth|laptop|headset/i.test(name)) return 'tech';
  if (/makeup|cosmetic|beauty|lipstick|skin care|hair brush|nail art/i.test(name)) return 'beauty';
  if (/shirt|trousers|pants|jacket|shorts|sneaker|dress|blouse|shoe|jeans|hoodie|sandals/i.test(name)) return 'fashion';
  if (/bag|ring\b|necklace|bracelet|sunglasses|watch|wallet|accessor|jewelry/i.test(name)) return 'accessories';
  if (/blanket|bedding|desk|kitchen|organizer|pillow|lamp|curtain|furniture|bottle/i.test(name)) return 'room';
  return 'other';
}

function makeDeal(fields, page) {
  const {name, price, previous, retailer, currency, merchantProductId, image} = fields;
  if (!name?.trim() || name.length > 500 || !Number.isFinite(price) ||
      price <= 0 || !['GHS','USD','EUR','GBP','CHF','ZAR','AUD','CAD'].includes(currency)) return null;
  return {...fields, previous:Number.isFinite(previous) && previous>price ? previous : null,
    id: retailer.toLowerCase() + '-' + merchantProductId, category: category(name),
    source: retailer.toLowerCase() + '-public', sourceUrl: page.sourceUrl, checkedAt: page.checkedAt,
    shipping: null, images: [image], affiliateUrl: null, availability: 'listed-on-source', offers: [],
    description: 'Check the selected option, delivery and any offer conditions on ' + retailer + '.'};
}

function temuDeals(page) {
  const marker = /window\.rawData\s*=\s*/.exec(page.html);
  const root = marker && readJsonValue(page.html, marker.index + marker[0].length);
  if (!root) throw Error('Temu returned no readable product data');
  const deals = [];
  let candidates = 0;
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (value.commonRecGoods || (value.goodsId && value.priceInfo && value.seoLinkUrl)) {
      candidates++;
      const item = value.commonRecGoods || value, prices = item.priceInfo;
      if (!prices || item.soldOut || item.isSoldOut) return;
      const sale = prices.marketPriceIcon?.showMarketPriceLine && !prices.marketPriceIcon.showRrp &&
        (prices.showReduction > 0 || prices.reduction > 0);
      try {
        const url = new URL(checkedUrl(item.seoLinkUrl, ['temu.com'], page.sourceUrl));
        if (url.pathname.match(/-g-(\d+)\.html$/)?.[1] !== String(item.goodsId)) return;
        url.search = ''; url.hash = '';
        const amount = parts => {
          const n = parts?.[1];
          return typeof n === 'string' && /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(n) ? Number(n.replaceAll(',', '')) : NaN;
        };
        const deal = makeDeal({retailer:'Temu', merchantProductId:String(item.goodsId), name:item.title || item.goodsName,
          image:checkedUrl(item.thumbUrl, ['kwcdn.com']), productUrl:url.href, price:amount(prices.priceText),
          previous:sale ? amount(prices.marketPriceText) : null, currency:prices.currency}, page);
        if (deal) deals.push(deal);
      } catch { /* Incomplete items do not qualify. */ }
      return;
    }
    Object.values(value).forEach(visit);
  }
  visit(root);
  if (!candidates) throw Error('Temu returned no readable product records');
  return deals;
}

function decode(value = '') {
  return value.replace(/&(amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi, (all, code) => {
    if (!code.startsWith('#')) return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[code] ?? all;
    const n = code[1] === 'x' ? parseInt(code.slice(2),16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });
}

function aliPrice(text) {
  const parts = text?.trim().match(/^(GH₵|GHS|US\s*\$|USD|EUR|GBP|€|£)\s*((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)$/);
  if (!parts) return {};
  const symbol = parts[1].replace(/\s/g,'');
  return {currency:({'GH₵':'GHS','US$':'USD','€':'EUR','£':'GBP'})[symbol] || symbol, value:Number(parts[2].replaceAll(',',''))};
}

function aliDeals(page) {
  let candidates = 0;
  const deals = [];
  for (const [,attrs, body] of page.html.matchAll(/<a\b([^>]*\bclass="productContainer\s*"[^>]*)>([\s\S]*?)<\/a>/gi)) {
    candidates++;
    if (/sold out|out of stock|new user only|welcome deal|after coupon/i.test(body)) continue;
    const field = name => body.match(new RegExp('<span\\b[^>]*class="[^"]*\\s' + name + '_[\\w-]+[^"]*"[^>]*>([^<]*)<','i'))?.[1];
    const price = aliPrice(field('price')), previous = aliPrice(field('ori_price'));
    if (!price.currency) continue;
    const sale = previous.currency === price.currency && /^-\d+%$/.test(field('discount') || '');
    try {
      const url = new URL(checkedUrl(decode(attrs.match(/\bhref="([^"]+)"/)?.[1]), ['aliexpress.com'], page.sourceUrl));
      const id = attrs.match(/\bid="(\d+)"/)?.[1];
      if (!id || url.pathname !== '/item/' + id + '.html') continue;
      const variant = url.searchParams.get('pdp_ext_f');
      url.search = ''; url.hash = '';
      if (variant) {
        const sku = JSON.parse(variant).sku_id;
        if (/^\d+$/.test(sku)) url.searchParams.set('pdp_ext_f', JSON.stringify({sku_id:sku}));
      }
      const name = decode(body.match(/<div\b[^>]*class="AIC-MI-container"[^>]*aria-label="([^"]+)"/)?.[1]);
      const imagePath = body.match(/<img\b[^>]*class="[^"]*\bAIC-MI-img\b[^"]*"[^>]*\bsrc="([^"]+)"/)?.[1];
      if (!imagePath) continue;
      const image = checkedUrl(decode(imagePath), ['alicdn.com','aliexpress-media.com'], page.sourceUrl);
      const deal = makeDeal({retailer:'AliExpress', merchantProductId:id, name, image, productUrl:url.href,
        price:price.value, previous:sale ? previous.value : null, currency:price.currency}, page);
      if (deal) deals.push(deal);
    } catch { /* Invalid cards never cross into the public catalogue. */ }
  }
  if (!candidates) throw Error('AliExpress returned no readable SuperDeals cards');
  return deals;
}

function aliSearch(page) {
  const marker=/window\._dida_config_\._init_data_\s*=\s*\{\s*data:\s*/.exec(page.html);
  const root=marker && readJsonValue(page.html,marker.index+marker[0].length);
  if(!root)throw Error('AliExpress search data is unavailable');
  const links=new Map();
  for(const script of page.html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{
      const list=JSON.parse(script[1].replace(/^\s*\{\\u0022@context"/,'{"@context"'));
      if(list['@type']!=='ItemList')continue;
      for(const entry of list.itemListElement||[]){
        if(typeof entry.url!=='string')continue;
        const url=new URL(checkedUrl(entry.url,['aliexpress.com'],page.sourceUrl));
        const id=url.pathname.match(/^\/item\/(\d+)\.html$/)?.[1];
        if(id)links.set(id,url.origin+url.pathname);
      }
    }catch{ /* Independently validate visible anchors below. */ }
  }
  for(const match of page.html.matchAll(/<a\b[^>]*\bhref="([^"]*\/item\/(\d+)\.html[^"]*)"/gi)) {
    try {
      const url=new URL(checkedUrl(decode(match[1]),['aliexpress.com'],page.sourceUrl));
      if(url.pathname!='/item/'+match[2]+'.html')continue;
      const spec=url.searchParams.get('pdp_ext_f');
      url.search='';url.hash='';
      if(spec){const sku=JSON.parse(spec).sku_id;if(/^\d+$/.test(sku))url.searchParams.set('pdp_ext_f',JSON.stringify({sku_id:sku}));}
      links.set(match[2],url.href);
    }catch{ /* Only exact item anchors from this page can be paired. */ }
  }
  const items=[];
  function visit(node) {
    if(!node || typeof node!=='object')return;
    if(node.itemCardType && node.productId){
      const id=String(node.productId), url=links.get(id), prices=node.prices, sale=prices?.salePrice;
      if(!url || !sale || !node.image?.imgUrl || node.soldOut)return;
      try {
        const old=prices.originalPrice || prices.originPrice;
        const item=makeDeal({retailer:'AliExpress',merchantProductId:id,name:node.title?.displayTitle,
          image:checkedUrl(node.image.imgUrl,['alicdn.com','aliexpress-media.com'],page.sourceUrl),productUrl:url,
          price:sale.minPrice,currency:sale.currencyCode,previous:old?.currencyCode===sale.currencyCode?old.minPrice:null},page);
        if(item){
          const welcome=node.sellingPoints?.some(p=>/new_user|welcomedeal/i.test(p.sellingPointTagId));
          item.priceNote=welcome?'Welcome offer · eligibility applies':/coupon/i.test(prices.builderType)?'Coupon price · conditions apply':'From price · varies by option';
          items.push(item);
        }
      }catch{ /* Reject incomplete or unrelated images. */ }
      return;
    }
    Object.values(node).forEach(visit);
  }
  visit(root);
  return items;
}

export function publicListings(store, page) {
  let items;
  if (store.retailer === 'AliExpress') items = store.search ? aliSearch(page) : aliDeals(page);
  else if (store.retailer === 'Temu') items = temuDeals(page);
  else if (store.retailer === 'SHEIN') items = sheinProductsFromPage(page.html, page).products;
  else items = productsFromPage(page.html, {...page, category:store.category});
  return [...new Map(items.map(p => [p.id,p])).values()];
}

export function publicDiscounts(store,page) {
  return publicListings(store,page).filter(p => p.previous > p.price);
}
