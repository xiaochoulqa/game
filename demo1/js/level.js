/* 浮岛花园关卡布局：三段主题区域，坐标 y 为平台顶面高度 */
(function () {
  'use strict';

  const platforms = [
    // 晨露草甸
    { id: 'P00', x: 0, y: 0.0, z: 3, r: 3.8, zone: 0, kind: 'start' },
    { id: 'P01', x: 0, y: 0.3, z: -3.6, r: 2.2, zone: 0, kind: 'normal' },
    { id: 'P02', x: -2.3, y: 0.9, z: -8.8, r: 1.9, zone: 0, kind: 'bud' },
    { id: 'P03', x: 1.6, y: 1.6, z: -13.8, r: 1.9, zone: 0, kind: 'normal' },
    { id: 'P04', x: 0, y: 2.2, z: -19.0, r: 2.7, zone: 0, kind: 'checkpoint', bud: true },
    { id: 'P05', x: -3.1, y: 2.7, z: -24.2, r: 1.7, zone: 0, kind: 'normal' },
    { id: 'P06', x: 0.2, y: 3.2, z: -29.0, r: 1.8, zone: 0, kind: 'bud' },
    { id: 'P07', x: 3.2, y: 3.6, z: -34.0, r: 2.3, zone: 0, kind: 'spring' },
    { id: 'P01b', x: -5.4, y: 1.4, z: -12.0, r: 1.5, zone: 0, kind: 'bonus' },
    { id: 'P05b', x: 3.8, y: 3.0, z: -24.2, r: 1.4, zone: 0, kind: 'bonus' },

    // 风铃云桥
    { id: 'P08', x: 2.0, y: 7.4, z: -40.5, r: 2.7, zone: 1, kind: 'checkpoint' },
    { id: 'P09', x: -1.4, y: 7.7, z: -46.2, r: 1.7, zone: 1, kind: 'bud' },
    { id: 'P10', x: -3.6, y: 8.1, z: -51.8, r: 1.7, zone: 1, kind: 'moving', move: { axis: 'x', amp: 1.5, speed: 1.0, phase: 0 } },
    { id: 'P11', x: 0.4, y: 8.4, z: -57.2, r: 1.9, zone: 1, kind: 'bud' },
    { id: 'P12', x: 3.6, y: 8.8, z: -62.8, r: 1.7, zone: 1, kind: 'moving', move: { axis: 'z', amp: 1.4, speed: 1.1, phase: 1.2 } },
    { id: 'P13', x: 1.0, y: 9.1, z: -68.2, r: 2.2, zone: 1, kind: 'spring' },
    { id: 'P11b', x: -5.6, y: 8.7, z: -56.2, r: 1.5, zone: 1, kind: 'bonus' },

    // 星夜树冠
    { id: 'P14', x: -1.8, y: 12.6, z: -73.5, r: 2.7, zone: 2, kind: 'checkpoint', bud: true },
    { id: 'P15', x: -4.8, y: 13.1, z: -79.2, r: 1.7, zone: 2, kind: 'bud' },
    { id: 'P16', x: -1.2, y: 13.5, z: -84.2, r: 1.7, zone: 2, kind: 'moving', move: { axis: 'x', amp: 1.7, speed: 1.05, phase: 2.1 } },
    { id: 'P17', x: 2.8, y: 13.9, z: -89.6, r: 1.8, zone: 2, kind: 'bud' },
    { id: 'P18', x: 4.6, y: 14.3, z: -95.0, r: 1.5, zone: 2, kind: 'normal' },
    { id: 'P19', x: 1.0, y: 14.7, z: -100.4, r: 2.2, zone: 2, kind: 'spring' },
    { id: 'P20', x: -1.4, y: 18.0, z: -106.2, r: 3.8, zone: 2, kind: 'summit' },
    { id: 'P17b', x: -6.4, y: 14.4, z: -92.0, r: 1.5, zone: 2, kind: 'bonus' },
  ];

  const budPlatforms = ['P02', 'P04', 'P06', 'P09', 'P11', 'P14', 'P15', 'P17'];
  const checkpoints = ['P00', 'P04', 'P08', 'P14'];

  // 沿路径生成星露弧线
  const dewPairs = [
    ['P00', 'P01', 2, 1.4], ['P01', 'P02', 2, 1.3], ['P02', 'P03', 3, 1.8],
    ['P03', 'P04', 2, 1.4], ['P04', 'P05', 2, 1.5], ['P05', 'P06', 3, 1.9],
    ['P06', 'P07', 2, 1.5], ['P07', 'P08', 4, 3.0],
    ['P08', 'P09', 2, 1.4], ['P09', 'P10', 2, 1.5], ['P10', 'P11', 3, 1.9],
    ['P11', 'P12', 2, 1.5], ['P12', 'P13', 2, 1.5], ['P13', 'P14', 4, 3.0],
    ['P14', 'P15', 2, 1.4], ['P15', 'P16', 2, 1.5], ['P16', 'P17', 3, 1.8],
    ['P17', 'P18', 2, 1.4], ['P18', 'P19', 2, 1.5], ['P19', 'P20', 4, 3.0],
  ];

  const byId = {};
  platforms.forEach((p) => { byId[p.id] = p; });
  const dews = [];
  dewPairs.forEach(([a, b, n, lift]) => {
    const A = byId[a], B = byId[b];
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / (n + 1);
      dews.push({
        x: A.x + (B.x - A.x) * t,
        y: Math.max(A.y, B.y) + 0.95 + Math.sin(t * Math.PI) * lift,
        z: A.z + (B.z - A.z) * t,
      });
    }
  });
  // 支线星露
  [['P01b', 2], ['P05b', 2], ['P11b', 2], ['P17b', 2]].forEach(([id, n]) => {
    const P = byId[id];
    for (let i = 0; i < n; i++) {
      dews.push({ x: P.x + (i - 0.5) * 1.1, y: P.y + 1.2 + i * 0.35, z: P.z });
    }
  });

  window.LEVEL = { platforms, budPlatforms, checkpoints, dews, byId };
})();
