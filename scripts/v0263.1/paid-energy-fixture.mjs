// Local QA preview only. The caller supplies the real WeChat API to a scoped player.
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
export const prefix='qa-paid-six-02631:';

export function preparePaidHost(wx,prior){
  const storage={
    getStorageSync:key=>wx.getStorageSync(prefix+key),
    setStorageSync:(key,value)=>wx.setStorageSync(prefix+key,value),
    removeStorageSync:key=>wx.removeStorageSync(prefix+key)
  };
  const host=new Proxy(storage,{
    get(target,key){
      if(Object.prototype.hasOwnProperty.call(target,key))return target[key];
      const value=wx[key];
      return typeof value==='function'?value.bind(wx):value;
    }
  });
  const v1='animal-catcher.wechat.player.v1',v2='animal-catcher.wechat.player.v2';
  if(![v1,v2,v1+'.previous',v2+'.previous'].some(key=>host.getStorageSync(key))){
    host.setStorageSync(v1,JSON.stringify({version:1,active:null,stats:{
      completed:prior.map(e=>e.levelId),collected:prior.map(e=>e.animalId),inventory:DEFAULT_CONFIG.initialTools
    }}));
  }
  return host;
}
