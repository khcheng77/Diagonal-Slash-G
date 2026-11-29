// 晨星城的街屋配置：沿著城裡的街道兩側，用固定種子排出房子，再分成幾個「區」（聚落），
// 印出可以直接貼進 src/config.js（VILLAGES 的 @@CITY_DISTRICTS@@ 位置）的程式碼。
//
//   node scripts/plan-city.mjs > /tmp/districts.js
//
// 規則：房子正面朝向街道；房子之間至少留 3 公尺巷道；不壓到道路、橋、河岸斜坡（地面必須是 0）、
// 原本三個區的房子、商店、教堂（含回血光圈）、市政府廣場、出生點、城門口；全部在城牆內。
// 只讀 config 裡「不是規劃產生」的區（planned 不為真），所以重跑結果一樣。

import { config } from '../src/config.js';
import { roads, inWater, roadDistance, bridgeDeckAt } from '../src/game/waterways.js';
import { terrainHeight } from '../src/game/terrain.js';
import { footprints } from '../src/game/villageTemplates.js';

const SEED = 20261129;
const C = config.city;
const ROAD_HALF = config.waterways.road.width / 2;

// 房子的佔地（rot = 0 時：w 沿 x、l 沿 z；正面朝 +z）。屋頂、窗台會比牆多出一點，另外加 overhang
const SIZES = footprints;
const OVERHANG = 0.6;
const ALLEY = 3; // 房子之間的巷道
const SETBACK = 2.2; // 房子正面離路邊多遠
// 街屋的種類與權重（城裡多一點三層樓）
const PICKS = [
  ['tenement', 5],
  ['cityHouse', 4],
  ['townhouse', 3],
  ['cottage', 3],
  ['mansion', 2],
  ['brickHouse', 2],
  ['smallCottage', 2],
  ['longhouse', 1],
];
const SPACING = 1.5; // 沿街每隔幾公尺試放一次
// 只有這個比例的空位真的蓋房子，其他留成院子與空地（手機效能：每棟約 8–10k 個三角形）
const KEEP = 0.42;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const pick = () => {
  const total = PICKS.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [t, w] of PICKS) if ((r -= w) < 0) return t;
  return PICKS[0][0];
};

/** 佔地矩形（世界座標，已加 overhang） */
function rectOf(type, x, z, rot) {
  const [w, l] = SIZES[type];
  const turned = rot === 90 || rot === 270;
  const hx = (turned ? l : w) / 2 + OVERHANG;
  const hz = (turned ? w : l) / 2 + OVERHANG;
  return { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz };
}
const pad = (r, p) => ({ minX: r.minX - p, maxX: r.maxX + p, minZ: r.minZ - p, maxZ: r.maxZ + p });
const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

// ---------- 障礙 ----------

const taken = []; // 已有的房子（含巷道的一半）
const keepOut = []; // 不能蓋房子的矩形
const keepOutCircles = []; // 不能蓋房子的圓 { x, z, r }

const fixed = config.villageModels.villages.filter((v) => !v.planned);
for (const v of fixed) for (const p of v.layout) taken.push(pad(rectOf(p.type, p.x, p.z, p.rot ?? 0), ALLEY / 2));
for (const s of config.shop.locations) {
  taken.push(pad(rectOf('shop', s.x, s.z, s.rot ?? 0), ALLEY / 2));
  keepOutCircles.push({ x: s.x, z: s.z + 4, r: 6 }); // 門口
}
for (const c of config.chapel.locations) keepOutCircles.push({ x: c.x, z: c.z, r: config.chapel.healRadius + 3 });
const hall = C.hall;
const hallRect = rectOf('cityHall', hall.x, hall.z, hall.rot);
taken.push(pad(hallRect, ALLEY / 2));
keepOut.push({ minX: hallRect.minX - 8, maxX: hallRect.maxX + 8, minZ: hallRect.maxZ, maxZ: hallRect.maxZ + 16 }); // 市政府前的廣場
keepOutCircles.push({ x: 0, z: 0, r: 12 }); // 出生點
for (const g of C.gates) {
  const a = (g * Math.PI) / 180;
  keepOutCircles.push({ x: C.x + Math.cos(a) * C.wallRadius, z: C.z + Math.sin(a) * C.wallRadius, r: 28 }); // 城門口
}

function allowed(type, x, z, rot) {
  const r = rectOf(type, x, z, rot);
  const withAlley = pad(r, ALLEY / 2);
  if (taken.some((t) => overlaps(withAlley, t))) return false;
  if (keepOut.some((k) => overlaps(r, k))) return false;
  for (const c of keepOutCircles) {
    const nx = Math.max(r.minX, Math.min(c.x, r.maxX));
    const nz = Math.max(r.minZ, Math.min(c.z, r.maxZ));
    if (Math.hypot(nx - c.x, nz - c.z) < c.r) return false;
  }
  // 取樣整個佔地：在城牆內、地面是平的（不在河岸斜坡上）、不壓到道路與橋
  for (let u = 0; u <= 1.0001; u += 0.25) {
    for (let v = 0; v <= 1.0001; v += 0.25) {
      const px = r.minX + (r.maxX - r.minX) * u;
      const pz = r.minZ + (r.maxZ - r.minZ) * v;
      if (Math.hypot(px - C.x, pz - C.z) > C.wallRadius - 12) return false;
      if (Math.abs(terrainHeight(px, pz)) > 0.02) return false;
      if (inWater(px, pz, 3)) return false;
      if (bridgeDeckAt(px, pz, 2) !== null) return false;
      if (roadDistance(px, pz) < ROAD_HALF + 0.8) return false;
    }
  }
  return true;
}

