// Pixels keep their row-major DOM positions across restores, hints and restarts.
export function paintBoard(board, grid, size, palette, exposed) {
  if (board.children.length !== grid.length) {
    const cells = grid.map(() => board.ownerDocument.createElement('div'));
    board.replaceChildren(...cells);
  }
  const rows=grid.length/size;
  board.classList?.toggle('rectangular',rows!==size);
  board.style.aspectRatio=size+' / '+rows;
  board.style.gridTemplateRows='repeat('+rows+',1fr)';
  board.style.setProperty?.('--board-ratio',String(size/rows));
  board.style.gridTemplateColumns = 'repeat(' + size + ',1fr)';
  grid.forEach((value, index) => {
    const cell = board.children[index];
    const name = value < 0 ? 'pixel gone' : exposed(grid,index) ? 'pixel exposed' : 'pixel';
    if (cell.className !== name) cell.className = name;
    const color = palette[value] ?? '';
    if (cell.dataset.color !== color) {
      cell.style.background = color;
      cell.dataset.color = color;
    }
  });
}
