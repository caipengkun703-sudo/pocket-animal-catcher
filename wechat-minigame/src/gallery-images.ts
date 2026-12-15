import aliases from '../art/rc2/gallery-paths.json';
import type {WxPlatform} from './platform';

const MAX_IMAGES=18,MAX_DECODE=4,MAX_DOWNLOAD=2;
const retryDelays=[1500,6000];
type Failure={attempts:number;retryAt:number};
type Download={progress?:number;task?:{onProgressUpdate?(callback:(event:{progress:number})=>void):void}};

/** The viewport supplies its current paths. Downloads and decoders have independent
 * limits, so a package in transit never occupies an image decoder. */
export class GalleryImages {
  private readonly ready=new Map<string,HTMLImageElement>();
  private readonly packages=new Set<string>();
  private readonly downloads=new Map<string,Download>();
  private readonly decoding=new Set<string>();
  private readonly failures=new Map<string,Failure>();
  private readonly wanted=new Set<string>();
  private epoch=0;
  private visible=true;
  private timer?:ReturnType<typeof setTimeout>;
  private deadline=Infinity;

  constructor(private host:WxPlatform,private refresh:()=>void) {}

  beginFrame(){this.wanted.clear();}
  get(path:string):HTMLImageElement|null {
    this.wanted.add(path);
    const image=this.ready.get(path);
    if(image){this.ready.delete(path);this.ready.set(path,image);}
    return image??null;
  }
  status(path:string){
    const group=path.split('/')[0],failed=this.failures.get(path)??this.failures.get(group);
    if(failed)return failed.retryAt===Infinity?'轻触重试':'正在重试';
    const percent=this.downloads.get(group)?.progress;
    return percent===undefined?'':percent+'%';
  }

  private fail(key:string){
    const attempts=(this.failures.get(key)?.attempts??0)+1;
    this.failures.set(key,{attempts,retryAt:attempts<=retryDelays.length?Date.now()+retryDelays[attempts-1]:Infinity});
  }

  private schedule(deadline:number){
    if(this.deadline===deadline)return;
    if(this.timer!==undefined)clearTimeout(this.timer);
    this.timer=undefined;this.deadline=deadline;
    if(Number.isFinite(deadline)&&this.visible)this.timer=setTimeout(()=>{
      this.timer=undefined;this.deadline=Infinity;this.refresh();
    },Math.max(0,deadline-Date.now()));
  }

  endFrame(){
    if(!this.visible)return;
    const now=Date.now();
    let next=Infinity;
    for(const path of this.wanted){
      if(this.ready.has(path)||this.decoding.has(path))continue;
      const group=path.split('/')[0];
      const wait=Math.max(this.failures.get(group)?.retryAt??0,this.failures.get(path)?.retryAt??0);
      if(wait>now){next=Math.min(next,wait);continue;}
      if(group!=='assets'&&!this.packages.has(group)){
        if(this.downloads.size<MAX_DOWNLOAD&&!this.downloads.has(group))this.download(group);
      }else if(this.decoding.size<MAX_DECODE)this.decode(path);
    }
    this.schedule(next);
  }

  private download(group:string){
    if(!/^gallery\d{2}$/.test(group)||!this.host.loadSubpackage){this.fail(group);this.refresh();return;}
    const job:Download={};
    this.downloads.set(group,job);
    const finish=(ok:boolean)=>{
      if(this.downloads.get(group)!==job)return;
      this.downloads.delete(group);
      if(ok){this.packages.add(group);this.failures.delete(group);}else this.fail(group);
      if(this.visible)this.refresh();
    };
    try{
      job.task=this.host.loadSubpackage({name:group,success:()=>finish(true),fail:()=>finish(false)}) as Download['task'];
      job.task?.onProgressUpdate?.(({progress})=>{
        if(this.downloads.get(group)!==job||!Number.isFinite(progress))return;
        const percent=Math.min(100,Math.max(0,Math.floor(progress/10)*10));
        if(job.progress!==percent){job.progress=percent;if(this.visible)this.refresh();}
      });
    }catch{finish(false);}
  }

  private decode(path:string){
    const epoch=this.epoch;
    this.decoding.add(path);
    let image:HTMLImageElement|undefined;
    let finished=false;
    const done=(ok:boolean)=>{
      if(finished)return;
      finished=true;
      if(image){image.onload=null;image.onerror=null;}
      this.decoding.delete(path);
      if(this.epoch===epoch&&this.visible&&this.wanted.has(path)){
        if(ok&&image){
          this.failures.delete(path);
          this.ready.set(path,image);
          const limit=Math.max(MAX_IMAGES,Math.min(28,this.wanted.size));
          while(this.ready.size>limit){
            const oldest=this.ready.keys().next().value!;
            this.ready.delete(oldest);
          }
        }else this.fail(path);
      }
      if(this.visible)this.refresh();
    };
    try{
      image=this.host.createImage();image.onload=()=>done(true);image.onerror=()=>done(false);
      const logical=(aliases as Record<string,string>)[path]??path;
      if(!logical.endsWith('.webp')){image.src=logical;return;}
      // DevTools omits raw .webp files from distributed game packages. Ship the
      // same RIFF bytes as a binary texture and supply the decoder its MIME type.
      const filePath=logical+'.bin',fs=this.host.getFileSystemManager?.();
      if(!fs){image.src=filePath;return;}
      fs.readFile({filePath,encoding:'base64',success:({data})=>{
        // A fast swipe can move the card out of view while reading the file.
        // Drop those bytes before allocating a native decoder or a data URL.
        if(finished||!image||this.epoch!==epoch||!this.visible||!this.wanted.has(path)){done(false);return;}
        try{image.src='data:image/webp;base64,'+data;}catch{done(false);}
      },fail:()=>done(false)});
    }catch{done(false);}
  }

  retryVisible(){
    let retry=false;
    for(const path of this.wanted){
      const group=path.split('/')[0];
      if(this.failures.delete(path))retry=true;
      if(this.failures.delete(group))retry=true;
    }
    if(retry)this.refresh();
  }
  hide(){this.visible=false;this.wanted.clear();this.schedule(Infinity);this.epoch++;}
  resume(){this.visible=true;this.failures.clear();}
  trim(){this.epoch++;this.ready.clear();}
}
