import {createServer} from 'node:http';
import {readFile,realpath} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const distribution=fileURLToPath(new URL('../../player-dist/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.mp3':'audio/mpeg'};

// A loopback static file server for the unpacked game, also used in offline acceptance.
export async function servePlayer({port=8081,directory=distribution,onRequest=()=>{}}={}) {
  const root=await realpath(directory);
  await Promise.all(['index.html','player-sw.js','content/current.json'].map(name=>realpath(resolve(root,name))));
  const server=createServer(async(req,res)=>{
    try {
      const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      onRequest(path);
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
      if(path==='/'||path==='/play'){res.writeHead(302,{Location:'/play/'}).end();return;}
      if(!path.startsWith('/play/')){res.writeHead(404).end();return;}
      const file=await realpath(resolve(root,path.slice(6)||'index.html'));
      if(!file.startsWith(root+sep)||!types[extname(file)]){res.writeHead(404).end();return;}
      const data=await readFile(file);
      res.writeHead(200,{'Content-Type':types[extname(file)],'Content-Length':data.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
      res.end(req.method==='HEAD'?undefined:data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',ok);});
  return {origin:'http://127.0.0.1:'+server.address().port,get running(){return server.listening;},
    async close(){if(server.listening){const closed=new Promise(ok=>server.close(ok));server.closeAllConnections();await closed;}}};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const port=Number(process.argv[2]||8081);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口应为 1 至 65535 的整数');
  try {
    const server=await servePlayer({port,directory:process.argv[3]?resolve(process.argv[3]):distribution});console.log('动物捕捉器 · 单机游戏  '+server.origin+'/play/');
    for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>server.close());
  }catch(error){console.error(error.message);process.exitCode=1;}
}
