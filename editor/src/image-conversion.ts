export type BackgroundMode = 'corners'|'white'|'alpha'|'none'|'sample';
export type ImageConversionOptions = {
 background:BackgroundMode; tolerance:number; alphaThreshold?:number; backgroundColor?:string;
 paletteMode:'extract'|'existing'; existingPalette:string[];
};
export type ImageConversionResult = {cells:number[];palette:string[];count:number;warnings:string[]};
const rgb=(value:string)=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
const hex=(a:number[])=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const distance=(a:number[],b:number[])=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
const validPalette=(p:string[])=>Array.isArray(p)&&p.length===6&&p.every(c=>/^#[0-9a-f]{6}$/i.test(c));
function validate(data:Uint8ClampedArray,width:number,height:number,options:ImageConversionOptions){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>4_000_000||data.length!==width*height*4)throw Error('无效或过大的像素图像数据');
 if(!['corners','white','alpha','none','sample'].includes(options.background)||!['extract','existing'].includes(options.paletteMode))throw Error('无效的背景或量化模式');
 if(!Number.isFinite(options.tolerance)||options.tolerance<0||options.tolerance>442)throw Error('背景容差必须在 0～442 范围内');
 const alpha=options.alphaThreshold??80;
 if(!Number.isInteger(alpha)||alpha<0||alpha>255)throw Error('透明度阈值必须为 0～255 的整数');
 if(!validPalette(options.existingPalette))throw Error('当前调色板必须有六种 #RRGGBB 颜色');
 if(options.background==='sample'&&!/^#[0-9a-f]{6}$/i.test(options.backgroundColor??''))throw Error('背景取色必须为 #RRGGBB');
}
/** Mask the source before resampling, so letterboxing/cropping cannot redefine background connectivity. */
export function maskBackground(data:Uint8ClampedArray,width:number,height:number,options:ImageConversionOptions){
 validate(data,width,height,options);
 const n=width*height,mask=new Uint8Array(n),threshold=options.alphaThreshold??80,warnings:string[]=[];
 const transparent=(i:number)=>data[4*i+3]===0||data[4*i+3]<threshold;
 const color=(i:number)=>[data[4*i],data[4*i+1],data[4*i+2]];
 for(let i=0;i<n;i++)if(transparent(i))mask[i]=1;
 if(options.background==='alpha'||options.background==='none')return {mask,warnings};
 let bg=options.background==='sample'?rgb(options.backgroundColor!):[255,255,255];
 if(options.background==='corners'){
  const corners=[0,width-1,(height-1)*width,n-1].filter(i=>!transparent(i)).map(color);
  if(!corners.length)return {mask,warnings}; // A transparent surround needs no inferred opaque background.
  bg=corners.reduce((best,c)=>corners.reduce((s,v)=>s+distance(c,v),0)<corners.reduce((s,v)=>s+distance(best,v),0)?c:best);
 }
 const tolerance2=options.tolerance**2;
 const matches=(i:number)=>distance(color(i),bg)<=tolerance2;
 const seen=new Uint8Array(n),queue=new Int32Array(n);let head=0,tail=0,edgeOpaque=0,edgeMismatch=0;
 const visit=(i:number)=>{if(seen[i])return;seen[i]=1;if(!transparent(i)&&!matches(i))return;mask[i]=1;queue[tail++]=i;};
 const edge=(i:number)=>{if(!transparent(i)){edgeOpaque++;if(!matches(i))edgeMismatch++;}visit(i);};
 for(let x=0;x<width;x++){edge(x);if(height>1)edge((height-1)*width+x);}
 for(let y=1;y<height-1;y++){edge(y*width);if(width>1)edge(y*width+width-1);}
 while(head<tail){const i=queue[head++],x=i%width,y=Math.floor(i/width);if(x)visit(i-1);if(x+1<width)visit(i+1);if(y)visit(i-width);if(y+1<height)visit(i+width);}
 if(edgeOpaque&&edgeMismatch/edgeOpaque>.25)warnings.push('边缘颜色差异较大，可能是复杂背景。单色连通移除无法可靠分离纹理、渐变或与背景同色的主体，请检查预览并调整取色/容差。');
 return {mask,warnings};
}
/** Deterministic six-color quantization; targets never add/remove pixels. */
export function convertPixels(data:Uint8ClampedArray,width:number,height:number,options:ImageConversionOptions):ImageConversionResult{
 const {mask,warnings}=maskBackground(data,width,height,options),n=width*height;
 const active:number[]=[],colors=Array.from({length:n},(_,i)=>[data[4*i],data[4*i+1],data[4*i+2]]);
 for(let i=0;i<n;i++)if(!mask[i])active.push(i);
 if(!active.length)return {cells:Array(n).fill(-1),palette:options.existingPalette.slice(),count:0,warnings};
 let centers:number[][];
 if(options.paletteMode==='existing')centers=options.existingPalette.map(rgb);
 else{
  const ordered=active.slice().sort((a,b)=>colors[a].reduce((s,v)=>s+v,0)-colors[b].reduce((s,v)=>s+v,0)||a-b);
  centers=[colors[ordered[0]].slice()];
  while(centers.length<6){let best=ordered[0],score=-1;for(const i of active){const s=Math.min(...centers.map(c=>distance(colors[i],c)));if(s>score){score=s;best=i;}}centers.push(colors[best].slice());}
  for(let round=0;round<12;round++){
   const sum=Array.from({length:6},()=>[0,0,0]),counts=Array(6).fill(0);
   for(const i of active){const best=nearest(colors[i],centers);counts[best]++;for(let k=0;k<3;k++)sum[best][k]+=colors[i][k];}
   centers=centers.map((c,j)=>counts[j]?sum[j].map(v=>v/counts[j]):c);
  }
 }
 // Classify against the actual exported integer RGB colors, not hidden float centroids.
 centers=centers.map(c=>c.map(Math.round));const cells=Array(n).fill(-1);
 for(const i of active)cells[i]=nearest(colors[i],centers);
 return {cells,palette:centers.map(hex),count:active.length,warnings};
}
function nearest(c:number[],centers:number[][]){let best=0,dist=Infinity;centers.forEach((center,j)=>{const d=distance(center,c);if(d<dist){dist=d;best=j;}});return best;}
/** Manual replacement is explicitly recoloring, not another clustering pass. */
export function recolorResult(base:ImageConversionResult,palette:string[]|null):ImageConversionResult{
 if(palette&&!validPalette(palette))throw Error('手动替换必须保留六种有效 HEX 颜色');
 return {...base,cells:base.cells.slice(),palette:(palette??base.palette).slice(),warnings:base.warnings.slice()};
}
export function convertImageData(data:ImageData,options:ImageConversionOptions){return convertPixels(data.data,data.width,data.height,options);}
