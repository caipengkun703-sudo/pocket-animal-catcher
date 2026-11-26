import fs from 'node:fs';
import vm from 'node:vm';

// Independently read the immutable delivered original. Never use migrated source
// or migration output as the reference implementation for regression tests.
export const originalHtml = fs.readFileSync(new URL('../backup/animal-catcher-v0229-levels-15-30.html', import.meta.url), 'utf8');
export const originalScript = originalHtml.match(/<script>([\s\S]*?)<\/script>/)[1];
const section = (from, to) => originalScript.slice(originalScript.indexOf(from), originalScript.indexOf(to));

export function legacyOracle(levelIndex = 0, seedValue = 20261124, size) {
  const context = vm.createContext({ console });
  const source = [
    section('const levels=', 'function exposed('),
    section('function exposed(', '// New ties activate'),
    section('let bondsActivated=0', 'function rng('),
    section('function rng(', 'let seed=20261124'),
    section('function rebalanceNetColor(', 'async function useNet('),
    section('function pump(){', 'async function capture('),
    'let seed=20261124, active=0, arrivals=0, netBusy=false;',
    // Run the ACTUAL original pump. Only animation/time/DOM are stubbed; the
    // synchronous capture loop uses original column locking and capacity rules.
    `function refresh(){}
     function capture(index,ball){
       ball.running=true;active++;
       let lockedColumn=-1;
       while(ball.n>0){const k=nextColumnCapture(grid,ball.c,lockedColumn);if(k<0)break;lockedColumn=k%N;grid[k]=-1;ball.n--;}
       if(ball.n===0)slots[index]=null;
       ball.running=false;active--;pump();
     }`,
    `level=${levelIndex};N=${size ?? (levelIndex >= 14 ? 28 : levelIndex >= 9 ? 26 : 22)};seed=${seedValue};`,
    `globalThis.api={levels,palettes,art,exposed,exposedColorInColumn,nextColumnCapture,consume,topPairColumns,advance,outcome,solve,rng,generate,bondMilestones,rebalanceNetColor,netTrial,findBalancedNetPlan,
      setState(s, options={}){grid=s.a;queue=s.q;slots=s.ss;total=options.total??s.a.filter(v=>v>=0).length;bondsActivated=options.bondsActivated??0;bondTrySignature=options.bondTrySignature??'';freshBondIds.clear();done=options.done??false;active=options.active??0;arrivals=options.arrivals??0;netBusy=options.netBusy??false;},
      activate(){const activated=activateBondsIfReady();return {activated,a:grid,q:queue,ss:slots,bondsActivated,bondTrySignature,freshBondIds:[...freshBondIds]};},
      state(){return {a:grid,q:queue,ss:slots,total,bondsActivated,bondTrySignature};},
      pickRuntime(column){
        const selected=topPairColumns({q:queue,ss:slots.filter(Boolean).sort((a,b)=>(a.serial??0)-(b.serial??0))},column,slots.length);
        if(!selected)return false;
        const free=slots.map((v,j)=>v?null:j).filter(v=>v!==null);
        for(let i=0;i<selected.length;i++){const ball=queue[selected[i]].shift();slots[free[i]]={...ball,ready:true,running:false,serial:++capturePriorityCounter};}
        pump();return true;
      },
      random(randomSeed){Math.random=rng(randomSeed);}
    };`,
  ].join('\n');
  vm.runInContext(source, context);
  return context.api;
}

// vm arrays have a different prototype, so normalize only at assertion boundaries.
export const plain = value => JSON.parse(JSON.stringify(value));
