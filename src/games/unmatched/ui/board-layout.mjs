/**
 * 优先使用从原 Unity APK 预制体提取的精确世界->底图归一化坐标；
 * 仅在尚无美术底图的测试棋盘上回退到确定性图布局。
 */
export function computeBoardLayout(board, { width = 1536, height = 1014, padding = 58, boardLayout = null } = {}) {
  if (boardLayout?.spaces) {
    const pos = new Map();
    for (const sp of board.spaces) {
      const uv = boardLayout.spaces[String(sp.index)];
      if (uv) {
        pos.set(sp.index, {
          x: Math.round(uv.u * width),
          y: Math.round(uv.v * height),
        });
      }
    }
    if (pos.size === board.spaces.length) return pos;
  }

  const n = board.spaces.length;
  const pos = new Map();
  const adj = new Map();

  for (const sp of board.spaces) adj.set(sp.index, new Set());
  for (const line of board.lines) {
    adj.get(line.a)?.add(line.b);
    adj.get(line.b)?.add(line.a);
  }

  // BFS 确定性初始化位置，围绕起点展开，避免迭代过程中纠缠
  const sorted = [...board.spaces].sort((a, b) => a.index - b.index);
  const cols = Math.ceil(Math.sqrt(n * 1.4));
  for (let i = 0; i < sorted.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const angle = (i / Math.max(1, n)) * Math.PI * 2;
    pos.set(sorted[i].index, {
      x: width * 0.5 + Math.cos(angle) * (width * 0.25) + (col - cols / 2) * 18,
      y: height * 0.5 + Math.sin(angle) * (height * 0.25) + (row - n / cols / 2) * 18,
    });
  }

  const area = (width - padding * 2) * (height - padding * 2);
  const k = Math.sqrt(area / Math.max(1, n)) * 0.88;
  let temp = width * 0.16;

  for (let iter = 0; iter < 240; iter++) {
    const disp = new Map();
    for (const sp of sorted) disp.set(sp.index, { dx: 0, dy: 0 });

    // 排斥力
    for (let i = 0; i < sorted.length; i++) {
      const u = sorted[i].index;
      const pu = pos.get(u);
      const du = disp.get(u);
      for (let j = i + 1; j < sorted.length; j++) {
        const v = sorted[j].index;
        const pv = pos.get(v);
        const dv = disp.get(v);
        let dx = pu.x - pv.x;
        let dy = pu.y - pv.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) {
          dx = 0.5;
          dy = 0.5;
          d = Math.SQRT1_2;
        }
        const rep = (k * k) / d;
        const fx = (dx / d) * rep;
        const fy = (dy / d) * rep;
        du.dx += fx;
        du.dy += fy;
        dv.dx -= fx;
        dv.dy -= fy;
      }
    }

    // 边吸引力（非秘密通道优先拉紧，秘密通道弱引力）
    for (const line of board.lines) {
      const pu = pos.get(line.a);
      const pv = pos.get(line.b);
      if (!pu || !pv) continue;
      const dx = pu.x - pv.x;
      const dy = pu.y - pv.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const weight = line.secretPassage ? 0.28 : 1.05;
      const att = ((d * d) / k) * weight;
      const fx = (dx / d) * att;
      const fy = (dy / d) * att;
      disp.get(line.a).dx -= fx;
      disp.get(line.a).dy -= fy;
      disp.get(line.b).dx += fx;
      disp.get(line.b).dy += fy;
    }

    // 轻微中心重力防止飞散
    for (const sp of sorted) {
      const p = pos.get(sp.index);
      const d = disp.get(sp.index);
      d.dx += (width * 0.5 - p.x) * 0.04;
      d.dy += (height * 0.5 - p.y) * 0.04;
      const mag = Math.hypot(d.dx, d.dy) || 1;
      const step = Math.min(mag, temp);
      p.x = Math.max(padding, Math.min(width - padding, p.x + (d.dx / mag) * step));
      p.y = Math.max(padding, Math.min(height - padding, p.y + (d.dy / mag) * step));
    }

    temp *= 0.97;
  }

  // 拉伸铺满安全视区
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pos.values()) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const usableW = width - padding * 2;
  const usableH = height - padding * 2;
  for (const p of pos.values()) {
    p.x = padding + ((p.x - minX) / spanX) * usableW;
    p.y = padding + ((p.y - minY) / spanY) * usableH;
  }

  // 最小间距分离 pass，避免无底图测试棋盘节点圆环重叠
  const minDist = 86;
  for (let iter = 0; iter < 40; iter++) {
    let moved = false;
    for (let i = 0; i < sorted.length; i++) {
      const pu = pos.get(sorted[i].index);
      for (let j = i + 1; j < sorted.length; j++) {
        const pv = pos.get(sorted[j].index);
        let dx = pv.x - pu.x;
        let dy = pv.y - pu.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = 1; dy = 0.5; d = Math.hypot(dx, dy); }
        if (d < minDist) {
          const push = (minDist - d) * 0.52;
          const nx = (dx / d) * push;
          const ny = (dy / d) * push;
          pu.x = Math.max(padding, Math.min(width - padding, pu.x - nx));
          pu.y = Math.max(padding, Math.min(height - padding, pu.y - ny));
          pv.x = Math.max(padding, Math.min(width - padding, pv.x + nx));
          pv.y = Math.max(padding, Math.min(height - padding, pv.y + ny));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  for (const p of pos.values()) {
    p.x = Math.round(p.x);
    p.y = Math.round(p.y);
  }

  return pos;
}

export const ZONE_COLORS = {
  Blue: '#7eb2d0',
  Red: '#cf5350',
  Green: '#4e8f66',
  Yellow: '#dfc059',
  Orange: '#cf824b',
  Purple: '#c79cc4',
  Brown: '#9e7552',
  Grey: '#9aa0a6',
  Gray: '#9aa0a6',
  White: '#e6ded2',
  Teal: '#5da09d',
  Pink: '#d99cb8',
  Black: '#4a4742',
};

export function colorForZone(zoneName) {
  return ZONE_COLORS[zoneName] ?? '#64748b';
}
