import type {Rect} from './view-model';
export const theme={green:'#62c846',deepGreen:'#286e2d',sky:'#91d7fa',paleSky:'#d9f2ff',gold:'#ffd34d',orange:'#ff9238',violet:'#b99af0',cream:'#fff5d9',board:'#fff5e1',blue:'#347ea2',red:'#f56b7c',ink:'#34465c',disabled:'#e1eaf0'} as const;
export const timing={enter:120,open:70,pixel:180,advance:100,complete:100,exit:120,transition:500,steal:3000} as const;
const newScenes:Record<string,string>={
  'scenes/prehistoric':'gallery06/prehistoric-island.webp',
  'scenes/insect':'gallery07/insect-island.webp',
};
export const art=(name:string)=>newScenes[name]??'assets/rc2/'+name+'.webp';
export function contrastInk(hex:string){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b>.179?'#000000':'#ffffff';
}
export function contain(image:CanvasImageSource,box:Rect):Rect{
  const bitmap=image as HTMLImageElement,iw=bitmap.naturalWidth||bitmap.width||1,ih=bitmap.naturalHeight||bitmap.height||1;
  const scale=Math.min(box.w/iw,box.h/ih),w=iw*scale,h=ih*scale;
  return {x:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2,w,h};
}

// Home distances are logical screen pixels measured from the actual native header.
export const homeSpacing = {
  textGap: 12, logoScale: .94, logoSceneGap: 6, nameOffset: 44, countOffset: 20,
  islandWidth: .98, islandHeight: .65, islandContact: .45,
  portraitMaxWidth: .56, float: 1.5, tapLift: 5, motionHeadroom: .21, captionFontMax: 19,
} as const;
export const panelAction = {widthRatio: .75, gap: 6, depth: 3} as const;
export const irisLimits = {edge: 2, prepareMs: 1200} as const;
