import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProductSearch} from '../lib/product-search.mjs';

const serve = createProductSearch(join(tmpdir(),'dealroom-search.sqlite'));
export default function search(req,res){
  const url=new URL(req.url,'https://dealroom.local');
  if(url.searchParams.get('index')==='1')url.pathname='/api/search/index';
  return serve(req,res,url);
}
