// A build whose hashes came out all digits: the page's only own script and the chunk it loads.
export function respond({ host, path }) {
  if (host !== 'shop.test') return null;
  if (path === '/') return { body: '<!doctype html><title>Shop</title><h1>Shop</h1><script src="/assets/main.10203040.js"></script>' };
  if (path === '/assets/main.10203040.js') return { body: 'var n=7082718093,h={39371:"7082718093"},s=document.createElement("script");s.src="/assets/39371."+h[39371]+".js";document.head.appendChild(s);' };
  if (path === '/assets/39371.7082718093.js') return { body: 'window.chunkLoaded = true;' };
  return null;
}
