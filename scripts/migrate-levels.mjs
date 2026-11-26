import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { html, createLegacyContext } from './legacy-source.mjs';
const {run} = createLegacyContext();
const directory = new URL('../levels/', import.meta.url);
mkdirSync(directory, { recursive: true });
const manifest = {schemaVersion: '1.0.0', levels: []};
const report = {sourceSha256: createHash('sha256').update(html).digest('hex'), levels: []};
for (let i=0; i<30; i++) {
  const value = JSON.parse(run(`level=${i}; N=level>=14?28:level>=9?26:22;
    JSON.stringify((()=>{ const cells=art(level), report=generate(cells,20261124+level,2);
    return {name:levels[level],emoji:animalEmoji[level],size:N,palette:palettes[level],cells,report}; })())`));
  const id = `level-${String(i+1).padStart(2,'0')}`;
  const level = {
    schemaVersion:'1.0.0', id, order:i+1, name:value.name, emoji:value.emoji,
    board:{width:value.size,height:value.size,cells:value.cells}, palette:value.palette,
    queue:value.report.q,
    rules:{ruleset:'animal-catcher-v0229',slotCapacity:5,queueColumns:4,visibleRows:3,legacyLevelIndex:i,bondMilestones:i<3?[]:i===3?[0.25,0.5]:[0.25,0.5,0.7]},
    generation:{algorithm:'legacy-v0229',seed:20261124,difficulty:2},
    referenceSolution:{path:value.report.proof.path,scope:'initial-queue-only'}
  };
  writeFileSync(new URL(id+'.json',directory), JSON.stringify(level,null,2)+'\n');
  manifest.levels.push({id,order:i+1,name:value.name,emoji:value.emoji,file:id+'.json'});
  report.levels.push({id,pixels:value.cells.filter(v=>v>=0).length,balls:value.report.ballCount,size:value.size,artSha256:createHash('sha256').update(JSON.stringify(value.cells)).digest('hex'),queueSha256:createHash('sha256').update(JSON.stringify(value.report.q)).digest('hex')});
  console.log(`${id} ${value.name}: ${value.size}×${value.size}, ${report.levels.at(-1).pixels} pixels, ${value.report.ballCount} balls`);
}
writeFileSync(new URL('index.json',directory),JSON.stringify(manifest,null,2)+'\n');
writeFileSync(new URL('../docs/migration-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
