import type {WxPlatform} from './platform';

/** Only visible pages request images. Levels and their pixel artwork are always in the main package. */
export class GalleryImages {
  private readonly ready=new Map<string,HTMLImageElement>();
  private readonly packages=new Map<string,Promise<void>>();
  private readonly active=new Set<string>();
  private readonly retryAt=new Map<string,number>();
  private wanted=new Set<string>();

  constructor(private host:WxPlatform,private refresh:()=>void) {}

  beginFrame(){this.wanted=new Set();}
  get(path:string):HTMLImageElement|null {
    const image=this.ready.get(path);
    if(image){this.ready.delete(path);this.ready.set(path,image);return image;}
    this.wanted.add(path);
    return null;
  }
  endFrame(){
    for(const path of this.wanted){
      if(this.active.size>=4)break;
      if(this.active.has(path)||(this.retryAt.get(path)??0)>Date.now())continue;
      this.active.add(path);
      void this.load(path).then(image=>{
        this.ready.set(path,image);
        while(this.ready.size>28)this.ready.delete(this.ready.keys().next().value!);
        this.retryAt.delete(path);
      }).catch(()=>{this.retryAt.set(path,Date.now()+12000);})
        .finally(()=>{this.active.delete(path);this.refresh();});
    }
  }
  resume(){this.retryAt.clear();}
  trim(){this.ready.clear();}
  private async load(path:string){
    const group=path.split('/')[0];
    if(group!=='assets'){
      if(!/^gallery\d{2}$/.test(group)||!this.host.loadSubpackage)throw Error('图鉴分包不可用');
      let pending=this.packages.get(group);
      if(!pending){
        pending=new Promise<void>((resolve,reject)=>this.host.loadSubpackage!({name:group,success:resolve,fail:reject}));
        this.packages.set(group,pending);
        void pending.catch(()=>{this.packages.delete(group);});
      }
      await pending;
    }
    return new Promise<HTMLImageElement>((resolve,reject)=>{
      const image=this.host.createImage();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(Error('未能读取 '+path));
      image.src=path;
    });
  }
}
