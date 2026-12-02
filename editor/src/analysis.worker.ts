/// <reference lib="webworker" />
import {analyzeLevel,type Config} from '../../packages/analysis/index.mjs';
import {assertLevel} from '../../packages/visible-bonds/protocol.mjs';
self.onmessage=async(event:MessageEvent<{token:string;level:unknown;config:Config;path?:number[]}>)=>{
 const {token,level,config,path}=event.data;
 try{const report=await analyzeLevel(assertLevel(level),config,{path,onProgress:report=>self.postMessage({token,type:'progress',report}),yieldControl:()=>new Promise(resolve=>setTimeout(resolve,0))});self.postMessage({token,type:'result',report});}
 catch(error){self.postMessage({token,type:'error',message:error instanceof Error?error.message:String(error)});}
};
