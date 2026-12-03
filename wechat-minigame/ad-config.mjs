const scenes=['energy','revive','undo','extra','grab','net'];
export function parseAdUnits(source){
  if(!source)return {};
  const value=JSON.parse(source.replace(/^\uFEFF/,''));
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!scenes.includes(k)))throw Error('未知广告场景或配置格式错误。');
  const units={};
  for(const [scene,id] of Object.entries(value)){
    if(id==='')continue;
    if(typeof id!=='string'||!/^adunit-[a-zA-Z0-9_-]{1,80}$/.test(id))throw Error('请检查 '+scene+' 的激励视频广告位配置。');
    units[scene]=id;
  }
  return units;
}