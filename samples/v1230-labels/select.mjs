import {GameView} from '../../wechat-minigame/src/view.ts'
const cards=__CARDS__, canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
const images=new Map(), current=cards[Number(new URLSearchParams(location.search).get('level'))-1]||cards[0]
const view=new GameView(ctx,path=>images.get(path))
const model={screen:'levels',cards,selectedId:current.levelId}
function render(){
 const {width,height}=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,3)
 if(width<=0||height<=0)return
 canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr)
 ctx.setTransform(dpr,0,0,dpr,0,0)
 view.draw(model,{width,height,top:0,right:0,bottom:0,left:0,pixelRatio:dpr},performance.now())
}
function jump(){
 view.chooseChapter(current.categoryId)
 render()
}
canvas.addEventListener('click',e=>{
 const frame=canvas.getBoundingClientRect(),a=view.hit(e.clientX-frame.left,e.clientY-frame.top)
 if(!a)return
 if(a.type==='chapter'){view.chooseChapter(a.categoryId);render()}
 if(a.type==='locate')jump()
 if(a.type==='back'||a.type==='start'){
  const card=a.type==='start'?cards.find(c=>c.levelId===a.levelId):current
  location.href='play.html?level='+card.sortOrder
 }
})
canvas.addEventListener('pointermove',e=>{const b=canvas.getBoundingClientRect();canvas.style.cursor=view.hit(e.clientX-b.left,e.clientY-b.top)?'pointer':'default'})
for(const [path,src] of Object.entries(__SCENES__)){
 const img=new Image()
 img.onload=()=>{images.set(path,img);render()}
 img.src=src
}
render();jump()
new ResizeObserver(render).observe(canvas)
