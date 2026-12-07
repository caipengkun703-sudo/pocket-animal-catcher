const defaultPalette=['#101e36','#e58116','#f93665','#8174d7','#fff5e1','#1cc3ad'];
const shellSources={},shellCache=new Map;
for(const [k,src] of Object.entries(SHELL_SRC)){const im=new Image;im.src=src;shellSources[k]=im;}
function rgbHue(r,g,b){let hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;if(!d)return 0;let v=hi===r?(g-b)/d:hi===g?(b-r)/d+2:(r-g)/d+4;return (v/6+1)%1;}
function dynamicShell(c,name,hex,x,y,d){
 const key=name+hex;let v=shellCache.get(key);
 if(!v){const im=shellSources[name];if(!im?.naturalWidth)return;
  const v0=document.createElement('canvas');v0.width=im.width;v0.height=im.height;const g=v0.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0);
  const raw=g.getImageData(0,0,v0.width,v0.height),a=raw.data,col=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  for(let i=0;i<a.length;i+=4){if(a[i+3]===0)continue;let r=a[i]/255,gr=a[i+1]/255,b=a[i+2]/255,h=rgbHue(r,gr,b),hi=Math.max(r,gr,b),lo=Math.min(r,gr,b);let sat=hi?(hi-lo)/hi:0;
   let m=clamp((h-.33)/.10,0,1)*clamp((.66-h)/.1,0,1)*clamp((sat-.13)/.24,0,1);if(!m)continue;
   for(let j=0;j<3;j++){let tone=Math.min(1,col[j]*(.26+.77*hi)+(hi**4)*(.25*(1-col[j])));a[i+j]=a[i+j]*(1-m)+255*tone*m;}}
  g.putImageData(raw,0,0);v=v0;if(shellCache.size>=24)shellCache.delete(shellCache.keys().next().value);shellCache.set(key,v);}
 const k=Math.min(d/v.width,d/v.height);c.drawImage(v,x-v.width*k/2,y-v.height*k/2,v.width*k,v.height*k);
}
