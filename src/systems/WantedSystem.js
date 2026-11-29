import { config } from '../config.js';

/**
 * 通緝等級（0～maxStars 星）。
 * - crime(kind)：'hitCitizen'／'killCitizen'／'hitPolice'／'killPolice'；回傳星數是否增加
 * - update(dt, seen, inCity)：沒被警察看到時累積「躲藏時間」，滿 evadeTime 就降一星（城外更快）；
 *   回傳 'lost'（降了一星）、'cleared'（通緝解除）或 null
 * - bust()：被逮捕（通緝中倒下），回傳罰款並解除通緝
 * 不存檔：重新載入頁面通緝就解除。
 */
export class WantedSystem {
  constructor() {
    this.stars = 0;
    this.evade = 0; // 目前這一星已經躲了多久
    this.seen = false;
    this.flash = 0; // 星星增加時閃爍（秒）
  }

  get active() {
    return this.stars > 0;
  }

  /** 降一星需要的躲藏時間（秒） */
  get evadeNeeded() {
    const w = config.wanted;
    return w.evadeTime + w.evadeTimePerStar * Math.max(0, this.stars - 1);
  }

  crime(kind) {
    const w = config.wanted;
    const before = this.stars;
    if (kind === 'hitCitizen') this.stars = Math.max(this.stars, w.hitCitizen);
    else if (kind === 'killCitizen') this.stars = Math.max(this.stars + w.killCitizen, w.hitCitizen);
    else if (kind === 'hitPolice') this.stars = Math.max(this.stars, w.hitPolice);
    else if (kind === 'killPolice') this.stars = Math.max(this.stars + w.killPolice, w.hitPolice);
    this.stars = Math.min(this.stars, w.maxStars);
    this.evade = 0; // 犯案後重新計算躲藏時間
    if (this.stars > before) this.flash = w.flashTime;
    return this.stars > before;
  }

  update(dt, seen, inCity) {
    this.flash = Math.max(0, this.flash - dt);
    this.seen = seen;
    if (!this.active) return null;
    if (seen) {
      this.evade = 0;
      return null;
    }
    this.evade += dt * (inCity ? 1 : config.wanted.outsideFactor);
    if (this.evade < this.evadeNeeded) return null;
    this.evade = 0;
    this.stars--;
    return this.stars === 0 ? 'cleared' : 'lost';
  }

  /** 被逮捕：回傳罰款金額並解除通緝 */
  bust() {
    const fine = this.stars * config.wanted.finePerStar;
    this.clear();
    return fine;
  }

  clear() {
    this.stars = 0;
    this.evade = 0;
    this.flash = 0;
  }
}
