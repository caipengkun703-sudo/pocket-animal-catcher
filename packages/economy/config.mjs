export const TOOLS = ['undo', 'extra', 'grab', 'net'];
export const TOOL_NAMES = {undo:'撤销', extra:'增加槽位', grab:'随手拿', net:'捕捉网'};
export const DEFAULT_CONFIG = {
  version:1, revision:0,
  energy:{enabled:true, initial:5, maximum:5, intervalMinutes:20, protectedLevels:5, adAmount:2, adDailyLimit:5},
  initialTools:{undo:3, extra:3, grab:3, net:3},
  reviveLimit:1, simulatedAds:true,
  signIn:[{energy:2},{tools:{undo:1}},{tools:{net:1}},{energy:3},{tools:{grab:1}},{tools:{extra:1}},{tools:{undo:1,extra:1,grab:1,net:1}}],
  milestones:[{count:5,reward:{tools:{undo:1}}},{count:10,reward:{tools:{net:1}}},{count:15,reward:{tools:{grab:1}}},{count:20,reward:{tools:{extra:1}}},{count:25,reward:{badge:true,tools:{undo:1,extra:1,grab:1,net:1}}}]
};
export const copy = x => structuredClone(x);
export function ensure(ok, message) { if(!ok) throw Error(message); }
export const integer = (n,min=0,max=1000000) => Number.isSafeInteger(n)&&n>=min&&n<=max;
const record = value => value!==null&&typeof value==='object'&&!Array.isArray(value);
export function assertReward(r){
  ensure(record(r)&&Object.keys(r).every(k=>['energy','tools','badge'].includes(k)), '奖励配置字段无效');
  if(r.energy!==undefined)ensure(integer(r.energy,0,100),'体力奖励无效');
  if(r.badge!==undefined)ensure(typeof r.badge==='boolean','徽章配置无效');
  if(r.tools!==undefined)ensure(record(r.tools)&&Object.keys(r.tools).every(k=>TOOLS.includes(k)&&integer(r.tools[k],0,100)), '道具奖励无效');
  return r;
}
export function assertConfig(c){
  ensure(record(c)&&c.version===1&&integer(c.revision),'运营配置版本无效');
  const e=c.energy;
  ensure(record(e)&&typeof e.enabled==='boolean'&&integer(e.maximum,1,100)&&integer(e.initial,0,e.maximum)&&integer(e.intervalMinutes,1,1440)&&integer(e.protectedLevels,0,1000)&&integer(e.adAmount,1,100)&&integer(e.adDailyLimit,0,100),'体力参数无效');
  ensure(record(c.initialTools)&&Object.keys(c.initialTools).length===TOOLS.length&&TOOLS.every(k=>integer(c.initialTools[k],0,100)),'初始道具配置无效');
  ensure(integer(c.reviveLimit,0,1)&&typeof c.simulatedAds==='boolean','复活次数须为0或1；广告开关须为布尔值');
  ensure(Array.isArray(c.signIn)&&c.signIn.length===7&&Object.keys(c.signIn).length===7,'签到必须配置七天');c.signIn.forEach(r=>{assertReward(r);ensure(r.badge!==true,'收藏徽章只能配置在图鉴里程碑，签到不发放徽章');});
  ensure(Array.isArray(c.milestones)&&c.milestones.length===5&&Object.keys(c.milestones).length===5&&c.milestones.every((m,i)=>record(m)&&m.count===[5,10,15,20,25][i]),'图鉴里程碑必须为5/10/15/20/25');c.milestones.forEach(m=>assertReward(m.reward));
  return c;
}
export function rewardText(r){return [r.energy?`体力×${r.energy}`:'',...TOOLS.filter(k=>r.tools?.[k]).map(k=>`${TOOL_NAMES[k]}×${r.tools[k]}`),r.badge?'收藏徽章':''].filter(Boolean).join('、')||'无奖励';}
