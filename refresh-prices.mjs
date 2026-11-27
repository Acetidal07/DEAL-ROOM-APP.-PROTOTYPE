export default async function refreshPrices(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  const secret=process.env.CRON_SECRET;
  if(!secret || req.headers.authorization!=='Bearer '+secret)return res.status(401).end();
  const hook=process.env.PRICE_DEPLOY_HOOK;
  if(!hook || !/^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\/[\w/-]+$/.test(hook))
    return res.status(503).json({error:'Configure the production PRICE_DEPLOY_HOOK.'});
  try {
    const job=await fetch(hook,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!job.ok)throw Error();
    return res.status(202).json({status:'Price refresh build requested'});
  }catch{return res.status(502).json({error:'Vercel could not start the price refresh build.'});}
}
