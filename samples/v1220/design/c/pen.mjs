import {draw} from '../paint.mjs'
// P polygon, R rectangle, E ellipse, L line, D individual marks. Coordinates in native cells.
export function pen(n,palette,scale,traits,details){
 draw(n,palette,traits,({p,e,l,d,r})=>{
 for(const part of details.trim().split(/[;\n]+/)){
 const s=part.trim()
 if(!s)continue
 const cmd=s[0],c=s[1]==='-'?-1:+s[1],data=s.slice(2).trim(),nums=data.split(/[ ,]+/).map(Number)
 if(cmd==='P')p(c,data)
 else if(cmd==='L')l(c,data)
 else if(cmd==='D'){for(let j=0;j<nums.length;j+=2)d(c,nums[j],nums[j+1])}
 else if(cmd==='R')r(c,...nums)
 else if(cmd==='E')e(c,...nums)
 else throw Error(part)
 }
 },scale)
}
