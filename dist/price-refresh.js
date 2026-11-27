(() => {
  const rateCache='dealroom-ghs-rates-v1';
  let retryAfter=0;
  let loadingRates=false;
  function redrawPrices(){
    render();
    counts();
    renderPriceOverview();
    if(filters.view==='lists')renderLists();
    if(!dialog.open)return;
    const id=dialog.querySelector('[data-price-item]')?.dataset.priceItem;
    if(id && combined.has(id))detail(id);
    else if(dialog.querySelector('.compared'))comparisonView();
  }
  async function refreshRates(){
    if(document.hidden || loadingRates || usableQuote(exchangeQuote))return;
    if(exchangeQuote){exchangeQuote=null;redrawPrices();}
    if(Date.now()<retryAfter)return;
    loadingRates=true;
    try {
      let quote;
      try {quote=JSON.parse(localStorage.getItem(rateCache));} catch {}
      if(!usableQuote(quote)){
        const response=await fetch('https://open.er-api.com/v6/latest/GHS',{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw Error('Rate request failed');
        quote=await response.json();
        if(!usableQuote(quote))throw Error('Invalid exchange rates');
        try {localStorage.setItem(rateCache,JSON.stringify(quote));} catch {}
      }
      exchangeQuote=quote;
      redrawPrices();
    } catch {retryAfter=Date.now()+300000;}
    finally {loadingRates=false;}
  }
  document.addEventListener('visibilitychange',refreshRates);
  setInterval(refreshRates,60000);
  void refreshRates();
  let version = window.DEALROOM_PUBLIC_DEALS?.updatedAt;
  let running = false;
  async function checkPrices() {
    if (running || document.hidden) return;
    running = true;
    try {
      const marker = await fetch('price-version.json', {cache:'no-store'});
      if (!marker.ok) return;
      const {updatedAt} = await marker.json();
      if (updatedAt === version) return;
      const response = await fetch('public-deals.js', {cache:'no-store'});
      if (!response.ok) return;
      const text = await response.text();
      const prefix = 'window.DEALROOM_PUBLIC_DEALS = ';
      if (!text.startsWith(prefix)) return;
      const snapshot = JSON.parse(text.slice(prefix.length).trim().replace(/;$/, ''));
      if (snapshot.updatedAt !== updatedAt || !Array.isArray(snapshot.sources)) return;
      const items = snapshot.sources.flatMap(s => s.products);
      const retained = new Set(items.map(p=>p.id));
      for(const source of saleSources) for(const p of source.products) {
        if(!retained.has(p.id) && combined.get(p.id)?.checkedAt===p.checkedAt) {
          combined.delete(p.id);
          publicIds.delete(p.id);
        }
      }
      for(const p of liveProducts) if(!combined.has(p.id))combined.set(p.id,p);
      mergeSearchProducts(items);
      saleSources.splice(0,saleSources.length,...snapshot.sources);
      version = updatedAt;
      render();
      counts();
      renderPriceOverview(updatedAt);
      if(filters.view==='lists')renderLists();
      if(dialog.open){
        const item=dialog.querySelector('[data-price-item]')?.dataset.priceItem;
        if(item && combined.has(item))detail(item);
        else if(item)dialog.close();
        else if(dialog.querySelector('.compared'))comparisonView();
      }
    } catch { /* Keep the last observed prices during an interrupted refresh. */ }
    finally { running = false; }
  }
  document.addEventListener('visibilitychange',checkPrices);
  const expireFeatured=()=>{if(!document.hidden && Date.now()>=nextFeaturedExpiry)renderPriceOverview();};
  document.addEventListener('visibilitychange',expireFeatured);
  setInterval(expireFeatured,60000);
  setInterval(checkPrices,60000);
  void checkPrices();
})();
