/** Record mutations confirmed by the public engine; never choose pixels here. */
export function confirmCaptures(rules, grid, slots) {
  const events = [];
  for (;;) {
    // Zero-capacity balls only await their departure animation. Visual running
    // flags must not serialize the engine's already-confirmed capture stream.
    const logical = slots.map(ball => ball && ball.n > 0 ? {...ball, running:false} : null);
    const next = rules.nextCaptureSlot(grid, logical);
    if (next.kind !== 'capture') break;
    const ball = slots[next.index], pixels = [];
    const observed = new Proxy(grid, {set(target, key, value) {
      if (/^\d+$/.test(String(key)) && target[key] >= 0 && value === -1) pixels.push(Number(key));
      target[key] = value;
      return true;
    }});
    const removed = rules.consume(observed, ball.c, ball.n);
    if (removed !== pixels.length || removed === 0) throw Error('捕捉事件与引擎结算不一致');
    for (const pixel of pixels) events.push({ballId:ball.id, slot:next.index, color:ball.c, pixel, remaining:--ball.n});
  }
  return events;
}

/** Independent ball lanes with a bounded, fair particle pool and epoch cleanup. */
export function createCaptureAnimator({play, finish=async()=>{}, start=()=>{}, changed=()=>{}, limit=12, perBall=2}) {
  if (!Number.isInteger(limit)||limit<1||!Number.isInteger(perBall)||perBall<1) throw Error('动画并发上限无效');
  let generation=0, controller=new AbortController(), particles=0;
  const lanes=new Map(), waiters=[];
  const acquire=signal=>new Promise(resolve=>{
    const grant=()=>{if(signal.aborted){resolve(false);return;}particles++;resolve(true);};
    if(signal.aborted)resolve(false);else if(particles<limit)grant();else waiters.push(grant);
  });
  function release(token){if(token!==generation)return;particles--;waiters.shift()?.();}
  async function run(lane, token, signal){
    try {
      start(lane.id);changed();
      do {
        while(lane.events.length&&!signal.aborted){
          const batch=lane.events.splice(0,perBall);
          await Promise.all(batch.map(async event=>{
            if(!await acquire(signal))return;
            try{if(!signal.aborted)await play(event,signal);}finally{release(token);}
          }));
        }
        if(!signal.aborted)await finish(lane.id,signal);
      }while(lane.events.length&&!signal.aborted);
    } finally {
      if(token===generation){lanes.delete(lane.id);changed();}
    }
  }
  return {
    enqueue(events){
      const added=[];
      for(const event of events){let lane=lanes.get(event.ballId);if(!lane){lane={id:event.ballId,events:[]};lanes.set(event.ballId,lane);added.push(lane);}lane.events.push(event);}
      // Install every lane before starting any, including reduced-motion playback.
      for(const lane of added)void run(lane,generation,controller.signal).catch(error=>{if(!controller.signal.aborted)console.error('捕捉动画失败',error);});
      changed();
    },
    cancel(){controller.abort();generation++;controller=new AbortController();lanes.clear();particles=0;for(const wake of waiters.splice(0))wake();changed();},
    get active(){return lanes.size;}, get particles(){return particles;}
  };
}
