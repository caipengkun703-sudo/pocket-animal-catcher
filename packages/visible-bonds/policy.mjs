/** A level opts into the new timing explicitly. Historical levels remain replayable. */
export const VISIBLE_BOND_POLICY = 'visible-distance-3-v1';
export const DIAGONAL_BOND_POLICY = 'visible-diagonal-v1';
export const usesVisibleBonds = policy => policy===DIAGONAL_BOND_POLICY || policy===VISIBLE_BOND_POLICY;

export function canActivatePositions(a,b) {
  return !!a && !!b && a.column !== b.column &&
    a.row >= 0 && b.row >= 0 && a.row < 3 && b.row < 3 &&
    Math.abs(a.row-b.row)+Math.abs(a.column-b.column) <= 3;
}

function isQueuePosition(p){
  return Number.isInteger(p?.column) && p.column>=0 && p.column<4 &&
    Number.isInteger(p.row) && p.row>=0;
}

export function isDynamicGeometry(a,b) {
  return isQueuePosition(a) && isQueuePosition(b) && Math.abs(a.column-b.column) === 1 &&
    Math.min(a.row,b.row) === 0 && Math.max(a.row,b.row) === 1;
}

export const canActivateDiagonal = isDynamicGeometry;

/** A buried authored pair must be on one diagonal of a single grid cell.
 * It remains pending until that same relationship occurs in the top two rows. */
export function isDiagonalPreset(a,b){
  return isQueuePosition(a) && isQueuePosition(b) && Math.abs(a.column-b.column)===1 && Math.abs(a.row-b.row)===1;
}

export function validateDiagonalPresets(queue){
  const positions=new Map(), errors=[];
  for(const [column,balls] of queue.entries())for(const [row,ball] of balls.entries()){
    positions.set(ball.id,{column,row,ball});
  }
  for(const [id,source] of positions){
    const mateId=source.ball.bond;
    if(mateId===undefined||id>mateId)continue;
    const mate=positions.get(mateId);
    if(mate&&!isDiagonalPreset(source,mate))
      errors.push('绑定 '+id+' ↔ '+mateId+' 须为相邻列的斜对角，横向、纵向距离各 1 格');
  }
  return errors;
}

export function validatePresetDistances(queue) {
  const errors=[], positions=new Map();
  for (const [column,balls] of queue.entries()) {
    for (const [row,ball] of balls.entries()) positions.set(ball.id,{column,row,ball});
  }
  for (const [id,a] of positions) {
    if (!a.ball.bond || a.ball.bond < id) continue;
    const b=positions.get(a.ball.bond);
    if (!b) continue; // the formal protocol reports missing and non-reciprocal mates
    const distance=Math.abs(a.row-b.row)+Math.abs(a.column-b.column);
    if (distance>3) errors.push('绑定 '+id+' ↔ '+b.ball.id+' 曼哈顿距离 '+distance+' 超过 3 格');
  }
  return errors;
}

/** Activate eligible reciprocal presets, cancel a preset if its mate has left.
 * Call only after a whole atomic queue edit, never between removing two balls. */
export function syncVisibleBonds(queue,slots=[],eligible=canActivatePositions) {
  for (const ball of slots) if (ball?.pendingBond !== undefined) delete ball.pendingBond;
  let pending;
  for (let column=0;column<queue.length;column++) {
    const balls=queue[column];
    for (let row=0;row<balls.length;row++) {
      const ball=balls[row];
      if (ball.pendingBond===undefined) continue;
      pending??=new Map();
      pending.set(ball.id,{column,row,ball});
    }
  }
  if (!pending) return;
  for (const pos of pending.values()) {
    const {ball}=pos;
    if (ball.pendingBond===undefined) continue;
    const mate=pending.get(ball.pendingBond);
    if (!mate) {
      if (queue.some(col=>col.some(member=>member.id===ball.pendingBond)))
        throw Error('Non-reciprocal pending bond '+ball.id+' / '+ball.pendingBond);
      delete ball.pendingBond;
      continue;
    }
    if (mate.ball.pendingBond!==ball.id || ball.bond || mate.ball.bond || pos.column===mate.column)
      throw Error('Invalid pending bond '+ball.id+' / '+mate.ball.id);
    if (eligible(pos,mate)) {
      ball.bond=mate.ball.id;mate.ball.bond=ball.id;
      delete ball.pendingBond;delete mate.ball.pendingBond;
    }
  }
}

export function initialQueue(level) {
  const queue=level.queue.map(col=>col.map(ball=>({...ball})));
  if (!usesVisibleBonds(level.rules.bondPolicy)) return queue;
  for (const col of queue) for (const ball of col) if (ball.bond!==undefined) {
    ball.pendingBond=ball.bond;delete ball.bond;
  }
  syncVisibleBonds(queue,[],level.rules.bondPolicy===DIAGONAL_BOND_POLICY?canActivateDiagonal:canActivatePositions);
  return queue;
}
