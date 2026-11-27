import {readFileSync} from 'node:fs';
import {context,transition} from '../packages/analysis/index.mjs';
export function fixture(){
 const l=JSON.parse(readFileSync(new URL('../levels/level-01.json',import.meta.url)));
 l.id='analysis-fixture';l.name='分支分析小型夹具';l.order=10001;l.board={width:3,height:3,cells:[0,0,0,1,1,1,2,2,2]};
 l.rules.legacyLevelIndex=3;l.rules.bondMilestones=[];
 l.queue=[[{id:1,c:0,n:1},{id:2,c:0,n:1},{id:3,c:0,n:1},{id:4,c:1,n:1},{id:5,c:1,n:1},{id:6,c:2,n:1}],[{id:7,c:1,n:1},{id:8,c:2,n:1},{id:9,c:2,n:1}],[],[]];delete l.referenceSolution;
 // Keep within the unchanged protocol's order range.
 l.order=9998;return l;
}
export function fixtureState(){const level=fixture(),ctx=context(level);let state=ctx.initial;for(let i=0;i<3;i++)state=transition(ctx,state,0).state;return {level,ctx,state};}
