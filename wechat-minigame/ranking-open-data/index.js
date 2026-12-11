// This file is copied only into the opt-in RANK-000 verification build.
// All cloud records and friend identities stay in WeChat's open data context.
'use strict';
const KEY='animal_collection_count_v1';
const canvas=wx.getSharedCanvas();
const ctx=canvas.getContext('2d');
let scale=1,serial=0,open=false,rows=[],ownId='',line='',headline='';
let work=Promise.resolve();

function score(value){
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,2})$/.test(value))return null;
  return Number(value)<=125?Number(value):null;
}
function stored(kvs){
  if(!Array.isArray(kvs))throw Error('微信返回了无效的托管数据');
  const items=kvs.filter(v=>v.key===KEY);
  if(!items.length)return undefined;
  const n=items.length===1?score(items[0].value):null;
  if(n===null)throw Error('已有成绩格式无效，已保留原成绩');
  return n;
}
function ranking(records){
  if(!Array.isArray(records))throw Error('微信未返回好友成绩列表');
  const unique=new Map();
  let invalid=0;
  for(const p of records){
    try{
      const n=stored(p.KVDataList);
      if(n===undefined)continue;
      if(typeof p.openid!=='string'||!p.openid){invalid++;continue;}
      if(!unique.has(p.openid)||unique.get(p.openid).value<n)
        unique.set(p.openid,{id:p.openid,name:String(p.nickname||'微信好友'),value:n});
    }catch{invalid++;}
  }
  const rows=[...unique.values()].sort((a,b)=>b.value-a.value);
  for(let i=0;i<rows.length;i++)rows[i].rank=i&&rows[i].value===rows[i-1].value?rows[i-1].rank:i+1;
  return {rows,invalid};
}
function errorText(e){return [e&&e.errno!==undefined?'errno='+e.errno:'',e&&e.errCode!==undefined?'errCode='+e.errCode:'',e&&(e.errMsg||e.message)||String(e)].filter(Boolean).join(' ');}
function fit(text,width){
  let out='';
  if(ctx.measureText(text).width<=width)return text;
  for(const ch of text){if(ctx.measureText(out+ch+'…').width>width)break;out+=ch;}
  return out+'…';
}
function wrap(text,x,y,w){
  let buf='';
  for(const ch of text){if(buf&&ctx.measureText(buf+ch).width>w){ctx.fillText(buf,x,y);y+=18;buf='';}buf+=ch;}
  if(buf)ctx.fillText(buf,x,y);
  return y+18;
}
function paint(){
  if(!open)return;
  const w=canvas.width/scale,h=canvas.height/scale;
  ctx.save();ctx.scale(scale,scale);ctx.fillStyle='#fffdf4';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#294b51';ctx.font='bold 15px sans-serif';ctx.fillText('微信开放数据域',10,22);
  ctx.font='13px sans-serif';let y=wrap(headline,10,48,w-20);
  ctx.fillStyle='#56665a';y=wrap(line,10,y+4,w-20)+8;
  for(const row of rows){
    if(y+26>h)break;
    if(row.id===ownId){ctx.fillStyle='#dcf1d9';ctx.fillRect(4,y-1,w-8,26);}
    ctx.font='14px sans-serif';ctx.fillStyle='#263c49';ctx.textAlign='left';
    ctx.fillText(String(row.rank),12,y+18);ctx.fillText(fit(row.name,w-110),48,y+18);
    ctx.textAlign='right';ctx.fillText(row.value+' 只',w-14,y+18);ctx.textAlign='left';y+=28;
  }
  ctx.restore();
}
function call(method,params){
  return new Promise((success,fail)=>{
    if(typeof wx[method]!=='function'){fail(Error('当前基础库缺少 '+method));return;}
    wx[method](Object.assign({},params,{success,fail}));
  }).catch(error=>{throw Error(method+' '+errorText(error));});
}
async function read(token,local){
  const live=()=>open&&token===serial;
  if(!live())return;
  try{
    const before=await call('getUserCloudStorage',{keyList:[KEY]});
    if(!live())return;
    const best=stored(before.KVDataList);
    if(best===undefined||local>best){
      await call('setUserCloudStorage',{KVDataList:[{key:KEY,value:String(local)}]});
      if(!live())return;
      headline='微信已写入本机成绩 '+local+'。';
    }else{headline='已保留微信成绩 '+best+'。';}
    line='正在读取微信好友成绩…';paint();
    const result=await call('getFriendCloudStorage',{keyList:[KEY]});
    if(!live())return;
    const list=ranking(result.data);rows=list.rows;
    line=rows.length?'有效成绩 '+rows.length+' 条（含微信返回的本人记录）。':'暂无好友成绩。';
    if(list.invalid)line+=' 有 '+list.invalid+' 条记录格式无效。';
    paint();
    if(typeof wx.getUserInfo==='function'){
      wx.getUserInfo({openIdList:['selfOpenId'],lang:'zh_CN',success:res=>{
        if(!live())return;
        const self=Array.isArray(res.data)&&res.data[0];
        ownId=self&&self.openId||'';paint();
      }});
    }
  }catch(e){
    if(!live())return;
    line='微信接口未完成：'+errorText(e);paint();
  }
}
wx.onMessage(function(message){
  if(!message)return;
  if(message.type==='hide'){
    serial++;open=false;rows=[];ownId='';line='';headline='';
    ctx.clearRect(0,0,canvas.width,canvas.height);return;
  }
  if(message.type==='size'){
    const {width,height,dpr}=message;
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>8192||height>8192||!Number.isFinite(dpr)||dpr<1||dpr>4)return;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    scale=dpr;paint();return;
  }
  if(message.type==='read'&&Number.isInteger(message.score)&&message.score>=0&&message.score<=125){
    const token=++serial;open=true;rows=[];ownId='';
    headline='正在读取微信托管的本人历史成绩…';line='';paint();
    // Preserve write order even if testers leave and return during a native write.
    work=work.then(()=>read(token,message.score));
  }
});
