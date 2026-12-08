import type {AnimalCard,Rect} from './view-model';
import type {LayerFactory} from './board-texture';
export class NativeActor{
 constructor(factory?:LayerFactory);state:string;release(state?:string):void;action(key:string):void;
 render(c:CanvasRenderingContext2D,a:AnimalCard,box:Rect,now:number,lookup:(s:string)=>CanvasImageSource|null|undefined):void;
}
