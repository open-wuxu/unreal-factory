/**
 * 简化地表径流模型：
 * 依据网格地形高度，用最陡下降方向（D8）预先计算每个网格单元的流向。
 * 水流只能流向更低的相邻单元，绝不向高处流动；
 * 低洼汇水点保留积水，边界单元排向系统外。
 */

const NEIGHBOR_OFFSETS = [
  [-1, -1, Math.SQRT2],
  [0, -1, 1],
  [1, -1, Math.SQRT2],
  [-1, 0, 1],
  [1, 0, 1],
  [-1, 1, Math.SQRT2],
  [0, 1, 1],
  [1, 1, Math.SQRT2],
];

/**
 * @param {Array<{h:number, valid:boolean, blocked:boolean}>} cells
 * @param {number} cols
 * @param {number} rows
 * @returns {Array<{downhill:number, drainsOut:boolean, slopeDrop:number}>}
 */
export function buildRunoffRouting(cells, cols, rows) {
  const routing = new Array(cells.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const cell = cells[idx];
      if (!cell.valid || cell.blocked) {
        routing[idx] = { downhill: -1, drainsOut: false, slopeDrop: 0 };
        continue;
      }
      let bestIdx = -1;
      let bestGradient = 0;
      let bestDrop = 0;
      for (const [dx, dz, dist] of NEIGHBOR_OFFSETS) {
        const nc = col + dx;
        const nr = row + dz;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        const neighbor = cells[nIdx];
        if (!neighbor.valid || neighbor.blocked) continue;
        const drop = cell.h - neighbor.h;
        if (drop <= 1e-6) continue;
        const gradient = drop / dist;
        if (gradient > bestGradient) {
          bestGradient = gradient;
          bestIdx = nIdx;
          bestDrop = drop;
        }
      }
      const onBoundary = col === 0 || col === cols - 1 || row === 0 || row === rows - 1;
      routing[idx] = {
        downhill: bestIdx,
        drainsOut: bestIdx === -1 && onBoundary,
        slopeDrop: bestDrop,
      };
    }
  }
  return routing;
}

/**
 * 单步径流分配：给定每个单元可流出的超蓄水量，返回汇入各单元的增量与排出系统外的量。
 * @param {Array<{downhill:number, drainsOut:boolean}>} routing
 * @param {Float64Array|number[]} overflow 每个单元待转移的水量（mm）
 * @param {Float64Array|number[]} incoming 汇入缓冲（mm，返回前需调用方清零）
 * @returns {{drained:number, moved:number}}
 */
export function routeOverflow(routing, overflow, incoming) {
  let drained = 0;
  let moved = 0;
  for (let i = 0; i < routing.length; i++) {
    const amount = overflow[i];
    if (!(amount > 0)) continue;
    const r = routing[i];
    if (r.downhill >= 0) {
      incoming[r.downhill] += amount;
      moved += amount;
    } else if (r.drainsOut) {
      drained += amount;
      moved += amount;
    }
    // 既无下游、又非边界：汇水低洼点，水量保留在原单元（不计入 overflow）
  }
  return { drained, moved };
}
