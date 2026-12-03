/** Only display time stops in the background or under a video. The save clock stays on local wall time. */
export class PresentationClock {
  private readonly holds=new Set<'background'|'advert'>();
  private frozenAt=0;
  private elapsedHold=0;
  constructor(private readonly source:()=>number=Date.now){}
  get paused(){return this.holds.size>0;}
  now(){return (this.paused?this.frozenAt:this.source())-this.elapsedHold;}
  pause(reason:'background'|'advert'){
    if(!this.paused)this.frozenAt=this.source();
    this.holds.add(reason);
  }
  resume(reason:'background'|'advert'){
    if(this.holds.delete(reason)&&!this.paused)this.elapsedHold+=this.source()-this.frozenAt;
  }
}
