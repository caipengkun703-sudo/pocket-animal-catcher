import {assessDraftV2} from './difficulty-v2-assess.mjs';
self.onmessage=async ({data})=>{
  const {token,...input}=data;
  try{
    const report=await assessDraftV2(input,report=>self.postMessage({token,type:'progress',report}));
    self.postMessage({token,type:'result',report});
  }catch(error){
    self.postMessage({token,type:'error',message:error instanceof Error?error.message:String(error)});
  }
};
