const int = value => Number.isSafeInteger(value) && value >= 0;
const oneOf = (...values) => value => values.includes(value);
const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const lesson = oneOf('T01','T02','T03','T04','T05');
const tool = oneOf('undo','extra','grab','net');
const bool = value => typeof value === 'boolean';
const ad = {scene:oneOf('energy','revive','undo','extra','grab','net'), adId:key, simulated:value=>value===true};
const adsFailed = {...ad, stage:oneOf('load-failed','play-failed')};
const energy = {amount:int, reason:oneOf('natural','ad-energy','sign-in','milestone','lost','exited')};
export const SCOPES = Object.freeze(['official','internal','preview','history']);
const fields = {
  game_launch:{}, game_exit:{}, game_background:{}, game_foreground:{}, game_club_tap:{}, album_visit:{},
  practice_enter:{origin:oneOf('first','book')},practice_complete:{origin:oneOf('first','book'),elapsedMs:int},
  practice_fail:{origin:oneOf('first','book')},practice_skip:{origin:oneOf('first','book')},
  practice_retry:{origin:oneOf('first','book')},practice_first_level:{origin:oneOf('first','book')},
  tutorial_start:{lesson}, tutorial_complete:{lesson}, tutorial_skip:{lesson},
  level_enter:{}, level_retry:{previousSessionId:key}, challenge_exit:{started:bool},
  ball_select:{column:n=>int(n)&&n<4, row:n=>int(n)&&n<3, ballIds:v=>Array.isArray(v)&&v.length>0&&v.length<=2&&v.every(int), bound:bool},
  tool_use:{tool}, level_fail:{rescueOffered:bool, revives:int}, revive:{revives:int},
  challenge_settled:{result:oneOf('won','lost','exited'),elapsedMs:int}, client_error:{kind:oneOf('script','promise','resource')},
  level_win:{usedTools:bool, revives:int}, animal_unlock:{animalId:key},
  reward_video:{scene:ad.scene,provider:oneOf('platform','simulated'),phase:oneOf('exposure','click','request','loaded','playing','completed','closed','load-failed','play-failed','unavailable','error','rewarded','rescue-won','rescue-lost','rescue-exited'),requestId:key},
  ad_start:ad, ad_complete:ad, ad_cancel:ad, ad_fail:adsFailed,
  energy_spend:energy, energy_recover:energy
};
export const EVENT_NAMES = Object.freeze(Object.keys(fields));
export function eventData(type, params = {}, session = null) {
  if (!Object.hasOwn(fields,type)) throw Error('未知行为事件');
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw Error('行为事件参数无效');
  const schema = fields[type], selected = {};
  for (const [name, validate] of Object.entries(schema)) {
    if (!validate(params[name])) throw Error('行为参数无效 '+name);
    selected[name] = Array.isArray(params[name]) ? params[name].slice() : params[name];
  }
  if(type==='reward_video'){
    const optional={
      adUnitId:value=>typeof value==='string'&&/^adunit-[a-zA-Z0-9_-]{1,80}$/.test(value),
      environment:oneOf('develop','trial','release','simulated','unknown'),
      errorKind:oneOf('no-fill','network','sdk','timeout','transaction'),
      errorPhase:oneOf('load','show','playback','settlement'),
      errorCode:value=>Number.isSafeInteger(value)
    };
    for(const [field,validate] of Object.entries(optional)){
      if(params[field]===undefined)continue;
      if(!validate(params[field]))throw Error('行为参数无效 '+field);
      selected[field]=params[field];
    }
  }
  const sessionId = session?.id ?? session?.sessionId ?? null;
  const levelId = session?.levelId ?? null;
  const levelVersion = session?.version ?? session?.levelVersion ?? null;
  if (sessionId !== null && !key(sessionId) || levelId !== null && !key(levelId) ||
      levelVersion !== null && !(int(levelVersion) && levelVersion>0)) throw Error('事件关卡或会话无效');
  return {type,sessionId,levelId,levelVersion,params:selected};
}

export function encodeCSV(events) {
  const columns = ['eventId','playerId','scope','time','type','sessionId','levelId','levelVersion','gameVersion','pageId','params'];
  const cell = value => {
    let text = value == null ? '' : String(value);
    if (/^[=+@\-\t\r]/.test(text)) text = "'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  return '\ufeff'+[columns.join(','), ...events.map(row=>columns.map(k=>cell(k==='params'?JSON.stringify(row[k]):row[k])).join(','))].join('\r\n')+'\r\n';
}
