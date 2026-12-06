import type {Level} from '../../packages/level-format/index.js';
export type ImageApplication={animalId?:string;cells:number[];palette:string[];count:number;size:number;height?:number;name:string;sourceName:string;targetPixels:{min:number;max:number}};
export function imageLevel(previous:Level,result:ImageApplication):Level{
 const {size,height=size,cells,palette,count,targetPixels}=result;
 if(!Number.isInteger(size)||size<1||size>64||!Number.isInteger(height)||height<1||height>64||cells.length!==size*height||cells.some(c=>!Number.isInteger(c)||c< -1||c>5))throw Error('图片转换的画布或像素矩阵无效');
 if(palette.length!==6||palette.some(c=>!/^#[0-9a-f]{6}$/i.test(c)))throw Error('图片转换必须保留六色');
 if(count!==cells.filter(c=>c>=0).length)throw Error('像素统计与转换矩阵不一致');
 if(!Number.isInteger(targetPixels.min)||!Number.isInteger(targetPixels.max)||targetPixels.min<0||targetPixels.max<targetPixels.min||targetPixels.max>size*height)throw Error('目标数量不能超过画布容量');
 const level:Level={...JSON.parse(JSON.stringify(previous)),board:{width:size,height,cells:cells.slice()},palette:palette.slice(),queue:[[],[],[],[]]};
 delete level.referenceSolution;return level;
}
