import { config } from '../config.js';
import { smoothstep } from './baseTerrain.js';

/**
 * 核彈坑：純資料＋查詢（和地形高度一樣是決定性的函式）。
 * terrain.js 的 terrainHeight／heightAt 會加上 craterOffset，所以地形網格、角色、怪物、道路都跟著凹下去。
 * 坑洞一直留到重新載入頁面（不存檔）。
 *
 * 公共建築（不可破壞的建築）周圍保留原本的地面：protect() 登記它們的佔地，坑在那裡慢慢接回原本的高度，
 * 建築就站在一塊沒被炸掉的土台上，不會浮在空中。
 */

/** @type {{x:number, z:number, r:number, depth:number, rim:number}[]} */
export const craters = [];
/** @type {{minX:number, maxX:number, minZ:number, maxZ:number}[]} 公共建築的佔地 */
const protectedRects = [];

export function protect(rect) {
  protectedRects.push(rect);
}

export function addCrater(x, z, r) {
  const n = config.nuke;
  const c = { x, z, r, depth: r * n.depthRatio, rim: n.rimHeight };
  craters.push(c);
  return c;
}

/** 0 = 完全保留原本的地面（公共建築上），1 = 照坑的形狀 */
function protectMask(x, z) {
  const n = config.nuke;
  let m = 1;
  for (const p of protectedRects) {
    const dx = Math.max(p.minX - x, 0, x - p.maxX);
    const dz = Math.max(p.minZ - z, 0, z - p.maxZ);
    const d = Math.hypot(dx, dz);
    m = Math.min(m, smoothstep(n.protectMargin, n.protectMargin + n.protectFalloff, d));
  }
  return m;
}

/** 坑對地面高度的影響（公尺；坑裡是負的，坑緣微微隆起） */
export function craterOffset(x, z) {
  if (craters.length === 0) return 0;
  const rimW = config.nuke.rimWidth;
  let off = 0;
  for (const c of craters) {
    const d = Math.hypot(x - c.x, z - c.z);
    const outer = c.r * (1 + rimW);
    if (d >= outer) continue;
    if (d < c.r) {
      const u = d / c.r;
      off -= c.depth * (1 - u * u);
    } else {
      off += c.rim * Math.sin((Math.PI * (d - c.r)) / (outer - c.r));
    }
  }
  return off === 0 ? 0 : off * protectMask(x, z);
}

/** 燒焦程度（0..1）：地面顏色用 */
export function scorchAt(x, z) {
  let s = 0;
  for (const c of craters) {
    const d = Math.hypot(x - c.x, z - c.z);
    s = Math.max(s, 1 - smoothstep(c.r * 0.85, c.r * (1 + config.nuke.rimWidth), d));
  }
  return s === 0 ? 0 : s * protectMask(x, z);
}

/** 是否在某個坑裡（含坑緣）：植被不長、生成點等用 */
export function inCrater(x, z, margin = 0) {
  for (const c of craters) if (Math.hypot(x - c.x, z - c.z) < c.r * (1 + config.nuke.rimWidth) + margin) return true;
  return false;
}
