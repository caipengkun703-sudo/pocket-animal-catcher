export function releaseControls(settings, registrationPromise) {
  const message=document.createElement('p'),button=document.createElement('button');
  button.type='button';button.className='front-button';button.textContent='检查网页版本';
  message.setAttribute('role','status');settings.append(button,message);
  let registration;
  const pending=()=>{message.textContent='新版已准备好。结束挑战并关闭所有游戏标签后，重新打开即可更新。';};
  function observe(){
    if(registration.waiting)pending();
    const worker=registration.installing;
    worker?.addEventListener('statechange',()=>{
      if(worker.state==='installed' && navigator.serviceWorker.controller)pending();
      else if(worker.state==='redundant')message.textContent='更新未完成，可继续当前版本。';
    });
  }
  async function check(){
    if(!registration)return;
    try{await registration.update();if(registration.waiting)pending();else if(!registration.installing)message.textContent='已完成版本检查。';}
    catch{message.textContent='暂时无法检查更新，已安装的版本仍可使用。';}
  }
  Promise.resolve(registrationPromise).then(r=>{
    if(!r){button.disabled=true;message.textContent='此环境无法安装离线启动页。';return;}
    registration=r;observe();registration.addEventListener('updatefound',observe);
    window.addEventListener('online',check);
  });
  button.onclick=check;
  window.addEventListener('pagehide',event=>{if(!event.persisted){registration?.removeEventListener('updatefound',observe);window.removeEventListener('online',check);}});
}
