interface ShareHost {
  shareAppMessage?(options:{title:string;imageUrl:string}):void;
}

export const rankingShareImage='assets/social/share-card.jpg';

/** Only called by the invitation button. WeChat does not report whether a card was sent. */
export function showRankingShare(host:ShareHost,count:number,total:number):boolean {
  if(typeof host.shareAppMessage!=='function'||!Number.isInteger(count)||
    !Number.isInteger(total)||total<1||count<0||count>total)return false;
  try{
    host.shareAppMessage({title:`我已经捕捉了${count}种动物，你能超过我吗？`,imageUrl:rankingShareImage});
    return true;
  }catch{return false;}
}
