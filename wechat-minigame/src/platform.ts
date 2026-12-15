import type {Viewport} from './view-model';
import type {LocalMusicPlayer} from './audio';

interface Area { left:number; top:number; right:number; bottom:number }
interface WindowInfo { platform?:string; SDKVersion?:string; windowWidth:number; windowHeight:number; pixelRatio:number; safeArea?: Area }
export interface TouchPoint {identifier:number;clientX:number;clientY:number}
export interface Touches {touches:TouchPoint[];changedTouches:TouchPoint[]}
import type {VideoHost} from './wechat-video';
import type {GameClubHost} from './game-club';
export interface WxPlatform extends VideoHost, GameClubHost {
  getAccountInfoSync?():{miniProgram?:{envVersion?:string}};
  setClipboardData?(options:{data:string;success?:()=>void;fail?:()=>void}):void;
  vibrateShort?(options:{type:'light'|'medium';fail:()=>void}):void;
  createCanvas(): HTMLCanvasElement;
  createOffscreenCanvas?(options:{type:'2d';width:number;height:number}):HTMLCanvasElement;
  createImage(): HTMLImageElement;
  getFileSystemManager?():{readFile(options:{filePath:string;encoding:'base64';success:(res:{data:string})=>void;fail:()=>void}):void};
  getWindowInfo?(): WindowInfo;
  getDeviceInfo?():{platform?:string};
  getSystemInfoSync?(): WindowInfo;
  getMenuButtonBoundingClientRect?(): Area;
  getStorageSync(key:string): unknown;
  setStorageSync(key:string,value:string):void;
  removeStorageSync?(key:string):void;
  createWebAudioContext?(): AudioContext;
  createInnerAudioContext?(): LocalMusicPlayer;
  loadSubpackage?(options:{name:string;success:()=>void;fail:(reason:unknown)=>void}):unknown;
  onError?(callback:(message:string)=>void):void;
  onUnhandledRejection?(callback:(event:unknown)=>void):void;
  onMemoryWarning?(callback:()=>void):void;
  onShareAppMessage?(callback:()=>{title:string}):void;
  showModal?(options:{title:string;content:string;showCancel:boolean}):void;
  onTouchStart(callback:(event:Touches)=>void):void;
  onTouchMove?(callback:(event:Touches)=>void):void;
  onTouchEnd(callback:(event:Touches)=>void):void;
  onTouchCancel(callback:(event:Touches)=>void):void;
  onHide(callback:()=>void):void;
  onShow(callback:()=>void):void;
  onWindowResize?(callback:()=>void):void;
}

/** GameGlobal is supplied by WeChat on older JS engines. Shared rules clone plain game data. */
declare const GameGlobal: Record<string, unknown>;
export function ensureRuntimeCompatibility() {
  const scope = typeof globalThis !== 'undefined' ? globalThis as unknown as Record<string,unknown> : GameGlobal;
  if (typeof scope.structuredClone !== 'function') {
    const copy = (value:unknown):unknown => {
      if (Array.isArray(value)) return value.map(copy);
      if (value !== null && typeof value === 'object') {
        const result:Record<string,unknown>={};
        for(const [key,child] of Object.entries(value)) result[key]=copy(child);
        return result;
      }
      return value;
    };
    scope.structuredClone=copy;
    if(typeof GameGlobal!=='undefined' && GameGlobal!==scope) GameGlobal.structuredClone=copy;
  }
  if (!('hasOwn' in Object)) Object.defineProperty(Object,'hasOwn',{
    value:(obj:object,key:PropertyKey)=>Object.prototype.hasOwnProperty.call(obj,key), configurable:true,writable:true
  });
}

export function readDisplay(host:WxPlatform) {
  const info=host.getWindowInfo?.()??host.getSystemInfoSync?.();
  if(!info||!(info.windowWidth>0)||!(info.windowHeight>0)) throw Error('微信未返回可用的窗口尺寸。');
  const width=info.windowWidth,height=info.windowHeight;
  const safe=info.safeArea;
  let capsuleBottom=0;
  try {capsuleBottom=host.getMenuButtonBoundingClientRect?.().bottom??0;}catch {/* Legacy host. */}
  const insets:Viewport={width,height,left:Math.max(0,safe?.left??0),right:Math.max(0,width-(safe?.right??width)),bottom:Math.max(0,height-(safe?.bottom??height)),top:Math.max(safe?.top??0,capsuleBottom>0&&capsuleBottom<height/3?capsuleBottom+4:0)};
  return {view:insets,dpr:Math.min(3,Math.max(1,info.pixelRatio||1))};
}

export type LaunchEnvironment='develop'|'trial'|'release'|'unverified';

// Choose once at launch. Never switch a live session's journal when WeChat
// enters the foreground or a transient metadata error clears.
export function firstLaunchEnvironment(host:WxPlatform):LaunchEnvironment {
  try {
    const platform=host.getDeviceInfo?.()?.platform??host.getSystemInfoSync?.()?.platform;
    if(platform==='devtools')return 'develop';
    const env=host.getAccountInfoSync?.()?.miniProgram?.envVersion;
    if(env==='develop'||env==='trial')return env;
    if(env==='release' && platform && ['ios','android','ohos','ohos_pc','windows','mac'].includes(platform))return env;
  }catch{/* Unknown metadata must never select a production save. */}
  return 'unverified';
}

// Wrap the whole existing storage adapter, including recovery banks, settings
// and ranking consent. No fallback reads from any unprefixed test database.
export function firstLaunchStorage(host:WxPlatform,env:LaunchEnvironment) {
  return wxStorage(host,'pocket.animals.launch.'+env+':');
}

export function wxStorage(host:WxPlatform,prefix='') {
  return {
    get(key:string):string|undefined {
      const value=host.getStorageSync(prefix+key);
      if (value===''||value==null) return undefined;
      if (typeof value!=='string') throw Error('本地存档类型无效');
      return value;
    },
    set(key:string,value:string){host.setStorageSync(prefix+key,value);},
    remove(key:string){host.removeStorageSync?.(prefix+key);}
  };
}
