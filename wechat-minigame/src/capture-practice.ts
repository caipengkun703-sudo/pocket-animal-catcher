import source from '../content/Tutorial-00.json';
import type {Level} from '../../packages/level-format/index.js';
import {GameSession,type SaveStorage} from './session';
import type {AnimalCard} from './view-model';

const level=source as Level;
const entry={levelId:level.id,animalId:'practice-chick',version:1,level};
export const practiceCard:AnimalCard={...entry,name:'小鸡',category:'',description:'',displayNumber:0,
  portrait:'',silhouette:'',unlocked:true,completed:false,collected:false};
export const practiceFlag='animal-catcher.wechat.capture-practice.v1';
export const guide=['点一下黄球，捕捉同色像素。','看每一列的底部，同色像素会先飞走。',
  '试着连点两颗球，它们可以同时捕捉。','一共有五个槽位，球装满就会腾出位置。','轮到你了，把小鸡的颜色全部收集起来！'];
type Origin='first'|'book';
type RecordEvent=(type:string,params:Record<string,unknown>,session:{id:string;levelId:string;version:number})=>unknown;

export class CapturePractice {
  game:GameSession|null=null;
  step=0;
  origin:Origin='first';
  private attempt='';
  private started=0;
  private completed=false;
  constructor(private storage:SaveStorage,private event:RecordEvent,private id:()=>string,private now:()=>number){}
  shouldOffer(hasFormalProgress:boolean){
    if(hasFormalProgress)return false;
    try{return !this.storage.get(practiceFlag);}catch{return false;}
  }
  private record(type:string,extra:Record<string,unknown>={}){
    this.event(type,{origin:this.origin,...extra},{id:this.attempt,levelId:level.id,version:1});
  }
  start(origin:Origin){
    this.origin=origin;this.step=0;this.completed=false;this.attempt=this.id();this.started=this.now();
    // A practice attempt has its own disposable board, inventory and collection.
    this.game=new GameSession([entry],new Map<string,string>());
    this.game.start(level.id);this.record('practice_enter');
  }
  retry(){this.record('practice_retry');this.start(this.origin);}
  get recommended(){
    const state=this.game?.runtime;
    if(!state)return null;
    const colors=new Set<number>(),n=level.board.width;
    for(let x=0;x<n;x++)for(let i=n*(n-1)+x;i>=0;i-=n){if(state.grid[i]>=0){colors.add(state.grid[i]);break;}}
    const col=state.queue.findIndex((q,c)=>q[0]&&colors.has(q[0].c)&&this.game!.canSelect(c,0));
    return col<0?null:col;
  }
  private remember(value:'completed'|'skipped'){
    try{
      const previous=this.storage.get(practiceFlag);
      if(previous==='completed'||previous===value)return true;
      this.storage.set(practiceFlag,value);
      return this.storage.get(practiceFlag)===value;
    }catch{return false;}
  }
  skip(){if(!this.remember('skipped'))return false;this.record('practice_skip');return true;}
  confirmCompletion(){return this.completed&&this.remember('completed');}
  pick(col:number,row:number){
    const game=this.game!,result=game.pick(col,row);
    if(!result.ok)return result;
    if(this.step>0||result.events.length)this.step=Math.min(4,this.step+1);
    if(game.outcome==='win'){
      this.completed=true;this.remember('completed');
      this.record('practice_complete',{elapsedMs:Math.max(0,Math.round(this.now()-this.started))});
    }else if(game.outcome==='lose')this.record('practice_fail');
    return result;
  }
  formalEntered(){this.record('practice_first_level');}
  close(){this.game=null;}
}
