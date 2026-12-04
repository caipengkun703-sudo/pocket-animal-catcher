import {fitPage, PAGE_WIDTH} from './layout';
import type {Rect, Viewport} from './view-model';

interface ButtonStyle {
  left:number; top:number; width:number; height:number; backgroundColor:string; borderRadius:number;
}
interface NativeButton {
  style:ButtonStyle;
  show():void;
  hide():void;
  destroy():void;
  onTap?(callback:()=>void):void;
}
export interface GameClubHost {
  createGameClubButton?(options:{type:'image'; icon:'green'; image:string; style:ButtonStyle}):NativeButton;
}

export function homeHeaderLayout(width:number, includeClub:boolean) {
  const gap=width<250?4:10;
  const side=Math.min(45,Math.max(20,Math.floor((width-20-3*gap-78)/(includeClub?3:2))));
  const right=width-10;
  const tile=(index:number):Rect=>({x:right-side-index*(side+gap),y:10,w:side,h:side});
  const settings=tile(0), book=tile(1), candidate=tile(2);
  const club=includeClub && candidate.x>=76 ? candidate : null;
  const energy:Rect={x:10,y:21,w:Math.min(97,(club??book).x-gap-10),h:49};
  return {club,book,settings,energy};
}

export function gameClubWindowRect(view:Viewport):Rect|null {
  const frame=fitPage(view);
  const tile=homeHeaderLayout(PAGE_WIDTH*frame.scale,true).club;
  return tile && {...tile,x:tile.x+frame.x,y:tile.y+frame.y,h:tile.h*72/45};
}

// WeChat owns navigation and hit testing. Canvas only paints the matching tile.
export class HomeGameClub {
  private button?:NativeButton;
  private disabled=false;
  private shown=false;
  private previous?:Rect;
  constructor(private readonly host:GameClubHost, private readonly onGesture:()=>void) {}

  sync(rect:Rect|null):boolean {
    if(this.disabled || !this.host.createGameClubButton)return false;
    try {
      if(!rect){
        if(this.shown)this.button?.hide();
        this.shown=false;
        return false;
      }
      if(!this.button){
        this.button=this.host.createGameClubButton({type:'image',icon:'green',image:'assets/ui/game-club-home.png',
          style:{left:rect.x,top:rect.y,width:rect.w,height:rect.h,backgroundColor:'rgba(0,0,0,0)',borderRadius:0}});
        this.button.onTap?.(this.onGesture);
      } else if(!this.previous || rect.x!==this.previous.x || rect.y!==this.previous.y ||
                rect.w!==this.previous.w || rect.h!==this.previous.h){
        const style=this.button.style;
        style.left=rect.x;style.top=rect.y;style.width=rect.w;style.height=rect.h;
      }
      if(!this.shown)this.button.show();
      this.previous=rect;this.shown=true;
      return true;
    } catch {
      // A failed native control must not leave a hit target above other screens.
      try{this.button?.destroy();}catch{/* The host may already have removed it. */}
      this.button=undefined;this.shown=false;this.disabled=true;
      return false;
    }
  }
}
