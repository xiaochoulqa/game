/* 云上星芽 · 20 关程序化关卡生成
 * 每关是一条沿 -Z 延伸的浮岛路径，含花苞、星露、弹簧蘑菇、移动平台、检查点与终点星芽之树。
 * 坐标 y 为平台顶面高度；所有数值由关卡序号确定性生成，保证可复现、可校验。
 */
(function () {
  'use strict';

  function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function rnd(seed, a, b) { return a + seeded(seed) * (b - a); }

  const NAMES = [
    '晨露初芽', '蒲公英坡', '露珠回廊', '风起青萍',
    '风铃小径', '云桥叠影', '漂浮花舟', '铃音渡口',
    '星屑阶梯', '月影林梢', '萤火浮台', '星夜树冠',
    '破晓花田', '朝雾轻阶', '绯云漫谷', '日光回旋',
    '琉璃云顶', '霜晶之桥', '苍穹回廊', '星芽之巅',
  ];
  // 主题 0..4：配色 / 天空入夜程度
  const THEMES = [
    { zone: 0, night: 0.00 }, { zone: 0, night: 0.10 }, { zone: 0, night: 0.20 }, { zone: 0, night: 0.28 },
    { zone: 1, night: 0.34 }, { zone: 1, night: 0.42 }, { zone: 1, night: 0.48 }, { zone: 1, night: 0.55 },
    { zone: 2, night: 0.62 }, { zone: 2, night: 0.70 }, { zone: 2, night: 0.78 }, { zone: 2, night: 0.86 },
    { zone: 3, night: 0.42 }, { zone: 3, night: 0.32 }, { zone: 3, night: 0.22 }, { zone: 3, night: 0.14 },
    { zone: 4, night: 0.60 }, { zone: 4, night: 0.72 }, { zone: 4, night: 0.84 }, { zone: 4, night: 0.96 },
  ];

  // 单跳可达性参考（与 game.js 物理参数一致）
  const GRAVITY = 26, JUMP_V = 10.4, MOVE_SPEED = 6.8, SPRING_V = 16.2;
  function reach(v, dy) {
    const hMax = v * v / (2 * GRAVITY);
    if (dy > hMax - 0.05) return -1;
    const t = (v + Math.sqrt(v * v - 2 * GRAVITY * dy)) / GRAVITY;
    return MOVE_SPEED * t; // 起跳到落至目标高度的水平飞行距离
  }

  function makeLevel(num) {
    const seed = num * 1000;
    const th = THEMES[num - 1];
    const N = Math.min(16, 8 + Math.floor((num - 1) * 0.42)); // 8 ~ 16 块主平台
    const gapBase = 1.35 + num * 0.075;                        // 边缘间隙基准
    const gapVar = 0.45 + num * 0.02;
    const dyBase = 0.28 + num * 0.035;

    const platforms = [];
    const mainIds = [];
    let z = 3, y = 0, x = 0;

    // 分配特殊平台位置（避开起点与终点）
    const springIdx = new Set([Math.max(2, Math.floor(N * 0.38)), Math.max(3, Math.floor(N * 0.72))]);
    if (num < 3) springIdx.delete(Math.max(3, Math.floor(N * 0.72)));
    const movingIdx = new Set();
    if (num >= 3) {
      const cnt = Math.min(3, 1 + Math.floor((num - 3) / 6));
      for (let k = 0; k < cnt; k++) {
        const idx = Math.min(N - 3, 3 + Math.floor((N - 6) * (k + 0.6) / (cnt + 0.4)));
        movingIdx.add(idx);
      }
    }
    const checkpointIdx = new Set();
    if (N >= 11) checkpointIdx.add(Math.floor(N * 0.5));
    if (N >= 14) checkpointIdx.add(Math.floor(N * 0.78));

    for (let i = 0; i < N; i++) {
      const id = 'P' + String(i).padStart(2, '0');
      const isStart = i === 0, isGoal = i === N - 1;
      const r = isStart || isGoal ? 3.4 : rnd(seed + i * 7, 1.75, 2.55);
      let kind = 'normal';
      if (isStart) kind = 'start';
      else if (isGoal) kind = 'summit';
      else if (springIdx.has(i)) kind = 'spring';
      else if (movingIdx.has(i)) kind = 'moving';
      else if (checkpointIdx.has(i)) kind = 'checkpoint';

      if (i > 0) {
        const prev = platforms[i - 1];
        const gap = gapBase + rnd(seed + i * 13, -gapVar, gapVar);
        let dy = rnd(seed + i * 23, -0.25, dyBase);
        // 弹簧把角色弹高，下一块可以明显更高；移动平台后保持平缓
        if (prev.kind === 'spring') dy = rnd(seed + i * 29, 2.6, Math.min(4.3, 2.6 + num * 0.09));
        dy = Math.min(dy, 1.55);
        const dx = rnd(seed + i * 31, -2.9, 2.9);
        const centerDist = prev.r + r + gap;
        const dz = Math.sqrt(Math.max(9, centerDist * centerDist - dx * dx));
        x = THREE.MathUtils.clamp(prev.x + dx, -4.6, 4.6);
        y = prev.y + dy;
        z = prev.z - dz;
        // 二次校验：若中心距因 x 钳制被拉大导致超出单跳，微调 z 收回
        const actualDist = Math.hypot(x - prev.x, z - prev.z);
        const allowed = prev.r + r + (prev.kind === 'spring' ? 3.6 : Math.min(3.6, gap + 0.4));
        if (actualDist > allowed) z = prev.z - Math.sqrt(Math.max(9, allowed * allowed - (x - prev.x) * (x - prev.x)));
      }

      const p = { id, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), r: +r.toFixed(2), zone: th.zone, kind };
      if (kind === 'moving') {
        p.move = {
          axis: seeded(seed + i * 41) < 0.6 ? 'x' : 'z',
          amp: +(0.9 + Math.min(0.9, num * 0.04)).toFixed(2),
          speed: +(0.85 + seeded(seed + i * 47) * 0.45).toFixed(2),
          phase: +(seeded(seed + i * 53) * 6.28).toFixed(2),
        };
      }
      platforms.push(p);
      mainIds.push(id);
    }

    // 花苞：均匀挑几块中间普通平台
    const budCount = Math.min(6, 2 + Math.floor(num / 4));
    const candidates = mainIds.slice(1, -1).filter((id) => {
      const p = platforms.find((q) => q.id === id);
      return p.kind === 'normal' || p.kind === 'checkpoint';
    });
    const budPlatforms = [];
    for (let k = 0; k < budCount && candidates.length; k++) {
      const pick = Math.floor((k + 0.5) * candidates.length / budCount);
      const id = candidates.splice(Math.min(pick, candidates.length - 1), 1)[0];
      budPlatforms.push(id);
      platforms.find((q) => q.id === id).bud = true;
    }
    const checkpoints = ['P00'].concat(platforms.filter((p) => p.kind === 'checkpoint').map((p) => p.id));

    // 支线平台（星露奖励）
    const bonusCount = num >= 5 ? 2 : 1;
    const bonusIds = [];
    for (let k = 0; k < bonusCount; k++) {
      const idx = 2 + Math.floor((N - 4) * (k + 0.5) / bonusCount);
      const base = platforms[Math.min(idx, N - 2)];
      const side = (k % 2 ? 1 : -1) * (base.x >= 0 ? -1 : 1);
      const bid = 'B' + k;
      const bp = {
        id: bid, x: +(base.x + side * 4.2).toFixed(2), y: +(base.y + 0.5).toFixed(2),
        z: +(base.z - 0.4).toFixed(2), r: 1.45, zone: th.zone, kind: 'bonus',
      };
      platforms.push(bp);
      bonusIds.push(bid);
    }

    const byId = {};
    platforms.forEach((p) => { byId[p.id] = p; });

    // 沿主路径生成星露弧线
    const dews = [];
    for (let i = 0; i < mainIds.length - 1; i++) {
      const A = byId[mainIds[i]], B = byId[mainIds[i + 1]];
      const isSpring = A.kind === 'spring';
      const n = isSpring ? 4 : (Math.hypot(B.x - A.x, B.z - A.z) > 5.2 ? 3 : 2);
      const lift = isSpring ? 3.0 : 1.35;
      for (let j = 0; j < n; j++) {
        const t = (j + 1) / (n + 1);
        dews.push({
          x: +(A.x + (B.x - A.x) * t).toFixed(2),
          y: +(Math.max(A.y, B.y) + 0.95 + Math.sin(t * Math.PI) * lift).toFixed(2),
          z: +(A.z + (B.z - A.z) * t).toFixed(2),
        });
      }
    }
    bonusIds.forEach((id, k) => {
      const P = byId[id];
      for (let j = 0; j < 2; j++) dews.push({ x: +(P.x + (j - 0.5) * 0.9).toFixed(2), y: +(P.y + 1.2 + j * 0.3).toFixed(2), z: P.z });
    });

    const xs = platforms.map((p) => p.x), ys = platforms.map((p) => p.y), zs = platforms.map((p) => p.z);
    return {
      num, name: NAMES[num - 1], zone: th.zone, night: th.night,
      platforms, budPlatforms, checkpoints, dews, byId,
      startId: 'P00', goalId: mainIds[mainIds.length - 1], mainIds, bonusIds,
      bounds: {
        minX: Math.min.apply(null, xs), maxX: Math.max.apply(null, xs),
        minY: Math.min.apply(null, ys), maxY: Math.max.apply(null, ys),
        minZ: Math.min.apply(null, zs), maxZ: Math.max.apply(null, zs),
      },
    };
  }

  const LEVELS = [];
  for (let n = 1; n <= 20; n++) LEVELS.push(makeLevel(n));

  window.LEVELS = LEVELS;
  window.getLevel = (n) => LEVELS[THREE.MathUtils.clamp(n - 1, 0, LEVELS.length - 1)];
  window.LEVEL_COUNT = LEVELS.length;
})();
