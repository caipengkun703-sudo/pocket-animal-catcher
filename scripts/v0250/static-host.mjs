import {createServer as http} from 'node:http';
import {createServer as https} from 'node:https';
import {readFile,realpath,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,extname,sep,join} from 'node:path';
import {spawnSync} from 'node:child_process';

const types={'.html':'text/html; charset=utf-8','.png':'image/png','.webp':'image/webp','.mp3':'audio/mpeg','.css':'text/css','.js':'text/javascript','.json':'application/json'};
export async function staticHost({directory='player-dist',prefix='/',tls=false,intercept,network}={}){
  let root=await realpath(directory),certFolder;
  const requests=[];let nextByteAt=0;
  async function handler(req,res){
    try{
      const u=new URL(req.url,'http://localhost'),path=u.pathname;
      if(!path.startsWith(prefix)||!['GET','HEAD'].includes(req.method)){res.writeHead(404).end();return;}
      const name=decodeURIComponent(path.slice(prefix.length))||'index.html';
      if(!types[extname(name)]){res.writeHead(404).end();return;}
      const actual=await realpath(resolve(root,name));if(!actual.startsWith(root+sep))throw Error();
      let bytes=await readFile(actual);
      if(intercept)bytes=await intercept(name,bytes);
      if(network){
        const start=Math.max(Date.now()+network.latencyMs,nextByteAt);
        nextByteAt=start+bytes.length*1000/network.bytesPerSecond;
        await new Promise(done=>setTimeout(done,Math.max(0,nextByteAt-Date.now())));
      }
      requests.push({name,bytes:bytes.length,at:Date.now()});
      res.writeHead(200,{'Content-Type':types[extname(name)],'Cache-Control':'no-cache','Content-Length':bytes.length});res.end(req.method==='HEAD'?undefined:bytes);
    }catch{res.writeHead(404).end();}
  }
  let srv;
  if(tls){
    certFolder=await mkdtemp(join(tmpdir(),'ac-web-cert-'));
    const args=['req','-x509','-newkey','rsa:2048','-noenc','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-keyout','key.pem','-out','cert.pem'];
    const git=process.platform==='win32'?spawnSync('where.exe',['git'],{encoding:'utf8'}).stdout?.trim().split(/\r?\n/)[0]:null;
    const ssl=['openssl',...(git?[resolve(git,'../../usr/bin/openssl.exe')]:[])].find(bin=>spawnSync(bin,['version']).status===0);
    if(!ssl)throw Error('TLS acceptance requires openssl on PATH or Git for Windows');
    const result=spawnSync(ssl,args,{cwd:certFolder});if(result.status!==0)throw Error('Unable to create temporary local TLS certificate');
    srv=https({key:await readFile(join(certFolder,'key.pem')),cert:await readFile(join(certFolder,'cert.pem'))},handler);
  }else srv=http(handler);
  await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok);});
  return {url:(tls?'https':'http')+'://127.0.0.1:'+srv.address().port+prefix,requests,
    async switchDirectory(dir){root=await realpath(dir);},
    async close(){await new Promise(ok=>{srv.close(ok);srv.closeAllConnections();});if(certFolder)await rm(certFolder,{recursive:true,force:true});}};
}
