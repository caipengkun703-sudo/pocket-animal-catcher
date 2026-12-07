// A tiled view of the assembled toy pose. Tiles converge independently to reconstruct the same artwork.
function fragments(host,state){
 const wrap=host.querySelector('.scraps');if(!wrap)return;
 if(!['ASSEMBLE','REASSEMBLE','MORPH'].includes(state))return;
 wrap.replaceChildren();
 for(let y=0;y<5;y++)for(let x=0;x<5;x++){
  const tile=document.createElement('span');tile.className='rig-fragment';const l=x*20,t=y*20;tile.style.clipPath='inset('+t+'% '+(80-l)+'% '+(80-t)+'% '+l+'%)';
  tile.style.setProperty('--dx',((x-2)*30+Math.sin(y*2)*12)+'px');tile.style.setProperty('--dy',((y-2)*25-15)+'px');tile.style.setProperty('--r',(x*9-y*7)+'deg');tile.style.setProperty('--delay',((x+2*y)%5)*24+'ms');
  tile.style.backgroundImage='url("'+(host.querySelector('.guest')?.src||art('chick-assembled'))+'")';wrap.append(tile);
 }
}
