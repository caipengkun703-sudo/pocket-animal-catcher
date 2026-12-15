import {openEconomy} from '../packages/economy/store.mjs';
import {badgeForEntry} from './level-badges.mjs';

import {bundledPlayer,publicPlayer,usesOnlineContent} from './content-mode.mjs';
import {activeEntries,levelAccess,collection,emptyPlayer} from '../packages/operations/model.mjs';

const $=id=>document.getElementById(id);
function element(tag,text='',className=''){const n=document.createElement(tag);n.textContent=text;n.className=className;return n;}
function download(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function picture(library,animal,locked=false){
  const asset=locked&&animal.silhouette.mode==='asset'?animal.silhouette.assetId:animal.image;
  if(!asset||!library.assets[asset])return element('span','素材待开放','album-placeholder');
  const image=element('img','','album-art'+(locked&&animal.silhouette.mode==='alpha'?' album-silhouette':''));
  if(animal.galleryArt)image.classList.add('cartoon-art');
  image.decoding='async';image.loading='lazy';
  const art=library.assets[asset];
  if(art.dataUrl)image.src=art.dataUrl;
  else art.ready?.then(url=>{if(url)image.src=url;});
  image.alt=locked?'动物剪影':animal.name;return image;
}
export async function loadCampaign(){
  const edition=new URLSearchParams(location.search).get('campaign');
  const bundledDevelopment=!publicPlayer&&(edition==='zoo-release'||edition==='internal');
  const content=bundledPlayer||bundledDevelopment
    ? await (await import('./bundled-campaign.mjs')).openBundledCampaign()
    : usesOnlineContent(location.search)
    ? await (await import('./remote-campaign.mjs')).openOnlineCampaign()
    : await (await import('./expert-content.mjs')).openCampaignContent(edition);
  const {store,databaseName,catalogKey,otherCatalogKey,expert,internalTest,remote,bundled}=content;
  const library=!publicPlayer && expert && !remote && !bundledDevelopment
    ? await (await import('./local-cartoon-gallery.mjs')).withBuiltInGallery(content.library)
    : content.library;
  const testStore=internalTest?await openEconomy({name:databaseName,catalogKey}):null;
  const testProfile=await testStore?.playtest.readProfile();
  let player=await store.readPlayer(),category='';
  const entries=activeEntries(library);
  const dialog=element('dialog','','album-dialog');dialog.setAttribute('aria-label','动物详情');document.body.append(dialog);
  const filters=element('div','','album-filters'),opened=element('p','','front-sub');
  $('animalCards').before(filters,opened);
  const firstPanel=element('section','','first-capture');firstPanel.hidden=true;$('endMessage').after(firstPanel);
  function detail(animal){
    const content=element('div','','album-detail'),close=element('button','关闭','front-button');close.onclick=()=>dialog.close();
    content.append(picture(library,animal,animal.status!=='unlocked'),element('h2',`${String(animal.displayNumber).padStart(3,'0')} · ${animal.name}`),element('p',animal.galleryCaption || animal.description));
    if(animal.galleryArt)content.prepend(element('small',library.categories.find(c=>c.categoryId===animal.categoryId)?.name,'gallery-category'));
    content.append(element('p',animal.status==='unlocked'?'已收集':animal.status==='planned'?'待开放 · 策划尚未发布关联关卡':'通关任一关联关卡即可首次解锁；使用道具同样有效。'));
    for(const entry of animal.levels)content.append(element('p','对应关卡：'+entry.name));
    content.append(close);dialog.replaceChildren(content);dialog.showModal();
  }
  function renderAlbum(){
    const view=collection(library,player,category||null),t=view.total;
    $('collectedText').textContent=`已收集 ${t.collected} / ${t.planned} 种规划动物`;
    $('collectBar').style.width=(t.planned?100*t.collected/t.planned:0)+'%';
    const c=view.categories.find(c=>c.categoryId===category);
    opened.textContent=`当前开放 ${t.opened} 种 · 开放收集 ${t.openedCollected} / ${t.opened}`+(c?` · ${c.name} ${c.collected} / ${c.planned}`:'');
    filters.replaceChildren(...[{categoryId:'',name:'全部',collected:t.collected,planned:t.planned},...view.categories].map(c=>{
      const b=element('button',`${c.name} ${c.collected}/${c.planned}`);b.setAttribute('aria-pressed',String(category===c.categoryId));b.onclick=()=>{category=c.categoryId;renderAlbum();};return b;
    }));
    $('animalCards').replaceChildren(...view.animals.map(a=>{
      const b=element('button','','animal-card album-card '+a.status);b.dataset.animalId=a.animalId;b.dataset.state=a.status;
      b.append(picture(library,a,a.status!=='unlocked'),element('b',`${String(a.displayNumber).padStart(3,'0')} · ${a.name}`),element('small',a.status==='unlocked'?'已解锁':a.status==='locked'?'未解锁':'待开放'));
      if(a.galleryArt){
        b.classList.add('cartoon-card');
        const stateLabel=b.lastElementChild;
        if(a.status==='locked'){stateLabel.textContent='?';stateLabel.setAttribute('aria-label','未解锁');}
        if(a.status==='unlocked')stateLabel.hidden=true;
      }
      b.onclick=()=>detail(a);return b;
    }));
  }
  let lastProgress;
  function front(enter,homeVisit=false){
    // Re-entering home changes only the featured animal; the full catalog rerenders on progress changes.
    const progressKey=JSON.stringify([player.completed,player.unlocked]);
    if(homeVisit||lastProgress!==progressKey){
      const owned=library.animals.filter(a=>a.enabled&&player.unlocked[a.animalId]);
      const featured=owned.length?owned[Math.floor(Math.random()*owned.length)]:library.animals.find(a=>a.animalId==='animal-domestic-001'&&a.enabled);
      $('homeAnimal').replaceChildren(featured?picture(library,featured):element('span','动物图鉴','album-placeholder'));
      $('homeAnimalName').textContent=entries.length?'已捕捉 '+owned.length+'/'+library.animals.filter(a=>a.enabled).length:'新关卡准备中';
    }
    if(lastProgress===progressKey)return;
    lastProgress=progressKey;
    const access=levelAccess(library,player);
    $('frontStart').disabled=!entries.length;$('frontStart').textContent=entries.length?'开始捕捉':'新关卡准备中';
    $('levelCards').replaceChildren(...access.map((entry,i)=>{
      const e=testProfile?.anyLevel?{...entry,accessible:true}:entry;
      const b=element('button','','level-card'+(e.accessible?'':' locked')),a=library.animals.find(a=>a.animalId===e.animalId);
      b.dataset.levelId=e.levelId;b.append(picture(library,a,!e.completed),element('b',e.name));
      const badge=badgeForEntry(e);
      if(badge){
        const chip=element('span',badge.label,'level-difficulty');
        Object.assign(chip.style,{color:badge.ink,backgroundColor:badge.fill,borderColor:badge.edge});
        b.append(chip);
      }
      b.append(element('small',e.completed?'已通关 · 可重复挑战':e.accessible?'可以挑战':'完成前面的已启用关卡后开放'));
      b.disabled=!e.accessible;b.onclick=()=>enter(i);return b;
    }));
    if(!entries.length)$('levelCards').append(element('p','新关卡准备中','empty-catalog'));
    renderAlbum();
  }
  async function win(index,usedTools){
    const e=entries[index],result=await store.recordResult({levelId:e.levelId,version:e.version,animalId:e.animalId},{result:'win',scope:'official',usedTools});
    player=result.player;return result;
  }
  function firstCapture(index){
    const entry=entries[index],animal=library.animals.find(a=>a.animalId===entry.animalId),c=collection(library,player).categories.find(c=>c.categoryId===animal.categoryId);
    firstPanel.classList.toggle('cartoon-capture',Boolean(animal.galleryArt));
    if(animal.galleryArt){
      const stage=element('div','','reveal-stage'),art=picture(library,animal);
      art.loading='eager';art.fetchPriority='high';
      const reveal=()=>stage.classList.add('art-ready');
      art.addEventListener('load',reveal,{once:true});
      if(art.complete&&art.naturalWidth)reveal();
      stage.append(art);
      for(let i=0;i<3;i++){const spark=element('i','','reveal-spark');spark.setAttribute('aria-hidden','true');stage.append(spark);}
      firstPanel.replaceChildren(stage,element('h3',animal.name),element('p',`图鉴 ${String(animal.displayNumber).padStart(3,'0')} · ${c.name} ${c.collected} / ${c.planned}`));
      firstPanel.hidden=false;
      return true;
    }
    const canvas=element('canvas'),board=entry.level.board,ctx=canvas.getContext('2d');canvas.width=280;canvas.height=Math.round(280*board.height/board.width);canvas.setAttribute('aria-label','首次捕捉完整动物像素图');
    board.cells.forEach((color,i)=>{if(color<0)return;ctx.fillStyle=entry.level.palette[color];const unit=280/board.width;ctx.fillRect(i%board.width*unit,Math.floor(i/board.width)*unit,unit+.1,unit+.1);});
    firstPanel.replaceChildren(canvas,element('h3',`${String(animal.displayNumber).padStart(3,'0')} · ${animal.name}`),element('p',`${c.name} · 收集 ${c.collected} / ${c.planned}`),element('p',animal.description));firstPanel.hidden=false;
  }
  function focusCapturedAnimal(index){
    const animal=library.animals.find(a=>a.animalId===entries[index].animalId);
    if(!animal?.galleryArt)return;
    category=animal.categoryId;
    renderAlbum();
    const card=Array.from($('animalCards').children).find(el=>el.dataset.animalId===animal.animalId);
    card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest'});
  }
  function settings(rawStorage){
    if(publicPlayer)return; // The standalone player exposes a single complete save in Settings.
    const box=document.querySelector('#settingsPage .front-panel');
    box.append(element('p','正式进度以稳定关卡ID与动物ID保存。历史30关存档完整保留，不自动迁移关卡编号或收藏。不同浏览器、设备和端口不会自动同步。','rule'));
    const backup=element('button','备份正式玩家记录','front-button');backup.onclick=()=>download(player,'animal-catcher-player-v2.json');
    const legacy=element('button','备份历史存档（不迁移）','front-button');legacy.onclick=()=>{const values={};for(const k of ['animal-catcher-v018-progress','animalCatcherToolsV019','captureSound','captureHomeMusic'])values[k]=rawStorage.getItem(k);download({format:'animal-catcher-save-v1',values},'animal-catcher-legacy-save.json');};
    if(!internalTest)box.append(backup,legacy);
  }
  return {library,databaseName,catalogKey,otherCatalogKey,expert,internalTest,remote,bundled,entries,front,win,firstCapture,focusCapturedAnimal,settings,acceptPlayer:value=>{player=value;},reset:()=>{firstPanel.hidden=true;},get player(){return player;},
    mountExperience:async storage=>{
      const {mountExperience}=await import('./experience.mjs');
      return mountExperience({storage,internalTest,testStore,testProfile,online:publicPlayer||!!remote,hasLevels:entries.length>0});
    },
    access:index=>!!entries[index]&&(testProfile?.anyLevel||!!levelAccess(library,player)[index]?.accessible),
    nextIndex:()=>Math.max(0,levelAccess(library,player).findIndex(e=>e.accessible&&!e.completed)),
    close:()=>{testStore?.close();store.close();content.release?.();}};
}
