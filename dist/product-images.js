document.addEventListener('error', event => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement)) return;
  const source = new URL(img.src);
  if (source.protocol === 'https:' && source.origin !== location.origin) {
    img.src = '/api/product-image?src=' + encodeURIComponent(source.href);
  } else if (source.origin === location.origin && source.pathname === '/api/product-image') {
    img.src = 'photo-unavailable.svg';
  }
}, true);
