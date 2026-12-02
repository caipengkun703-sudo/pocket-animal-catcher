/** A level opts into the new timing explicitly. Historical levels remain replayable. */
export const VISIBLE_BOND_POLICY = 'visible-distance-3-v1';

export function canActivatePositions(a,b) {
  return !!a && !!b && a.column !== b.column &&
    a.row >= 0 && b.row >= 0 && a.row < 3 && b.row < 3 &&
    Math.abs(a.row-b.row)+Math.abs(a.column-b.column) <= 3;
}

export function isDynamicGeometry(a,b) {
  return !!a && !!b && Math.abs(a.column-b.column) === 1 &&
    Math.min(a.row,b.row) === 0 && Math.max(a.row,b.row) === 1;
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
export function syncVisibleBonds(queue,slots=[]) {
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
    if (canActivatePositions(pos,mate)) {
      ball.bond=mate.ball.id;mate.ball.bond=ball.id;
      delete ball.pendingBond;delete mate.ball.pendingBond;
    }
  }
}

export function initialQueue(level) {
  const queue=level.queue.map(col=>col.map(ball=>({...ball})));
  if (level.rules.bondPolicy!==VISIBLE_BOND_POLICY) return queue;
  for (const col of queue) for (const ball of col) if (ball.bond!==undefined) {
    ball.pendingBond=ball.bond;delete ball.bond;
  }
  syncVisibleBonds(queue);
  return queue;
}
