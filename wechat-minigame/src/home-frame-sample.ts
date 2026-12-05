/** Enabled only in the device measurement preview. Retain at most 512 consecutive frame intervals. */
export class HomeFrameSample {
  private intervals:number[]=[];
  private renderTimes:number[]=[];
  private previous?:number;
  private cursor=0;
  pause(){this.previous=undefined;}
  frame(start:number,end:number){
    if(this.previous!==undefined&&start>this.previous){
      this.intervals[this.cursor]=start-this.previous;
      this.renderTimes[this.cursor]=Math.max(0,end-start);
      this.cursor=(this.cursor+1)%512;
    }
    this.previous=start;
  }
  report(){
    const n=this.intervals.length;
    if(!n)return '尚无首页绘制样本，请在首页停留 10 秒。';
    const sum=this.intervals.reduce((a,b)=>a+b,0);
    const p95=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.ceil(n*.95)-1];
    return ['首页有效采样 '+(sum/1000).toFixed(1)+' 秒 · '+n+' 帧',
      '实际绘制频率 '+(n*1000/sum).toFixed(1)+' 帧/秒',
      '帧间隔 P95 '+p95(this.intervals).toFixed(1)+' 毫秒',
      '画布提交耗时 P95 '+p95(this.renderTimes).toFixed(1)+' 毫秒'].join('\n');
  }
}
