// Capture events arrive in bursts. Share one cadence across all parallel lanes.
const cadence = { suction: 130, shell: 110, complete: 115, pick: 55 };
const groups = {suck:'suction',hit:'suction',open:'shell',close:'shell',land:'shell',full:'complete',click:'pick',bond:'pick'};
const patterns = {click:8, bond:[10,30,12], full:13, win:[14,45,22], fail:[24,45,12], unlock:[16,45,28]};
export function createFeedback({storage, clock, vibrate, playTone}) {
  let haptics=false;
  try { haptics=storage.getItem('captureVibration')==='on'; } catch {}
  const last=new Map();
  let lastPulse=-Infinity;
  function setHaptics(enabled) {
    haptics=Boolean(enabled);
    try {storage.setItem('captureVibration',haptics?'on':'off');} catch {}
    if(!haptics)vibrate?.(0);
  }
  function play(event) {
    const now=clock(), group=groups[event];
    if(group&&now-(last.get(group)??-Infinity)<cadence[group])return false;
    if(group)last.set(group,now);
    playTone(event);
    const pulse=patterns[event];
    if(haptics&&pulse&&now-lastPulse>=85){vibrate?.(pulse);lastPulse=now;}
    return true;
  }
  return {play,setHaptics,get haptics(){return haptics;}};
}

export function flightFrames(dx,dy,ballId) {
  // A shallow arc separates converging streams. Termination always hits the sphere centre.
  const length=Math.max(1,Math.hypot(dx,dy));
  const bend=(ballId%2?1:-1)*Math.min(length*.13,23);
  const midX=dx*.55-dy/length*bend,midY=dy*.55+dx/length*bend;
  return [
    {transform:'translate(0,0) scale(1)',opacity:1},
    {transform:`translate(${midX}px,${midY}px) scale(.88)`,opacity:1,offset:.58},
    {transform:`translate(${dx}px,${dy}px) scale(.22)`,opacity:.45}
  ];
}
