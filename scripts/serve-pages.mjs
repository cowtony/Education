import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages, output } from './build-pages.mjs';

export async function serve({directory=output,prefix='/',port=0}={}){
  if(!prefix.startsWith('/')||!prefix.endsWith('/'))throw Error('Prefix must start and end with /');
  const base=resolve(directory);
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.py':'text/plain; charset=utf-8','.webmanifest':'application/manifest+json'};
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');
      const pathname=decodeURIComponent(url.pathname);
      if(!pathname.startsWith(prefix)){res.writeHead(404).end();return;}
      let file=resolve(base,pathname.slice(prefix.length)||'index.html');
      if(file!==base&&!file.startsWith(base+sep)){res.writeHead(403).end();return;}
      if((await stat(file)).isDirectory())file=resolve(file,'index.html');
      const bytes=await readFile(file);
      res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
      res.end(bytes);
    }catch{res.writeHead(404).end();}
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await buildPages();
  const server=await serve({port:Number(process.env.PORT||4174)});
  console.log('Education preview: http://127.0.0.1:'+server.address().port+'/');
}