// ---------- 沿街放房子 ----------

const ROTS = [
  [0, 0, 1],
  [90, 1, 0],
  [180, 0, -1],
  [270, -1, 0],
];
const placedList = [];
for (const road of roads) {
  const pts = road.pts;
  for (const side of [-1, 1]) {
    let lastS = -Infinity;
    let s = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      s += len;
      if (s - lastS < SPACING) continue;
      const tx = (b.x - a.x) / len;
      const tz = (b.z - a.z) / len;
      const nx = -tz * side; // 從道路指向房子
      const nz = tx * side;
      // 正面朝向道路：選和 (-nx, -nz) 最接近的方向
      let best = ROTS[0];
      for (const r of ROTS) if (r[1] * -nx + r[2] * -nz > best[1] * -nx + best[2] * -nz) best = r;
      const rot = best[0];
      const type = pick();
      const [w, l] = SIZES[type];
      const depth = (rot === 90 || rot === 270 ? w : l) / 2 + OVERHANG;
      // 房子中心：路中心 → 路邊 → 退縮 → 半個深度（斜的街道上，深度依房子正面的軸放大）
      const facing = Math.max(Math.abs(nx), Math.abs(nz));
      const off = ROAD_HALF + SETBACK + depth / facing;
      const x = Math.round((b.x + nx * off) * 2) / 2;
      const z = Math.round((b.z + nz * off) * 2) / 2;
      if (!allowed(type, x, z, rot)) continue;
      if (rand() > KEEP) {
        lastS = s + 6; // 空地
        continue;
      }
      taken.push(pad(rectOf(type, x, z, rot), ALLEY / 2));
      placedList.push({ type, x, z, rot, road: road.name });
      lastS = s + (rot === 90 || rot === 270 ? l : w) / 2;
    }
  }
}

// ---------- 分區（k-means，固定初始點） ----------

const K = Math.max(1, Math.round(placedList.length / 12));
let centers = [];
// 最遠點初始化：從離城中心最遠的房子開始
centers.push({ ...placedList.reduce((m, p) => (Math.hypot(p.x - C.x, p.z - C.z) > Math.hypot(m.x - C.x, m.z - C.z) ? p : m)) });
while (centers.length < K) {
  let far = null;
  let farD = -1;
  for (const p of placedList) {
    const d = Math.min(...centers.map((c) => Math.hypot(p.x - c.x, p.z - c.z)));
    if (d > farD) {
      farD = d;
      far = p;
    }
  }
  centers.push({ x: far.x, z: far.z });
}
let assign = [];
for (let iter = 0; iter < 40; iter++) {
  assign = placedList.map((p) => {
    let bi = 0;
    for (let i = 1; i < centers.length; i++) if (Math.hypot(p.x - centers[i].x, p.z - centers[i].z) < Math.hypot(p.x - centers[bi].x, p.z - centers[bi].z)) bi = i;
    return bi;
  });
  centers = centers.map((c, i) => {
    const mine = placedList.filter((_, j) => assign[j] === i);
    if (!mine.length) return c;
    return { x: mine.reduce((s, p) => s + p.x, 0) / mine.length, z: mine.reduce((s, p) => s + p.z, 0) / mine.length };
  });
}

// 區名：依相對城中心的方位
function nameOf(c) {
  const dx = c.x - C.x;
  const dz = c.z - C.z;
  const d = Math.hypot(dx, dz);
  if (d < 60) return '中央';
  const a = ((Math.atan2(dz, dx) * 180) / Math.PI + 360) % 360;
  const dirs = ['東', '東南', '南', '西南', '西', '西北', '北', '東北'];
  return dirs[Math.round(a / 45) % 8];
}
const used = new Map();
const districts = centers
  .map((c, i) => {
    const list = placedList.filter((_, j) => assign[j] === i);
    const radius = Math.ceil(Math.max(...list.map((p) => Math.hypot(p.x - c.x, p.z - c.z))) + 8);
    return { x: Math.round(c.x), z: Math.round(c.z), radius, list };
  })
  .filter((d) => d.list.length)
  .sort((a, b) => a.z - b.z || a.x - b.x);
// 區名（依上面的排序：由北到南）；數量對不上時改用方位自動命名
const NAMES = ['北門東坊', '北門西坊', '北門坊', '環路坊', '河谷北坊', '松林西坊', '市政坊', '大道西坊', '大道東坊', '河谷南坊', '西河畔坊', '河畔坊', '東門坊', '晨風西坊'];
for (const [i, d] of districts.entries()) {
  if (NAMES.length === districts.length) {
    d.name = NAMES[i];
    continue;
  }
  const base = nameOf(d);
  const n = (used.get(base) ?? 0) + 1;
  used.set(base, n);
  d.name = `${base}${n > 1 ? '二三四五六'[n - 2] : ''}街區`;
}

console.error(`共 ${placedList.length} 棟，分成 ${districts.length} 區`);
for (const d of districts) console.error(`  ${d.name} (${d.x}, ${d.z}) r=${d.radius} ×${d.list.length}`);

const lines = [];
for (const d of districts) {
  lines.push('  {');
  lines.push(`    name: '${d.name}',`);
  lines.push(`    x: ${d.x},`);
  lines.push(`    z: ${d.z},`);
  lines.push(`    radius: ${d.radius},`);
  lines.push('    planned: true,');
  lines.push('    layout: placed([');
  for (const p of d.list) lines.push(`      ['${p.type}', ${p.x}, ${p.z}, ${p.rot}],`);
  lines.push('    ]),');
  lines.push('  },');
}
console.log(lines.join('\n'));
