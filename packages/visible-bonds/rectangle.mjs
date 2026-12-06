// The frozen square kernel is also the oracle for rectangular boards. Add transparent
// columns on its right edge only while evaluating a move. Public pixel IDs stay row-major.
export function rectangularRules(create, config, width, height) {
  const side=Math.max(width,height), square=create({...config,size:side});
  if(width===side)return Object.freeze({...square,height});
  const project = grid => {
    const result = Array(side*side).fill(-1);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)result[y*side+x]=grid[y*width+x];
    return result;
  };
  const toSquare=i=>Math.floor(i/width)*side+i%width;
  const fromSquare=i=>i<0?-1:Math.floor(i/side)*width+i%side;
  const restore = grid => Array.from({length:width*height},(_,i)=>grid[toSquare(i)]);
  const input=s=>({...s,a:project(s.a)});
  const output=s=>s&&({...s,a:restore(s.a)});
  // Exposure itself only needs the stride. Avoid projecting the board for every drawn cell.
  const stride=create(config);
  const rules={...square,size:width,height,exposed:stride.exposed,
    exposedColorInColumn:(a,c,x)=>fromSquare(square.exposedColorInColumn(project(a),c,x)),
    nextColumnCapture:(a,c,x)=>fromSquare(square.nextColumnCapture(project(a),c,x)),
    consume(a,c,n){
      // The animation recorder observes writes. Forward each deletion immediately
      // so bottom-up capture order and the column lock survive the projection.
      const mapped=new Proxy(project(a),{set(target,key,value){
        target[key]=value;
        a[fromSquare(Number(key))]=value;
        return true;
      }});
      return square.consume(mapped,c,n);
    },
    nextCaptureSlot:(a,slots)=>stride.nextCaptureSlot(a,slots),
    settle:s=>output(square.settle(input(s))),
    advance:(s,...args)=>output(square.advance(input(s),...args)),
    advanceRuntime:(s,...args)=>output(square.advanceRuntime(input(s),...args)),
    activateBonds:s=>square.activateBonds({...s,grid:project(s.grid)}),
    netTrial(a,...args){const t=square.netTrial(project(a),...args);return {...t,a:restore(t.a),pixels:t.pixels.map(fromSquare)};},
    findBalancedNetPlan(a,...args){const t=square.findBalancedNetPlan(project(a),...args);return t&&{...t,pixels:t.pixels.map(fromSquare)};}
  };
  if(square.solve)rules.solve=(s,...args)=>square.solve(input(s),...args);
  if(square.generate)rules.generate=(a,...args)=>square.generate(project(a),...args);
  if(square.solveLevel)rules.solveLevel=(s,...args)=>square.solveLevel(input(s),...args);
  if(square.validateSolution)rules.validateSolution=(s,...args)=>{
    const result=square.validateSolution(input(s),...args);
    return {...result,state:output(result.state)};
  };
  return Object.freeze(rules);
}
