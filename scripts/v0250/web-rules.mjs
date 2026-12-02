// Build-time projection of the pinned shared kernel. Fail closed when that source changes.
export function playerRulesPlugin() {
  return {name:'public-runtime-rules',enforce:'pre',transform(source,id){
    const isVisible=id.replaceAll('\\','/').includes('/packages/visible-bonds/core/');
    const name=id.replaceAll('\\','/').split(/\/packages\/(?:visible-bonds\/)?core\//)[1];
    if(!['legacy-kernel.js','index.js'].includes(name))return;
    let code=source.replaceAll('\r\n','\n');
    const replace=(before,after)=>{if(!code.includes(before))throw Error('Unexpected rule source: '+name);code=code.replace(before,after);};
    if(name==='legacy-kernel.js'){
      replace('function solve(initial,','function feasible(initial,');
      replace("if(o==='win')return [];","if(o==='win')return true;");
      replace('if(path)return [t.i,...path];','if(path)return true;');
      replace("let path=dfs(initial);return {path,visits,status:path?'solved':cut?'unknown':'unsolvable'};","return {possible:!!dfs(initial),visits};");
      replace('const proof=solve({a:trial.a','const proof=feasible({a:trial.a');
      replace('if(proof.path)return attempt;','if(proof.possible)return attempt;');
      if (isVisible) {
        replace('...base,advance,solve,rebalanceNetColor','...base,advance,feasible,rebalanceNetColor');
      } else {
        replace(',outcome,solve,rng,generate,',',outcome,feasible,rng,');
        const start=code.indexOf('function generate('),end=code.indexOf('function rebalanceNetColor(');
        if(start<0||end<=start)throw Error('Generator boundaries changed');
        code=code.slice(0,start)+code.slice(end);
      }
    }else{
      replace('legacy.solve({ a: grid.slice()','legacy.feasible({ a: grid.slice()');
      replace('if (proof.path)', 'if (proof.possible)');
      replace('return result(true, [a.id, b.id], proof);','return result(true, [a.id, b.id]);');
      const start=code.indexOf('  function activateState('),end=code.indexOf('  return Object.freeze({ ...legacy');
      if(start<0||end<=start)throw Error('Editor solver boundaries changed');
      code=code.slice(0,start)+code.slice(end);
      replace('advanceRuntime, validateSolution, solveLevel','advanceRuntime');
      replace('return Object.freeze({ ...legacy,','const {feasible: internalProbe,...runtime}=legacy;\n  return Object.freeze({ ...runtime,');
    }
    return {code,map:null};
  }};
}
