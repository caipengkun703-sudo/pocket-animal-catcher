import type {Level} from '../level-format/index.js';
import type {State,Rules,Ball} from '../core/index.js';
export type BranchStatus='solvable'|'unsolvable'|'failure'|'unknown';
export type Weights={pressure:number;risk:number;decisions:number;binding:number;length:number};
export interface Config{mode:'quick'|'deep';branchBudget:number;totalBudget:number;runs:10|50|100;seed:number;weights:Weights}
export interface Operation{key:string;columns:number[];ids:number[];initiators:number[];requiredSlots:number;bound:boolean}
export interface Variant{column:number;status:BranchStatus;reason?:string;visits:number;probeVisits:number;removed?:number;occupiedAfter?:number;path?:number[]|null;cached?:boolean;budget?:number}
export interface Decision{step:number;operations:(Operation&{status:BranchStatus;variants:Variant[]})[];counts:Record<BranchStatus,number>;legalCount:number;uniqueCorrect:boolean;forced:boolean}
export interface Frame{step:number;state:State;remainingPixels:number;visibleQueue:Ball[][];status:'win'|'lose'|'play';column?:number;selected:(Ball&{column:number;color:number;capacity:number})[];removed:number;events:{ids:number[]}[];pressure:{before:number;after:number;required:number;freeBefore:number;freeAfter:number;legalChoices:number;allocationOccupancy:number;instantaneousPeak:null}}
export interface Pressure{steps:number;averageOccupancy:number;peakOccupancy:number;highPressureSteps:number;highPressureRatio:number;longestHighPressureRun:number;highPressureIntervals:{start:number;end:number;length:number}[];doubleSlotChoices:number;doubleSlotLoad:number;allocationPeak:number;instantaneousPeak:null}
export interface BranchMetrics{legalOperations:number;knownOperations:number;solvableOperations:number;wrongOperations:number;unknownOperations:number;coverage:number;provenWrongRatio:number|null;wrongRatioLower:number;wrongRatioUpper:number;uniqueCorrectNodes:number;decisionStates:number;uncertainStates:number}
export interface Score{version:string;value:number|null;rating:string|null;confidence:string;coverage:number;range:number[];components:{key:keyof Weights;weight:number;normalized:number|null;points:number|null;explanation:string}[];weights:Weights}
export interface Trial{status:'win'|'lose'|'unknown';steps:number;progress:number;path:number[];seed?:number;reason?:string;failure?:{remaining:number;occupied:number;top:(Ball|null)[];slots:Ball[]}|null}
export type Strategy='random'|'release-slots'|'remove-pixels';
export interface Simulation{strategy:Strategy;label:string;requested:number;completed:number;unknown:number;winRate:number|null;averageProgress:number|null;averageFailureSteps:number|null;averageOperations:number|null;commonFailures:{count:number;state:Trial['failure']}[];trials:Trial[]}
export interface AnalysisReport{format:'animal-catcher-analysis';analysisVersion:string;scoreVersion:string;level:{id:string;order:number;name:string;emoji:string;dataFingerprint:string;ruleFingerprint:string;size:number;width?:number;height?:number;palette:string[];pixels:number;balls:number};config:Config;proofSource:string;status:'partial'|'complete'|'cancelled';progress:{phase:string;done:number;total:number};replay:{path:number[];frames:Frame[];probeVisits:number};pressure:Pressure;decisions:Decision[];branches:BranchMetrics;simulations:Simulation[];score:Score;budget:{limit:number;used:number;mainVisits:number;probeVisits:number;transitionUnits:number;cacheHits:number;overrun:number;replayProbeVisits:number};limitations:string[]}
export interface Context{rules:Rules;total:number;initial:State}
export interface Budget{limit:number;used:number;mainVisits:number;probeVisits:number;transitionUnits:number;cacheHits:number;readonly remaining:number;charge(value:{visits?:number;probeVisits?:number;transitions?:number}):void}
export const ANALYSIS_VERSION:string, SCORE_VERSION:string;
export const DEFAULT_WEIGHTS:Readonly<Weights>;
export const PRESETS:Record<'quick'|'deep',{branchBudget:number;totalBudget:number;runs:10|50|100;seed:number}>;
export const STATUS_LABELS:Record<BranchStatus,string>;
export const STRATEGIES:Strategy[];
export function canonical(value:unknown):string;
export function levelContent(level:Level):Omit<Level,'referenceSolution'>;
export function analysisIdentity(level:Level,revision:string):string;
export function fingerprint(level:Level):Promise<string>;
export function normalizeConfig(input?:Partial<Config>):Config;
export function context(level:Level):Context;
export function legalOperations(rules:Rules,state:State):Operation[];
export function transition(ctx:Context,state:State,column:number):{state:State;selected:Frame['selected'];events:{ids:number[]}[];probeVisits:number;removed:number;status:'win'|'lose'|'play'};
export function replayPath(level:Level,path:number[]):AnalysisReport['replay'];
export function pressureMetrics(frames:Frame[]):Pressure;
export function branchMetrics(decisions:Decision[]):BranchMetrics;
export function summarizeDecision(decision:Pick<Decision,'step'|'operations'>):Decision;
export function createBudget(limit:number):Budget;
export function analyzeDecision(ctx:Context,state:State,step:number,config:Config,budget:Budget,cache?:Map<string,unknown>):Decision;
export function seededRandom(seed:number):()=>number;
export function simulateTrial(ctx:Context,strategy:Strategy,seed:number,budget?:Budget,traversal?:{initial:State;step:typeof transition}):Trial;
export function simulationSummary(strategy:Strategy,trials:Trial[],requested:number):Simulation;
export function validateWeights(weights:Weights):Weights;
export function scoreDifficulty(pressure:Pressure,branches:BranchMetrics,weights?:Weights):Score;
export function analyzeLevel(level:Level,input?:Partial<Config>,options?:{path?:number[];onProgress?:(report:AnalysisReport)=>void;yieldControl?:()=>Promise<void>;cancelled?:()=>boolean}):Promise<AnalysisReport>;
