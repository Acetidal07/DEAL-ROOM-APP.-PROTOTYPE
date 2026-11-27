import {robotsAllows} from './robots.mjs';

const headers = {'User-Agent': 'dealroom/1.0 (public discount catalogue)', Accept: 'text/html,text/plain'};
function aliGhanaUrl(path){
  const url=new URL(path,'https://www.aliexpress.com');
  url.searchParams.set('currency','GHS');
  url.searchParams.set('shipCountry','GH');
  return url.href;
}
export function searchSource(retailer,query) {
  if(retailer==='AliExpress')return {retailer,domain:'aliexpress.com',search:true,url:aliGhanaUrl('/w/wholesale-'+encodeURIComponent(query.trim().replace(/\s+/g,'-'))+'.html')};
  if(retailer==='Temu')return {retailer,domain:'temu.com',search:true,url:'https://www.temu.com/ul/kuiper/un2.html?'+new URLSearchParams({search_key:query,subj:'un-search-web'})};
  throw Error('Storefront search is unavailable');
}
export const salePages = [
  ...['usb flash drive','game controller','joystick'].flatMap(query =>
    ['AliExpress','Temu'].map(retailer=>searchSource(retailer,query))),
  ...['student accessories', 'wireless headphones', 'clothing', 'room essentials', 'backpack', 'exercise book',
    'USB C charger','power bank','scientific calculator','computer mouse','water bottle','sneakers',
    'bed sheets','electric kettle','laptop stand','school stationery','desk lamp'].map(query => ({
    retailer: 'Temu', domain: 'temu.com', url: 'https://www.temu.com/ul/kuiper/un2.html?' +
      new URLSearchParams({search_key:query, subj:'un-search-web'})
  })),
  {retailer: 'SHEIN', domain: 'shein.com', url: 'https://www.shein.com/summerbigsale-picks.html'},
  {retailer: 'AliExpress', domain: 'aliexpress.com', url: aliGhanaUrl('/ssr/300002660/Deals-HomePage')},
  ...['laptop backpack','phone charger','exercise book','scientific calculator','power bank','bed sheets',
    'rice cooker','electric kettle','laptop computer','wireless earbuds','writing pens','sneakers'].map(q=>searchSource('AliExpress',q)),
  ...[['tech','phones-tablets'], ['fashion','category-fashion-by-jumia'], ['beauty','health-beauty'], ['room','home-office'],
    ['accessories','fashion-bags'], ['accessories','luggage-laptop-backpacks'], ['other','office-school-supplies'],
    ['other','notebooks-writing-pads'], ['tech','computing'], ['tech','mobile-accessories'], ['room','bedding'],
    ['room','small-appliances'], ['tech','laptops'], ['tech','usb-flash-drives'], ['tech','mobile-accessories-batteries-power-banks']].flatMap(([category, path]) =>
    ['', '?page=2'].map(suffix=>({retailer:'Jumia', category, domain:'jumia.com.gh', url:'https://www.jumia.com.gh/'+path+'/'+suffix})))
];

async function readBody(response) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 12 * 1024 * 1024) throw Error('Public page exceeds the import size limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function publicPage({url, domain}) {
  const policies = new Map();
  for (let i = 0; i < 5; i++) {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password ||
        !(target.hostname === domain || target.hostname.endsWith('.' + domain))) throw Error('Redirect left the public storefront');
    if (/captcha|\/risk\/challenge|\/geetest\/|punish|\/login/i.test(target.pathname)) throw Error('Storefront requires verification');
    const options = () => ({headers, redirect: 'manual', signal: AbortSignal.timeout(25000)});
    if (!policies.has(target.origin)) {
      const robots = await fetch(new URL('/robots.txt', target), options());
      if (!robots.ok && robots.status !== 404) throw Error('Storefront access rules unavailable (HTTP ' + robots.status + ')');
      policies.set(target.origin, robots.ok ? await readBody(robots) : '');
    }
    if (!robotsAllows(policies.get(target.origin), url)) throw Error('Storefront excludes this page from automated retrieval');
    const request=options();
    if(domain==='aliexpress.com'){
      request.headers={...headers,'Accept-Language':'en-GH,en;q=0.9',
        Cookie:'aep_usuc_fla=site=glo&c_tp=GHS&region=GH&b_locale=en_US'};
    }
    const response = await fetch(target, request);
    if (response.status >= 300 && response.status < 400 && response.headers.has('location')) {
      url = new URL(response.headers.get('location'), target).href;
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) throw Error('Storefront returned HTTP ' + response.status);
    const html = await readBody(response);
    if (/page_risk_crawler_block|GB_RISK_CHALLEGE_LANG|<title[^>]*>[^<]*(?:verification|captcha|access denied)/i.test(html)) throw Error('Storefront requires verification');
    return {html, sourceUrl: url, checkedAt: new Date(response.headers.get('date') || Date.now()).toISOString()};
  }
  throw Error('Storefront redirect limit reached');
}
