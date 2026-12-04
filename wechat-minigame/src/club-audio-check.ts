type Sample={ms:number;event:string;file?:string;code?:number|string};
export function audioCheckText(events:Sample[],music:boolean,effects:boolean){
  const list=(name:string)=>events.filter(row=>row.event===name);
  const times=(name:string)=>list(name).map(row=>(row.ms/1000).toFixed(1)).slice(-3).join('/')||'—';
  const musicRow=(row:Sample)=>row.file==='home.mp3';
  const played=list('onPlay'),requests=list('request'),failures=list('error');
  return [
    '音乐 '+(music?'开':'关')+'　音效 '+(effects?'开':'关'),
    '点击 '+times('club-tap')+'　返回 '+times('show'),
    '中断 '+times('interruption-begin')+'　结束 '+times('interruption-end'),
    '音乐请求 / 播放 '+requests.filter(musicRow).length+' / '+played.filter(musicRow).length,
    '音效请求 / 播放 '+requests.filter(r=>!musicRow(r)).length+' / '+played.filter(r=>!musicRow(r)).length,
    '进度(ms) '+(list('resume-check').slice(-4).map(r=>r.code).join(' → ')||'—'),
    '错误 '+(failures.slice(-2).map(r=>(r.file??'')+' '+(r.code??'未知')).join(' / ')||'无'),
  ].join('\n');
}
