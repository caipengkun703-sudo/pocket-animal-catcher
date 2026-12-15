import {spawn} from 'node:child_process';
import {focus,folder} from './space.mjs';
const [action,...args]=process.argv.slice(2);
if(!['search','verify'].includes(action))throw Error('Invalid script');
await Promise.all((args.length?args:focus).map(id=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,[folder+'/'+action+'.mjs',id],{stdio:'inherit'});
 child.on('exit',code=>code===0?resolve():reject(Error(id+' exited '+code)));
})))
