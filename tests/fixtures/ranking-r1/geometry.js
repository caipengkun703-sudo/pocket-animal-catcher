'use strict';

function boardGeometry(width, height) {
  const margin = Math.max(5, Math.min(12, Math.round(width * 0.032)));
  const footerHeight = Math.min(54, Math.max(34, Math.round(height * 0.16)), height);
  const footerTop = height - footerHeight;
  const rowHeight = height < 300 ? 40 : 48;
  const podiumTop = margin;
  const podiumHeight = Math.max(0, Math.min(152, Math.round(height * 0.36), footerTop - rowHeight - margin * 3));
  const listTop = Math.min(footerTop, podiumTop + podiumHeight + margin);
  const listBottom = Math.max(listTop, footerTop - margin);
  return { margin, podiumTop, podiumHeight, listTop, listBottom, rowHeight, footerTop, footerHeight };
}

module.exports = { boardGeometry };
