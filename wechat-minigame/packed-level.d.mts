import type {Stage} from './src/content';
export type PackedStage=Omit<Stage,'level'>&{level:Omit<Stage['level'],'board'|'queue'>&{
  board:Omit<Stage['level']['board'],'cells'>&{cells:string};queue:string[];
}};
export function packStage(stage:Stage):PackedStage;
export function openStage(stage:PackedStage):Stage;
