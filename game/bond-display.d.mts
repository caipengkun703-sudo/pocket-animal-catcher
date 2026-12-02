import type {Ball} from '../packages/core/index.js';
interface Place {ball:Ball;column:number;row:number}
interface Link {from:Place;to:Place}
export interface PaintedBall {id:number;x:number;y:number;r:number}
export interface Point {x:number;y:number}
export function queueBondDisplay(queue:Ball[][]):{pairs:Link[];hidden:Link[]};
export function partnerMarker(from:Place,to:Place):string;
export function bondRoute(a:PaintedBall,b:PaintedBall,balls:PaintedBall[],previous?:Point[][],elbowSameRow?:boolean):Point[];
export function roundedBond(points:Point[]):(['M'|'L',number,number]|['Q',number,number,number,number])[];
