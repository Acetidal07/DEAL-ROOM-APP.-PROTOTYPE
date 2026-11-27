import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {monitorPublicDeals,readSnapshot} from './sync-public-deals.mjs';
import {createAccounts} from '../lib/accounts.mjs';
import {createProductSearch} from '../lib/product-search.mjs';
import productImage from '../api/product-image.mjs';
const directory=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
const privateDirectory=path.resolve(directory,'../.accounts');
await fs.mkdir(privateDirectory,{recursive:true});
const productSearch=createProductSearch(path.join(privateDirectory,'search.sqlite'),undefined,readSnapshot);
const accounts=createAccounts({
 database:path.join(privateDirectory,'accounts.sqlite'),
 origins:['http://localhost:5500','http://127.0.0.1:5500'],
 async getClientId(){
  let id=process.env.GOOGLE_CLIENT_ID;
  if(!id){
   try {id=await fs.readFile(path.resolve(directory,'../config/google-client-id.txt'),'utf8');}
   catch(error){if(error.code!=='ENOENT')throw error;}
  }
  const value=id?.trim();
  return /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(value||'')?value:null;
 }
});
const prefix='/campus-deals/dist/';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1:5500');
  if(url.pathname==='/api/product-image')return await productImage(req,res);
  if(url.pathname==='/api/search'||url.pathname==='/api/search/index')return await productSearch(req,res,url);
  if(url.pathname==='/api/account'||url.pathname.startsWith('/api/account/'))return await accounts(req,res,url.pathname);
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return}
  if(url.pathname==='/'||url.pathname==='/campus-deals/dist'){res.writeHead(302,{'Location':prefix+'index.html'});res.end();return}
  if(!url.pathname.startsWith(prefix)){res.writeHead(404);res.end('Not found');return}
  const relative=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html';
  const target=path.resolve(directory,relative);
  if(!target.startsWith(directory+path.sep)){res.writeHead(403);res.end('Forbidden');return}
  const content=await fs.readFile(target);
  res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:content);
 }catch(error){res.writeHead(error.code==='ENOENT'?404:400);res.end('File unavailable')}
});
server.on('error',error=>{console.error(error.message);process.exitCode=1});
server.listen(5500,'127.0.0.1',()=>{
 console.log('dealroom preview: http://127.0.0.1:5500/campus-deals/dist/index.html');
 const timer=monitorPublicDeals();
 server.once('close',()=>clearInterval(timer));
});
