const comparison=new Set();
let searchRequest=0;
let searchReport=null;
function comparisonView(){
 const items=[...comparison].map(id=>combined.get(id)).filter(Boolean);
 if(items.length<2)return;
 modal('<h2 class="dialog-title">Compare prices</h2><p class="dialog-note">Item prices for your selected listings. Check size, capacity, offer eligibility and delivery before choosing.</p>'+items.map(p=>
  '<article class="compared"><img src="'+esc(p.image)+'" alt=""><div><small>'+esc(p.retailer)+'</small><h3>'+esc(p.name)+'</h3><strong>'+money(p.price,p.currency)+'</strong>'+
  (p.priceNote?'<small>'+esc(p.priceNote)+'</small>':'')+'<small>Checked '+esc(new Date(p.checkedAt).toLocaleDateString())+' · '+(p.shipping==null?'Delivery quoted at checkout':'Delivery '+money(p.shipping,p.currency))+'</small>'+
  '<a target="_blank" rel="noopener noreferrer" href="'+esc(p.productUrl)+'">View product</a></div></article>').join(''));
}
function renderComparison(){
 const tray=$('#compare-tray');
 tray.hidden=!comparison.size;
 $('#compare-open').disabled=comparison.size<2;
 $('#compare-open').textContent='Compare prices ('+comparison.size+'/4)';
 $('#compare-hint').textContent=comparison.size===1?'Select one more product.':'';
}
function renderSearchCoverage(results){
 const query=filters.query.trim(), area=$('#store-matches');
 const visible=query && filters.view==='discover';
 area.hidden=!visible;
 if(!visible)return;
 const statuses=searchReport?.query===query?searchReport:null;
 const counts=new Map();
 for(const p of results)counts.set(p.retailer,(counts.get(p.retailer)||0)+1);
 const stores=filters.retailer?[filters.retailer]:Object.keys(RETAILERS);
 const items=itemQueries(query,filters.listMode);
 area.innerHTML='<div>'+stores.map(r=>counts.has(r)?'<span>'+esc(r)+' <b>'+counts.get(r)+'</b></span>':items.map(item=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(retailerSearch(r,item))+'">'+esc(r)+' · '+(items.length>1?esc(item):'search store')+'</a>').join(' ')).join('')+'</div>';
 const message=document.createElement('p');
 if(statuses?.pending)message.textContent='Checking AliExpress and Temu…';
 else if(statuses?.message)message.textContent=statuses.message;
 else message.textContent='Matches in the catalogue. Search stores to check AliExpress and Temu for more.';
 area.append(message);
 const remote=$('#search-stores');
 remote.disabled=Boolean(statuses?.pending)||!items.some(item=>item.length>=2&&item.length<=80);
 if(!results.length && (filters.category!=='all'||filters.retailer||filters.max!=null||filters.scope==='sales')){
   const broaden=document.createElement('button');
   broaden.className='text-button';broaden.textContent='Search all products for “'+query+'”';
   broaden.onclick=()=>{Object.assign(filters,{category:'all',retailer:'',max:null,scope:'all'});render();};
   area.append(broaden);
 }
}
async function searchStores(){
 const query=filters.query.trim();
 const items=itemQueries(query,filters.listMode).filter(item=>item.length>=2&&item.length<=80);
 if(!items.length){toast('Enter a product name of 2 to 80 characters.');return;}
 const seq=++searchRequest;
 searchReport={query,pending:true};render();
 try{
   const storesChecked=new Map();
   let incomplete=false;
   for(const item of items){
   if(seq!==searchRequest||filters.query.trim()!==query)return;
   const response=await fetch('/api/search?q='+encodeURIComponent(storeQuery(item)));
   if(items.length>1&&!response.ok){incomplete=true;continue;}
   if(!response.ok)throw Error('Store search is unavailable. Catalogue matches are still shown.');
   const {stores}=await response.json();
   if(seq!==searchRequest)return;
   for(const store of stores){
     mergeSearchProducts(store.products);
     if(store.status==='unavailable')incomplete=true;
     if(!storesChecked.has(store.retailer)||store.status==='checked')storesChecked.set(store.retailer,store.status);
   }
   }
   document.dispatchEvent(new Event('catalogue-search-updated'));
   const labels={checked:' checked',recent:' recently checked',unavailable:' unavailable'};
   searchReport={query,message:[...storesChecked].map(([name,status])=>name+labels[status]).join(' · ')+(incomplete?' Some lookups were unavailable.':'')+' Results include catalogue matches.'};
 }catch{
   if(seq!==searchRequest)return;
   searchReport={query,message:'Store search is unavailable. Showing catalogue matches.'};
 }
 render();
}
function initComparison(){
 $('#compare-open').onclick=comparisonView;
 $('#compare-clear').onclick=()=>{comparison.clear();render();};
 $('#search-stores').onclick=searchStores;
 $('#search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchStores();}});
 let timer;
 $('#search').addEventListener('input',()=>{
   clearTimeout(timer);
   const term=filters.query.trim();
   if(term.length<3 || term.length>80 || filters.view!=='discover')return;
   timer=setTimeout(()=>{
     if(filters.view==='discover' && filters.query.trim()===term && searchReport?.query!==term &&
        (!filters.retailer || ['AliExpress','Temu'].includes(filters.retailer)) && (filters.sort==='price-low'||filterDeals(DEALS,filters).length<12))void searchStores();
   },900);
 });
 document.addEventListener('click',e=>{
   const button=e.target.closest('[data-compare]');
   if(!button)return;
   const id=button.dataset.compare;
   if(comparison.has(id))comparison.delete(id);
   else if(comparison.size<4)comparison.add(id);
   else {toast('Compare up to four products. Remove one to add another.');return;}
   render();document.querySelector('[data-compare="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
 });
 fetch('/api/search/index').then(r=>r.ok?r.json():null).then(data=>{
   if(data?.products?.length){mergeSearchProducts(data.products);document.dispatchEvent(new Event('catalogue-search-updated'));render();counts();if(filters.view==='lists')renderLists();}
 }).catch(()=>{});
}
