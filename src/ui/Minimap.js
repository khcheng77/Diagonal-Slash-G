import { config } from '../config.js';
import { rivers, roads } from '../game/waterways.js';
import { ridges } from '../game/baseTerrain.js';
import { footprints } from '../game/villageTemplates.js';

/**
 * 小地圖：城牆（圓圈＋城門）、河流（藍）、道路（土黃）、房子（小方塊；目前所在的區比較亮，區名寫在下方）、
 * 市政府、非法商店（金色圓點）、教堂、區域魔王巢穴（紅色菱形；開戰中閃爍、擊敗後變灰）與玩家（朝向箭頭）。
 * 鏡頭方位固定（畫面上方 = 世界 -z），所以地圖不用旋轉：世界 x → 右、世界 z → 下。
 * 城市是靜態的，先畫在離屏 canvas（進出各區時重畫）；每 updateInterval 秒只重畫巢穴與玩家標記。
 * 不攔截指標事件（手機上蓋在斬擊區也不影響操作）。
 */
export class Minimap {
  constructor() {
    const m = config.minimap;
    this.villages = config.villageModels.villages;
    // 涵蓋整座城（城牆外再加 margin）的正方形世界範圍
    const c = config.city;
    this.cx = c.x;
    this.cz = c.z;
    this.span = (c.wallRadius + m.margin) * 2;

    this.el = document.createElement('canvas');
    this.el.className = 'minimap';
    document.body.appendChild(this.el);
    this.ctx = this.el.getContext('2d');
    this.base = document.createElement('canvas');
    this._timer = 0;
    this._current = undefined;
    this._px = -1;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** 依螢幕寬度決定大小，重畫靜態圖層 */
  resize() {
    const m = config.minimap;
    const css = window.innerWidth <= 640 ? m.mobileSize : m.size;
    const dpr = Math.min(window.devicePixelRatio || 1, config.render.maxPixelRatio);
    this.css = css;
    this.dpr = dpr;
    this.el.style.width = `${css}px`;
    this.el.style.height = `${css}px`;
    for (const c of [this.el, this.base]) {
      c.width = Math.round(css * dpr);
      c.height = Math.round(css * dpr);
    }
    this._drawBase(this._current ?? null);
    this._px = -1; // 下次 update 立即重畫
  }

  /** 世界座標 → 地圖 CSS px（超出範圍時貼在邊緣） */
  _toMap(x, z, inset = 0) {
    const s = this.css;
    const u = ((x - this.cx) / this.span + 0.5) * s;
    const v = ((z - this.cz) / this.span + 0.5) * s;
    return [Math.min(Math.max(u, inset), s - inset), Math.min(Math.max(v, inset), s - inset)];
  }

  _drawBase(currentVillage) {
    const m = config.minimap;
    const ctx = this.base.getContext('2d');
    const s = this.css;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = m.background;
    ctx.beginPath();
    ctx.roundRect(1, 1, s - 2, s - 2, 10);
    ctx.fill();
    ctx.strokeStyle = m.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 城牆內的底色、河流與道路（裁在圓角框內）
    ctx.save();
    ctx.clip();
    const city = config.city;
    const [wx, wy] = this._toMap(city.x, city.z);
    const wr = (city.wallRadius / this.span) * s;
    ctx.fillStyle = m.cityColor;
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const line = (pts, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const u = ((p.x - this.cx) / this.span + 0.5) * s;
        const v = ((p.z - this.cz) / this.span + 0.5) * s;
        if (i === 0) ctx.moveTo(u, v);
        else ctx.lineTo(u, v);
      });
      ctx.stroke();
    };
    // 山脊：沿稜線的半透明褐色帶（中間最寬＝最高）
    for (const r of ridges) {
      for (let i = 0; i < r.pts.length - 1; i += 2) {
        const h = Math.sin(Math.PI * r.s[i]) ** r.profilePower;
        line([r.pts[i], r.pts[Math.min(i + 3, r.pts.length - 1)]], Math.max(2, ((r.halfWidth * 1.1 * h) / this.span) * s), m.ridgeColor);
      }
    }
    for (const r of rivers) line(r.pts, Math.max(2, ((r.halfWidth * 2) / this.span) * s * 1.4), m.riverColor);
    for (const r of roads) line(r.pts, Math.max(1.2, s / 110), m.roadColor);
    ctx.restore();

