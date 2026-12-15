// Local-only capability boundary. Do not assign to the global wx object.
function reviewHost(platform) {
  'use strict';
  const api=Object.create(null);
  const allowed=[
    'createCanvas','createOffscreenCanvas','createImage','getWindowInfo','getSystemInfoSync',
    'getAppBaseInfo','getMenuButtonBoundingClientRect','createInnerAudioContext',
    'setInnerAudioOption','onAudioInterruptionBegin','onAudioInterruptionEnd','vibrateShort',
    'onTouchStart','onTouchMove','onTouchEnd','offTouchEnd','onTouchCancel','onWindowResize',
    'offWindowResize','onHide','onShow','onError','onUnhandledRejection','onMemoryWarning','showModal'
  ];
  for(const k of allowed)if(typeof platform[k]==='function')api[k]=platform[k].bind(platform);
  const from='pocket.animals.51.local:', to='pocket.animals.52.r1:';
  function isolated(key){
    if(typeof key!=='string'||!key.startsWith(from)||key.length===from.length)throw Error('非验收键，禁止访问');
    return to+key.slice(from.length);
  }
  api.getStorageSync=key=>key==='animal-catcher.wechat.diagnostics.audio.v1'?'':platform.getStorageSync(isolated(key));
  api.setStorageSync=(key,value)=>platform.setStorageSync(isolated(key),value);
  api.removeStorageSync=key=>platform.removeStorageSync(isolated(key));
  if(platform.loadSubpackage)api.loadSubpackage=options=>{
    if(!/^gallery0[1-9]$/.test(options.name))throw Error('仅允许本地素材分包');
    return platform.loadSubpackage(options);
  };
  if(platform.getFileSystemManager)api.getFileSystemManager=()=>({
    readFile(options) {
      if(!/^(?:assets|gallery0[1-9])\/(?:[\w-]+\/)*[\w-]+\.webp\.bin$/.test(options.filePath)||options.encoding!=='base64'){
        options.fail({errMsg:'仅允许读取本地贴图'});
        return;
      }
      platform.getFileSystemManager().readFile(options);
    }
  });
  return Object.freeze(api);
}
