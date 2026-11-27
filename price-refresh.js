(() => {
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
