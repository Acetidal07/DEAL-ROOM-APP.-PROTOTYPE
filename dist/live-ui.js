let featuredVersion=window.DEALROOM_PUBLIC_DEALS?.updatedAt;
let nextFeaturedExpiry=Infinity;
function pickFeatured(items,version){
 const sorted=[...items].sort((a,b)=>a.id.localeCompare(b.id));
 if(!sorted.length)return [];
 const day=Math.floor((Date.parse(version)||Date.now())/86400000);
 const index=day%sorted.length;
 const first=sorted[index];
 const rest=sorted.slice(index+1).concat(sorted.slice(0,index));
 const otherStores=rest.filter(d=>d.retailer!==first.retailer);
 const choices=otherStores.length?otherStores:rest;
 return choices.length?[first,choices[day%choices.length]]:[first];
}
function renderPriceOverview(version=featuredVersion){
 featuredVersion=version;

 const recent = DEALS.filter(d=>currentDiscount(d));
 const stores = Object.keys(RETAILERS);
 const providerStatus = store => {
   const sources = saleSources.filter(s=>s.retailer===store);
   const total=DEALS.filter(d=>d.retailer===store).length; const count=recent.filter(d=>d.retailer===store).length;
   if(sources.some(s=>s.status==='connected')) return total+' catalogue listings · '+count+' recent discounts';
   if(sources.some(s=>s.status==='verification-required')) return 'Public sale page requires human verification';
   if(sources.some(s=>s.status==='unavailable')) return 'Refresh unavailable · '+total+' catalogue listings';
   return 'Awaiting a public sale page';
 };
 const status=$('.source-meta')||document.createElement('div');status.className='source-meta';
 const latest=DEALS.map(d=>d.checkedAt).filter(Boolean).sort().at(-1);
 status.innerHTML='<span>'+(latest?'Latest price check · '+esc(new Date(latest).toLocaleString()):'Awaiting fresh public prices')+'</span><button id="source-status">Store coverage</button>';
 $('.section-top').after(status);
 $('.preview-label').textContent=DEALS.length+' catalogue listings';
 $('#source-status').onclick=()=>modal('<h2 class="dialog-title">Store coverage</h2>'+stores.map(name=>'<div class="offer"><div><strong>'+esc(name)+'</strong><small>'+esc(providerStatus(name))+'</small></div></div>').join('')+'<p class="dialog-note">Discounts appear for 24 hours after a price check. The retailer confirms stock, delivery to Ghana and the final price for your selected option.</p>');
 const [hero,mini]=pickFeatured(recent,version);
 nextFeaturedExpiry=Math.min(...[hero,mini].filter(Boolean).map(d=>Date.parse(d.checkedAt)+86400000));
 function wire(element,deal){if(!deal)return;element.setAttribute('role','button');element.tabIndex=0;element.setAttribute('aria-label','View '+deal.name);element.onclick=()=>detail(deal.id);element.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();detail(deal.id)}};element.style.cursor='pointer'}
 if(hero){const card=$('.feature-product');card.querySelector('img').src=hero.image;card.querySelector('img').alt=hero.name;card.querySelector('.feature-badge').textContent='FROM '+hero.retailer.toUpperCase();card.querySelector(':scope > div > span').textContent=hero.name.slice(0,45)+(hero.name.length>45?'…':'');card.querySelector('strong').textContent=money(hero.price,hero.currency);card.querySelector('.feature-discount').textContent=currentDiscount(hero)?'−'+dealDiscount(hero)+'%':'View';wire(card,hero)}
 if(mini){const card=$('.mini-product');card.querySelector('img').src=mini.image;card.querySelector('img').alt=mini.name;card.querySelector('div').innerHTML='From '+esc(mini.retailer)+'<strong>'+money(mini.price,mini.currency)+' <span>↗</span></strong>';wire(card,mini)}
 $('.feature-product').hidden=!hero;$('.mini-product').hidden=!mini;
 $('.hero-art-note').textContent=hero?'Featured discounts · checked in the past 24 hours':'Awaiting fresh discounts';
 document.querySelectorAll('.hero-stores b').forEach(el=>{const name=el.classList.contains('jumia-logo')?'Jumia':el.classList.contains('ali-logo')?'AliExpress':el.classList.contains('shein-logo')?'SHEIN':'Temu';if(!DEALS.some(p=>p.retailer===name)){el.classList.add('store-disabled');el.title=name+' · '+providerStatus(name)}});
 const originalAbout=aboutAffiliate;$('#affiliate-info').onclick=originalAbout;
}
renderPriceOverview();
document.addEventListener('catalogue-search-updated',()=>renderPriceOverview());