    const font = Math.max(10, Math.round(s / 14));
    ctx.font = `bold ${font}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    // 教堂：小十字；地圖範圍外的貼在邊緣、半透明（看得出方向）
    ctx.fillStyle = m.chapelColor;
    for (const c of config.chapel.locations) {
      const k = Math.max(2.5, s / 50);
      const [u, v] = this._toMap(c.x, c.z, k + 2);
      const [ru, rv] = this._toMap(c.x, c.z, -1e6);
      ctx.globalAlpha = ru === u && rv === v ? 1 : 0.55;
      ctx.fillRect(u - k * 0.25, v - k, k * 0.5, k * 2);
      ctx.fillRect(u - k * 0.7, v - k * 0.45, k * 1.4, k * 0.5);
    }
    ctx.globalAlpha = 1;
    // 城牆（圓圈）與城門（缺口上的小方塊）
    ctx.beginPath();
    ctx.arc(wx, wy, wr, 0, Math.PI * 2);
    ctx.strokeStyle = m.stoneWallColor;
    ctx.lineWidth = Math.max(1.5, s / 70);
    ctx.stroke();
    ctx.fillStyle = m.gateColor;
    const gs = Math.max(2.5, s / 45);
    for (const deg of city.gates) {
      const a = (deg * Math.PI) / 180;
      ctx.fillRect(wx + Math.cos(a) * wr - gs / 2, wy + Math.sin(a) * wr - gs / 2, gs, gs);
    }
    // 房子：小方塊（至少 1.2px）；目前所在的區比較亮
    const k = s / this.span;
    for (const v of this.villages) {
      ctx.fillStyle = v.name === currentVillage ? m.currentVillageColor : m.villageColor;
      for (const p of v.layout) {
        const [fw, fl] = footprints[p.type] ?? [4, 4];
        const turned = p.rot === 90 || p.rot === 270;
        const w = Math.max(1.2, (turned ? fl : fw) * k);
        const h = Math.max(1.2, (turned ? fw : fl) * k);
        const [x, y] = this._toMap(p.x, p.z);
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
      }
    }
    // 市政府
    const [hx, hy] = this._toMap(city.hall.x, city.hall.z);
    const hs = Math.max(4, s / 26);
    ctx.fillStyle = m.hallColor;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(hx - hs / 2, hy - hs / 2, hs, hs);
    ctx.fill();
    ctx.stroke();
    // 訓練場：小圓圈
    const tr = config.training;
    const [ax, ay] = this._toMap(tr.x, tr.z);
    ctx.strokeStyle = m.arenaColor;
    ctx.lineWidth = Math.max(1.5, s / 90);
    ctx.beginPath();
    ctx.arc(ax, ay, Math.max(3, (tr.radius / this.span) * s), 0, Math.PI * 2);
    ctx.stroke();
    // 非法商店：金色圓點
    const sr = Math.max(2.2, s / 60);
    ctx.fillStyle = m.shopColor;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.lineWidth = 1;
    for (const shop of config.shop.locations) {
      const [x, y] = this._toMap(shop.x, shop.z);
      ctx.beginPath();
      ctx.arc(x, y, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // 目前所在的區名：寫在地圖上緣
    if (currentVillage) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillStyle = m.labelColor;
      ctx.textBaseline = 'top';
      ctx.strokeText(currentVillage, s / 2, 4);
      ctx.fillText(currentVillage, s / 2, 4);
    }
  }

  /** 巢穴：紅色菱形；開戰中閃爍放大、已擊敗（等待重生）變灰 */
  _drawLairs(lairs, state) {
    const m = config.minimap;
    const ctx = this.ctx;
    const base = Math.max(5, m.lairSize * (this.css / m.size));
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(20, 0, 0, 0.85)';
    lairs.forEach((l, i) => {
      const st = state[i];
      const [x, y] = this._toMap(l.x, l.z, 4);
      const r = st === 'E' ? base * 1.45 : base;
      ctx.fillStyle = st === 'd' ? m.lairDefeatedColor : st === 'E' || st === 'e' ? m.lairEngagedColor : m.lairColor;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (st === 'd') {
        // 打叉：已擊敗
        ctx.beginPath();
        ctx.moveTo(x - r * 0.45, y - r * 0.45);
        ctx.lineTo(x + r * 0.45, y + r * 0.45);
        ctx.moveTo(x + r * 0.45, y - r * 0.45);
        ctx.lineTo(x - r * 0.45, y + r * 0.45);
        ctx.stroke();
      }
    });
  }

  /**
   * @param {number} dt 實際經過秒數
   * @param {{x:number, z:number}} pos 玩家位置
   * @param {number} yaw 玩家朝向（atan2(dx, dz)）
   * @param {string|null} currentVillage 目前所在的村莊名稱
   * @param {{x:number, z:number, monster: object|null, respawnTimer: number}[]} lairs 區域魔王巢穴狀態
   */
  update(dt, pos, yaw, currentVillage, lairs = []) {
    if (currentVillage !== this._current) {
      this._current = currentVillage;
      this._drawBase(currentVillage);
      this._px = -1;
    }
    this._timer -= dt;
    if (this._timer > 0 && this._px >= 0) return;
    this._timer = config.minimap.updateInterval;
    this._blink = !this._blink;
    const [x, y] = this._toMap(pos.x, pos.z, 5);
    const lairState = lairs.map((l) => (l.respawnTimer > 0 ? 'd' : l.monster?.engaged ? (this._blink ? 'E' : 'e') : 'a')).join('');
    const key = `${Math.round(x * 4)},${Math.round(y * 4)},${Math.round(yaw * 8)},${lairState}`;
    if (key === this._px) return;
    this._px = key;

    const ctx = this.ctx;
    const s = this.css;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.el.width, this.el.height);
    ctx.drawImage(this.base, 0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._drawLairs(lairs, lairState);
    // 玩家：朝向箭頭（世界方向 (sin yaw, cos yaw) → 地圖 (x 右, z 下)）
    const size = Math.max(7, s / 14);
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(Math.cos(yaw), Math.sin(yaw)));
    ctx.fillStyle = config.minimap.playerColor;
    ctx.strokeStyle = 'rgba(10, 20, 30, 0.9)';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, size * 0.65);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.7, -size * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}
