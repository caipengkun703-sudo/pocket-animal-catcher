<script setup lang="ts">
import {computed,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import type {Level} from '../../packages/level-format/index.js';
import {createAnalysisSession} from './analysis-session.mjs';
import {workerErrorMessage} from './worker-error.mjs';

interface Trial {strategy:string;runs:number;wins:number;winRate:number}
interface Part {points:number;weight:number;low:number;high:number}
interface Report {
  level:{id:string;order:number;fingerprint:string;revision:string};
  score:{version:string;value:number|null;rating:string|null;coverage:number;confidence:string;range:[number,number];components:Record<string,Part>};
  v1:{value:number|null;rating:string|null};
  evidence:{simulations:Trial[];lookahead:Trial;decisions:{unknown:number;uniqueCorrect:number;choiceNodes:number};diversity:{provedPathLowerBound:number}};
}
interface Progress {phase:string;done?:number;total?:number}
const props=defineProps<{level:Level;revision:string;identity:string;proof:number[]|null;available:boolean}>();
const runs=ref(200),seed=ref(20261130),mode=ref('quick'),running=ref(false),notice=ref(''),error=ref('');
const progress=ref<Progress|null>(null),report=shallowRef<Report|null>(null);
const signature=computed(()=>props.available&&props.proof?.length?JSON.stringify([props.identity,props.proof,seed.value,runs.value,mode.value]):'');
const jobs=createAnalysisSession<Progress,Report>(()=>signature.value);
const labels:Record<string,string>={error:'有效选择错误率',unique:'唯一决策比例',pressure:'持续高槽位压力',random:'随机策略',greedy:'贪心策略',lookahead:'三步前瞻',irreversibility:'错误不可逆性',color:'颜色阻塞深度',queue:'队列依赖',diversity:'有效路径多样性'};
const strategyNames:Record<string,string>={random:'随机合法选择','release-slots':'优先释放槽位','remove-pixels':'优先立即消除',lookahead:'三步前瞻'};
const rates=computed(()=>report.value?[...report.value.evidence.simulations,report.value.evidence.lookahead]:[]);
watch(signature,()=>{
  const previous=running.value||!!report.value;
  jobs.stop();running.value=false;report.value=null;progress.value=null;error.value='';
  notice.value=previous?'数据、证明或配置已改变，请重新评估。':'';
},{flush:'sync'});
onBeforeUnmount(()=>jobs.stop());
function stop(){
  jobs.stop();running.value=false;progress.value=null;notice.value='V2 评估已取消。';
}
function start(){
  if(!signature.value||running.value)return;
  if(!Number.isInteger(seed.value)||seed.value<0||seed.value>0xffffffff){error.value='请填写 0–4294967295 的整数种子。';return;}
  error.value='';notice.value='';report.value=null;progress.value={phase:'准备工作线程'};running.value=true;
  try{
    const worker=new Worker(new URL('./difficulty-v2.worker.mjs',import.meta.url),{type:'module'});
    const token=jobs.start(worker,p=>{progress.value=p;},r=>{report.value=r;running.value=false;progress.value=null;},
      message=>{error.value=message;running.value=false;progress.value=null;});
    worker.postMessage({token,level:JSON.parse(JSON.stringify(props.level)),revision:props.revision,
      path:props.proof!.slice(),mode:mode.value,seed:seed.value,runs:runs.value});
  }catch(e){jobs.stop();running.value=false;progress.value=null;error.value=workerErrorMessage(e);}
}
function download(){
  if(!report.value||!signature.value)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report.value,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='difficulty-v2-'+report.value.level.id+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const pct=(v:number)=>(v*100).toFixed(1)+'%';
</script>
<template>
<section class="v2-panel" aria-label="V2 难度评估">
  <header><div><h2>难度评估 V2</h2><p>用当前通关路径分析十项指标，并比较四种算法策略的通关表现。</p></div>
    <button class="button" :disabled="!report||!signature" @click="download">导出 V2 报告</button></header>
  <p v-if="!signature" class="notice warning">请先应用草稿修改，再到“可视化画布”右侧点击“使用共享规则求解”，取得当前修订的五槽无道具通关证明。</p>
  <div class="controls">
    <label>分支预算<select v-model="mode" :disabled="running"><option value="quick">标准 · 每分支 1,500 节点</option><option value="deep">深度 · 每分支 5,000 节点</option></select></label>
    <label>每种策略局数<select v-model.number="runs" aria-label="V2 每种策略局数" :disabled="running"><option :value="50">50</option><option :value="200">200</option><option :value="1000">1,000</option></select></label>
    <label>随机种子<input v-model.number="seed" type="number" min="0" max="4294967295" aria-label="V2 随机种子" :disabled="running"/></label>
  </div>
  <div class="actions"><button class="button primary" :disabled="!signature||running" @click="start">开始 V2 评估</button><button v-if="running" class="button" @click="stop">取消 V2 评估</button></div>
  <p v-if="progress" role="status">{{progress.phase}} <template v-if="progress.total">{{progress.done}} / {{progress.total}}</template></p>
  <p v-if="error" role="alert" class="notice error">{{error}}</p><p v-if="notice" role="status">{{notice}}</p>
  <div v-if="report" class="results" aria-label="V2 评估结果">
    <h3>综合难度 <strong>{{report.score.value??'—'}}</strong> {{report.score.rating??'暂不评级'}}</h3>
    <p>V1 对照 {{report.v1.value??'—'}} 分 · 分支覆盖 {{pct(report.score.coverage)}} · 评分区间 {{report.score.range[0].toFixed(1)}}–{{report.score.range[1].toFixed(1)}}</p>
    <p>{{report.score.confidence}} · 未知选择 {{report.evidence.decisions.unknown}} · 唯一正确决策 {{report.evidence.decisions.uniqueCorrect}} / {{report.evidence.decisions.choiceNodes}} · 已证明通关路径至少 {{report.evidence.diversity.provedPathLowerBound}} 条</p>
    <div class="tables"><table><caption>算法策略实测</caption><thead><tr><th>策略</th><th>通关 / 有效局数</th><th>胜率</th></tr></thead><tbody>
      <tr v-for="r in rates" :key="r.strategy"><td>{{strategyNames[r.strategy]}}</td><td>{{r.wins}} / {{r.runs}}</td><td>{{pct(r.winRate)}}</td></tr>
    </tbody></table><table><caption>分项评分</caption><thead><tr><th>指标</th><th>分数 / 满分</th></tr></thead><tbody>
      <tr v-for="(part,key) in report.score.components" :key="key"><td>{{labels[key]}}</td><td>{{part.points.toFixed(1)}} / {{part.weight}}</td></tr>
    </tbody></table></div>
  </div>
</section>
</template>
<style scoped>
.v2-panel{display:grid;gap:16px}.v2-panel header,.actions,.controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.v2-panel header{justify-content:space-between}.v2-panel h2,.v2-panel h3,.v2-panel p{margin:0}.v2-panel p{color:#4b6154;line-height:1.6}.controls label{display:grid;gap:5px;font-weight:600}.controls input,.controls select{padding:8px;border:1px solid #c2d2c7;border-radius:7px;background:white}.results{padding:18px;background:#fff;border:1px solid #cfddd2;border-radius:12px;display:grid;gap:8px}.results strong{font-size:1.6em}.tables{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:24px;align-items:start}.tables table{border-collapse:collapse;text-align:left}.tables tr{border-bottom:1px solid #dce5df}.tables th,.tables td{padding:9px 4px}.tables caption{text-align:left;font-weight:bold;margin-top:10px}
</style>
