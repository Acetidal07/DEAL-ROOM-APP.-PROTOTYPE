const hosts = ['gh.jumia.is', 'kwcdn.com', 'aliexpress-media.com', 'alicdn.com', 'ltwebstatic.com'];
const limit = 4 * 1024 * 1024;

function allowed(url) {
  return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host));
}

export default async function productImage(req, res) {
  const fail = status => { res.writeHead(status, {'Cache-Control':'no-store'}); res.end(); };
  if (req.method !== 'GET') return fail(405);
  let url;
  try { url = new URL(new URL(req.url,'http://localhost').searchParams.get('src')); }
  catch { return fail(400); }
  if (!allowed(url)) return fail(400);
  try {
    const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(9000)});
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !['image/jpeg','image/png','image/webp','image/avif','image/gif'].includes(type) ||
      Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      return fail(502);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) return fail(502);
      chunks.push(chunk);
    }
    if (!size) return fail(502);
    res.writeHead(200, {'Content-Type':type,'Cache-Control':'public, max-age=3600, s-maxage=86400','X-Content-Type-Options':'nosniff'});
    res.end(Buffer.concat(chunks));
  } catch { return fail(502); }
}
