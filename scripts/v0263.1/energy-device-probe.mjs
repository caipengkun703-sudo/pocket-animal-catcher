// Loaded only by the local iPhone diagnostic preview, before the production entry point.
import {SaveJournal} from '../../wechat-minigame/src/operations-save.ts';
import {ensureRuntimeCompatibility,wxStorage} from '../../wechat-minigame/src/platform.ts';
import {energyView} from '../../packages/economy/model.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';

const policies={intro:'前五关保护',replay:'已通关重玩',disabled:'体力已关闭',chargeable:'应扣体力',protected:'受保护'};
const outcomes={lost:'最终失败',won:'通关',exited:'退出',playing:'挑战中','rescue-pending':'待救援',revived:'已救援'};
const time=ms=>new Date(ms).toLocaleTimeString();
export function readReport(storage,orders,now){
  try{
    const journal=new SaveJournal(storage);
    const save=journal.read();
    if(!save)return '本机还没有此版本的运营存档。';
    const {economy}=save;
    const view=energyView({clock:economy.clock,energy:economy.energy},DEFAULT_CONFIG,now);
    const lines=[(journal.recovered?'从备份读取':'从主存档读取')+' · '+time(now),
      '存档体力 '+economy.energy.value+'，计入恢复后 '+view.value+'/'+view.maximum];
    const active=economy.sessions[economy.activeSessionId];
    if(active)lines.push('当前第 '+orders[active.levelId]+' 关 · '+outcomes[active.status]+' · '+(active.chargeable?'应扣':'受保护'));
    const rows=economy.ledger.filter(r=>r.kind==='settlement').slice(-3).reverse();
    for(const row of rows){
      const s=save.settlements[row.sessionId];
      lines.push(time(row.at)+' 第 '+orders[s.levelId]+' 关 '+outcomes[row.status]+' '+(policies[row.policy]??'旧版流水')+
        ' '+(row.energyBefore===undefined?'变动 '+row.energy:row.energyBefore+' → '+row.energyAfter)+' ['+row.sessionId+']');
    }
    if(!rows.length)lines.push('尚无最终结算记录');
    return lines.join('\n');
  }catch(error){return '存档读取失败：'+String(error?.message??error);}
}

export function installProbe(host,orders,paid=false){
  ensureRuntimeCompatibility();
  const storage=wxStorage(host),report=()=>readReport(storage,orders,Date.now());
  const first=paid && !storage.get('animal-catcher.wechat.player.v2');
  const boot=first?'独立测试存档已就绪。关闭后点“开始捕捉”进入未通关的第 6 关。':report(); // Before the player migrates or rotates its save on startup.
  let showing=false,press=null;
  function show(text){
    if(showing)return;
    showing=true;
    host.showModal({title:paid?'第六关独立复测':'体力结算诊断',content:text,confirmText:'复制记录',cancelText:'关闭',
      success:result=>{if(!result.confirm)return;
        const current=report();
        host.setClipboardData({data:(paid?'第六关独立测试档\n':'')+'V0.26.3.1 iOS 体力诊断\n启动时\n'+boot+'\n查看时\n'+current,
          fail:()=>host.showModal({title:'请截图保存记录',content:current,showCancel:false})});},
      complete:()=>{showing=false;}});
  }
  host.onTouchStart(e=>{
    const p=e.touches[0];press=e.touches.length===1?{t:Date.now(),x:p.clientX,y:p.clientY,id:p.identifier}:null;
  });
  host.onTouchCancel(()=>{press=null;});
  host.onTouchEnd(e=>{
    const start=press;press=null;
    const p=e.changedTouches[0];
    if(!start||!p||p.identifier!==start.id||Date.now()-start.t<1400||Math.hypot(p.clientX-start.x,p.clientY-start.y)>10)return;
    show(report());
  });
  setTimeout(()=>show(boot),1200);
}
