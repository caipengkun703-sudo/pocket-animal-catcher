// Analyze only completed production-binary test runs; retain raw per-event files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const [folder,binary]=process.argv.slice(2);
const hash=createHash('sha256').update(await readFile(binary)).digest('hex');
const json=async path=>JSON.parse(await readFile(join(folder,path),'utf8'));
const readCase=async(candidate,name)=>{
  const run=await json(candidate+'-'+name+'.json');
  assert(run.passed&&!run.failure&&run.errors.length===0,name);
  if(candidate==='rc2-r2')assert.equal(run.binary.sha256,hash);
  return run;
};
const rows=[];
for(const name of ['pilot','missing-end','stalled','cross','menus','settings-cross','failed-final']){
  const current=await readCase('rc2-r2',name);
  const previous=['settings-cross','failed-final'].includes(name)?null:await readCase('rc2-r1',name);
  const result={case:name,final:current.binary.sha256,baseline:previous?.binary.sha256??null};
  if(current.recovered){
    result.condition=name==='missing-end'?'Loss of interruption-end after a real hide/begin/show sequence in the host.':'Host reports a running music object while its real media playhead is stationary.';
    result.priorMusic=previous.recovered;result.repairedMusic=current.recovered;
    result.priorSoundAfterNext=previous.afterNextEffects.paths;result.repairedSoundAfterNext=current.afterNextEffects.paths;
    result.priorTool=previous.toolEffect;result.repairedTool=current.toolEffect;
    result.priorNextVictory=previous.nextVictoryStarts;result.repairedNextVictory=current.nextVictoryStarts;
  }else if(name==='cross'){
    assert.equal(current.levels.length,10);
    const early=current.levels.filter(r=>r.clickedWhileWinPlaying).length;
    const later=current.levels.filter(r=>r.late&&!r.clickedWhileWinPlaying).length;
    assert(early&&later);
    result.route=current.levels.map(l=>[l.from,l.to]);result.early=early;result.afterEnded=later;
    result.victoryStarts=current.levels.map(l=>l.winCount);
    assert(result.victoryStarts.every(v=>v===1));
    result.musicInstanceIds=[...new Set(current.levels.map(l=>l.bgm.id))];
    assert.equal(result.musicInstanceIds.length,1);
    result.musicPlayheads=current.levels.map(l=>[l.bgm.from,l.bgm.to]);
    result.maxLive=current.finalAudio.peak;assert(result.maxLive<=7);
    result.soundAfterNext=current.afterNextEffects.paths;result.tool=current.toolEffect;
    result.switches=current.settings;result.foreground=current.afterShow;result.exitReturn=current.exitAndReturn;
  }else if(['menus','settings-cross','failed-final'].includes(name))result.cases=current.cases;
  else {result.normalBaseline=previous.levels;result.normalCandidate=current.levels;}
  rows.push(result);
}
const summary={sha256:hash,runs:rows,scope:'Production WeChat game.js executed via touch in Windows Chrome using an isolated wx SDK host. Shipped MP3 decoding and HTML media playing/ended/playhead changes measured. First challenge for the ten-switch run was seeded from the signed solution one move before victory. Levels 2–10 played via their full proof paths with real canvas selection handlers in the same foreground page. The host jumps the presentation/wall clock between middle turns; win/next boundaries, audible media clock, and settings / interruption checks use real elapsed time. Sound-pressure, physical devices, and the causal sequence on the reporting handset remain unobserved.'};
summary.eventFiles='Each event file contains the last opened browser page. Multi-profile menus/settings additionally record positive and negative observations per fixture in the cases array. The ten-switch run uses one page throughout.';
summary.scenarios=[
  ['正常通关后下一关','rc2-r2-pilot.json','第1关真实最后一手、下一关、12次选球及加槽'],
  ['连续切换至少十关','rc2-r2-cross.json','同一页面中连续由第1关进入第11关'],
  ['胜利音效未结束时立即下一关','rc2-r2-cross.json','记录每次触控前 win.mp3 播放器的实际 paused 与 ended'],
  ['胜利音效结束后下一关','rc2-r2-cross.json','等待播放器实际 ended 后触控'],
  ['通关后返回首页再进入游戏','rc2-r2-menus.json','win-home-reenter'],
  ['最终失败后重挑战','rc2-r2-failed-final.json','第1关已救援的合法近失败局面，经真实末次选球进入最终失败弹窗。重试后核对新挑战、背景与音效。'],
  ['主动退出再进入','rc2-r2-cross.json','设置、退出确认、首页、重新进入'],
  ['救援广告后继续游戏','../ad-lifecycle.json','revive，原有官方接口适配层配合离线SDK回调'],
  ['道具广告后继续游戏','../ad-lifecycle.json','undo、extra、grab、net'],
  ['进入后台再回前台','rc2-r2-cross.json','hide后activeMusic为0，show后检查播放头'],
  ['音乐开、音效关','rc2-r2-settings-cross.json','在实际设置中操作，再第1→2关并选球'],
  ['音乐关、音效开','rc2-r2-settings-cross.json','核对玩家存储偏好、播放头和有效音效事件'],
  ['音乐与音效均关闭','rc2-r2-settings-cross.json','胜利、切关和选球期间核实静音'],
  ['音乐与音效重新开启','rc2-r2-settings-cross.json','两项均先关闭再开启，核实下一关设置与播放'],
  ['第125关完成后返回首页','rc2-r2-menus.json','level125-home']
].map(([item,evidence,method],i)=>({id:i+1,item,evidence,method}));
await writeFile(join(folder,'flows-summary.json'),JSON.stringify(summary,null,2));
console.log(hash,rows.map(r=>r.case));
