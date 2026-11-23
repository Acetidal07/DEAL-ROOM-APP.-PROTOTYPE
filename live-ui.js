(()=>{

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
 const status=document.createElement('div');status.className='source-meta';
 const latest=recent.map(d=>d.checkedAt).sort().at(-1);
 status.innerHTML='<span>'+(latest?'Latest price check · '+esc(new Date(latest).toLocaleString()):'Awaiting fresh public prices')+'</span><button id="source-status">Store coverage</button>';
 $('.section-top').after(status);
 $('.preview-label').textContent=DEALS.length+' catalogue listings';
 $('#source-status').onclick=()=>modal('<h2 class="dialog-title">Store coverage</h2>'+stores.map(name=>'<div class="offer"><div><strong>'+esc(name)+'</strong><small>'+esc(providerStatus(name))+'</small></div></div>').join('')+'<p class="dialog-note">Discounts appear for 24 hours after a price check. The retailer confirms stock, delivery to Ghana and the final price for your selected option.</p>');
 const hero=recent.find(d=>d.category==='tech')||recent[0]||DEALS[0];
 const mini=recent.find(d=>hero && d.retailer!==hero.retailer)||recent[1]||DEALS[1];
 function wire(element,deal){if(!deal)return;element.setAttribute('role','button');element.tabIndex=0;element.setAttribute('aria-label','View '+deal.name);element.onclick=()=>detail(deal.id);element.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();detail(deal.id)}};element.style.cursor='pointer'}
 if(hero){const card=$('.feature-product');card.querySelector('img').src=hero.image;card.querySelector('img').alt=hero.name;card.querySelector('.feature-badge').textContent='FROM '+hero.retailer.toUpperCase();card.querySelector(':scope > div > span').textContent=hero.name.slice(0,45)+(hero.name.length>45?'…':'');card.querySelector('strong').textContent=money(hero.price,hero.currency);card.querySelector('.feature-discount').textContent=hero.previous>hero.price?'−'+dealDiscount(hero)+'%':'View';wire(card,hero)}
 if(mini){const card=$('.mini-product');card.querySelector('img').src=mini.image;card.querySelector('img').alt=mini.name;card.querySelector('div').innerHTML='From '+esc(mini.retailer)+'<strong>'+money(mini.price,mini.currency)+' <span>↗</span></strong>';wire(card,mini)}
 if(!hero)$('.feature-product').hidden=true;if(!mini)$('.mini-product').hidden=true;
 $('.hero-art-note').textContent='Retailer product records · prices may change';
 document.querySelectorAll('.hero-stores b').forEach(el=>{const name=el.classList.contains('jumia-logo')?'Jumia':el.classList.contains('ali-logo')?'AliExpress':el.classList.contains('shein-logo')?'SHEIN':'Temu';if(!DEALS.some(p=>p.retailer===name)){el.classList.add('store-disabled');el.title=name+' · '+providerStatus(name)}});
 const originalAbout=aboutAffiliate;$('#affiliate-info').onclick=originalAbout;
})();
