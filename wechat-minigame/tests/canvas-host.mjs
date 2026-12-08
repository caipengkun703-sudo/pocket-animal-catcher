// All instrumentation is on the host side of the native platform boundary.
export function installCanvasHost({prefix,packages=[],seed,display,practiceStatus}) {
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  const probe=window.testProbe={labels:[],art:[],localReads:[],loaded:[],imageErrors:[],modals:[],show:[],hide:[],writes:0};
  if(!sessionStorage.fixture){
    if(practiceStatus)localStorage.setItem(prefix.replace(/animal-catcher\.wechat\.player\.v1$/,'animal-catcher.wechat.capture-practice.v1'),practiceStatus);
    if(seed)localStorage.setItem(prefix,JSON.stringify(seed));
    sessionStorage.fixture='installed';
  }
  const bg=c.fillRect.bind(c),draw=c.drawImage.bind(c),text=c.fillText.bind(c);
  c.fillRect=(x,y,w,h)=>{if(x===0&&y===0&&w>=innerWidth-1&&h>=innerHeight-1){probe.labels=[];probe.art=[];}return bg(x,y,w,h);};
  c.fillText=(t,x,y,...rest)=>{
    const m=c.getTransform(),r=canvas.getBoundingClientRect();
    probe.labels.push({t:String(t),x:r.left+(m.a*x+m.c*y+m.e)*r.width/canvas.width,
      y:r.top+(m.b*x+m.d*y+m.f)*r.height/canvas.height,align:c.textAlign});
    return text(t,x,y,...rest);
  };
  c.drawImage=(img,...rest)=>{if(img.dataset?.asset)probe.art.push(img.dataset.asset);return draw(img,...rest);};
  const info=()=>({windowWidth:innerWidth,windowHeight:innerHeight,pixelRatio:devicePixelRatio,safeArea:{top:display?.top??28,left:0,right:innerWidth,bottom:innerHeight-(display?.bottom??18)}});
  window.GameGlobal=window;window.wx={
    getWindowInfo:info,getSystemInfoSync:info,getMenuButtonBoundingClientRect:()=>({left:innerWidth-94,top:(display?.capsuleBottom??65)-31,right:innerWidth-10,bottom:display?.capsuleBottom??65}),
    createCanvas(){document.body.appendChild(canvas);return canvas;},
    getFileSystemManager(){return {readFile({filePath,success,fail}){
      probe.localReads.push(filePath);const xhr=new XMLHttpRequest();xhr.open('GET',new URL(filePath,document.baseURI));xhr.responseType='blob';
      xhr.onload=()=>{if(!xhr.response||xhr.response.size===0||xhr.status>=400){fail();return;}
        const reader=new FileReader();reader.onload=()=>success({data:String(reader.result).split(',')[1]});reader.onerror=fail;reader.readAsDataURL(xhr.response);};
      xhr.onerror=fail;xhr.send();
    }};},
    createImage(){
      const img=new Image(),setter=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src').set;
      Object.defineProperty(img,'src',{set(path){img.dataset.asset=path.startsWith('data:')?'decoded-webp':path;setter.call(img,new URL(path,document.baseURI).href);}});
      img.addEventListener('error',()=>probe.imageErrors.push(img.dataset.asset));return img;
    },
    loadSubpackage({name,success,fail}) {
      // Local installed-file fixture. The test does not emulate a first network download.
      if(!packages.includes(name)){queueMicrotask(()=>fail?.({errMsg:'unlisted package '+name}));return {};}
      probe.loaded.push(name);queueMicrotask(()=>success?.({errMsg:'loadSubpackage:ok'}));return {onProgressUpdate(){}};
    },
    createWebAudioContext:()=>new AudioContext(),
    createInnerAudioContext(){
      const e=new Audio();return {set src(v){e.src=new URL(v,document.baseURI).href;},set loop(v){e.loop=v;},set volume(v){e.volume=v;},
        play:()=>e.play().catch(()=>{}),pause:()=>e.pause(),stop(){e.pause();e.currentTime=0;},destroy:()=>e.pause(),
        onError(f){e.addEventListener('error',f);},onEnded(f){e.addEventListener('ended',f);}};
    },
    getStorageSync:k=>localStorage.getItem(k)??'',
    removeStorageSync:k=>localStorage.removeItem(k),
    setStorageSync(k,v){localStorage.setItem(k,String(v));probe.writes++;},
    onHide:f=>probe.hide.push(f),onShow:f=>probe.show.push(f),
    showModal:o=>probe.modals.push(o.content),
    onWindowResize:f=>addEventListener('resize',f),
  };
  for(const event of ['Start','Move','End','Cancel'])wx['onTouch'+event]=fn=>canvas.addEventListener('touch'+event.toLowerCase(),e=>{
    e.preventDefault();
    const pt=t=>({clientX:t.clientX,clientY:t.clientY,pageX:t.pageX,pageY:t.pageY,identifier:t.identifier});
    fn({touches:Array.from(e.touches,pt),changedTouches:Array.from(e.changedTouches,pt)});
  },{passive:false});
}
