import { config } from '../config.js';
import { inJoystick } from './VirtualJoystick.js';

/**
 * 開槍輸入：和斬擊共用同一塊畫面（滑鼠左鍵／手機上搖桿以外的地方），用「點擊」和「拖曳」區分。
 * - 點擊（tap）：按下到放開移動不超過 tapMaxMove px（而且不超過 tapMaxTime 秒，上限很寬）→ 一次開槍（放開的位置）
 * - 按住不動（hold）：超過 autoHoldDelay 秒還沒移動 → 連發武器持續開火（跟著指標位置）
 * 拖曳超過 tapMaxMove 就是斬擊，不會開槍。以 pointerId 追蹤，不影響移動搖桿。
 */
export class GunInput {
  constructor(surface) {
    this.pointers = new Map(); // pointerId -> { x0, y0, x, y, t0, moved }
    this._taps = [];
    surface.addEventListener('pointerdown', (e) => this._onDown(e));
    surface.addEventListener('pointermove', (e) => this._onMove(e));
    surface.addEventListener('pointerup', (e) => this._onUp(e, true));
    surface.addEventListener('pointercancel', (e) => this._onUp(e, false));
  }

  _accepts(e) {
    if (e.pointerType === 'mouse') return e.button === 0;
    return !inJoystick(e);
  }

  _onDown(e) {
    if (!this._accepts(e) || this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: e.timeStamp / 1000, moved: 0 });
  }

  _onMove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(p.x - p.x0, p.y - p.y0));
  }

  _onUp(e, fire) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    const w = config.weapons;
    if (fire && !p.holding && e.timeStamp / 1000 - p.t0 <= w.tapMaxTime && p.moved <= w.tapMaxMove) this._taps.push({ x: p.x, y: p.y });
  }

  /** 取出並清空這一幀的點擊 */
  consumeTaps() {
    const out = this._taps;
    this._taps = [];
    return out;
  }

  /**
   * 正在按住不動的指標（連發用）；回傳後標記為 holding，放開時就不會再算一次點擊
   * @param {number} now 秒（performance.now() / 1000，和事件時間戳同一個時間軸）
   */
  held(now) {
    const w = config.weapons;
    const out = [];
    for (const p of this.pointers.values()) {
      if (p.moved > w.tapMaxMove || now - p.t0 < w.autoHoldDelay) continue;
      p.holding = true;
      out.push(p);
    }
    return out;
  }

  clear() {
    this.pointers.clear();
    this._taps = [];
  }
}
