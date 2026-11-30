import { config } from '../config.js';

const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

/**
 * 市政府的懸賞任務。
 * - offers：公告欄上的懸賞（config.bounties.offers 張），接下後移到 active，空出的位置補一張新的
 * - active：進行中的懸賞（最多 maxActive 張），每打倒一隻魔物 onKill() 更新進度；完成後回市政府 claim() 領賞
 * 懸賞種類：
 * - hunt：打倒 N 隻某種魔物（target = 敵人種類，只出現目前等級遇得到的）
 * - elite：打倒 N 隻精英怪
 * - lair：打倒某一隻區域魔王（target = 巢穴的魔王種類）
 * 一張懸賞：{ id, kind, target, count, progress, gold, xp }（金幣、經驗在產生時依等級換算好）
 */
export class BountySystem {
  /** @param {import('./Progression.js').Progression} progression */
  constructor(progression) {
    this.progression = progression;
    this.offers = [];
    this.active = [];
    this._nextId = 1;
  }

  /** 懸賞的標題 */
  title(b) {
    if (b.kind === 'hunt') return `討伐${config.enemies[b.target].name} ×${b.count}`;
    if (b.kind === 'elite') return `討伐精英怪 ×${b.count}`;
    return `擊敗區域魔王「${config.areaBoss.types[b.target].name}」`;
  }

  /** 進度文字 */
  progressText(b) {
    if (this.done(b)) return '完成！回市政府領賞';
    return b.kind === 'lair' ? '尚未擊敗' : `${b.progress} / ${b.count}`;
  }

  done(b) {
    return b.progress >= b.count;
  }

  get completed() {
    return this.active.filter((b) => this.done(b));
  }

  /** 補滿公告欄 */
  fillOffers() {
    while (this.offers.length < config.bounties.offers) {
      const b = this._generate();
      if (!b) break;
      this.offers.push(b);
    }
  }

  /** 產生一張懸賞（精英、區域魔王不和公告欄、進行中的重複；討伐同一種魔物比較少重複） */
  _generate() {
    const B = config.bounties;
    const level = this.progression.level;
    const prog = this.progression;
    const taken = new Set([...this.offers, ...this.active].map((b) => `${b.kind}:${b.target}`));
    const options = [];
    for (const [type, e] of Object.entries(config.enemies)) {
      // 同一種魔物：已經有一張就降低權重（低等級只遇得到哥布林時，公告欄還是會補滿）
      if (e.minLevel <= level) options.push({ kind: 'hunt', target: type, w: B.weights.hunt * (taken.has(`hunt:${type}`) ? 0.15 : 1) });
    }
    if (level >= B.elite.minLevel && !taken.has('elite:any')) options.push({ kind: 'elite', target: 'any', w: B.weights.elite });
    if (level >= B.lair.minLevel) {
      for (const l of config.areaBoss.lairs) if (!taken.has(`lair:${l.type}`)) options.push({ kind: 'lair', target: l.type, w: B.weights.lair / config.areaBoss.lairs.length });
    }
    if (options.length === 0) return null;
    let r = Math.random() * options.reduce((s, o) => s + o.w, 0);
    const pick = options.find((o) => (r -= o.w) < 0) ?? options[0];
    const b = { id: this._nextId++, kind: pick.kind, target: pick.target, progress: 0 };
    if (pick.kind === 'hunt') {
      const h = B.hunt;
      const f = h.typeFactor[pick.target] ?? 1;
      b.count = Math.round(randInt(...h.count) + h.countPerLevel * (level - 1));
      b.gold = prog.bountyReward(h.goldPer * b.count * f);
      b.xp = prog.bountyReward(h.xpPer * b.count * f);
    } else if (pick.kind === 'elite') {
      b.count = randInt(...B.elite.count);
      b.gold = prog.bountyReward(B.elite.goldPer * b.count);
      b.xp = prog.bountyReward(B.elite.xpPer * b.count);
    } else {
      b.count = 1;
      b.gold = prog.bountyReward(B.lair.gold);
      b.xp = prog.bountyReward(B.lair.xp);
    }
    return b;
  }

  /** 接下一張懸賞；回傳是否成功 */
  accept(id) {
    if (this.active.length >= config.bounties.maxActive) return false;
    const i = this.offers.findIndex((b) => b.id === id);
    if (i < 0) return false;
    this.active.push(this.offers.splice(i, 1)[0]);
    this.fillOffers();
    return true;
  }

  /** 放棄進行中的懸賞（不會回到公告欄） */
  abandon(id) {
    this.active = this.active.filter((b) => b.id !== id);
    this.fillOffers();
  }

  /** 領賞：回傳那張懸賞（沒完成或找不到回傳 null） */
  claim(id) {
    const b = this.active.find((x) => x.id === id);
    if (!b || !this.done(b)) return null;
    this.active = this.active.filter((x) => x !== b);
    this.fillOffers();
    return b;
  }

  /** 有魔物被打倒：更新進度，回傳這次剛完成的懸賞 */
  onKill(monster) {
    const finished = [];
    for (const b of this.active) {
      if (this.done(b)) continue;
      const match =
        (b.kind === 'hunt' && !monster.isBoss && monster.type === b.target) ||
        (b.kind === 'elite' && monster.elite) ||
        (b.kind === 'lair' && monster.lair && monster.type === b.target);
      if (!match) continue;
      b.progress++;
      if (this.done(b)) finished.push(b);
    }
    return finished;
  }

  serialize() {
    return { offers: this.offers, active: this.active, nextId: this._nextId };
  }

  /** 讀檔：驗證每一張懸賞，不合法的丟掉 */
  restore(data) {
    const valid = (b) =>
      b &&
      Number.isFinite(b.id) &&
      Number.isFinite(b.count) &&
      Number.isFinite(b.progress) &&
      Number.isFinite(b.gold) &&
      Number.isFinite(b.xp) &&
      ((b.kind === 'hunt' && config.enemies[b.target]) || (b.kind === 'elite' && b.target === 'any') || (b.kind === 'lair' && config.areaBoss.types[b.target]));
    this.offers = Array.isArray(data?.offers) ? data.offers.filter(valid).slice(0, config.bounties.offers) : [];
    this.active = Array.isArray(data?.active) ? data.active.filter(valid).slice(0, config.bounties.maxActive) : [];
    const ids = [...this.offers, ...this.active].map((b) => b.id);
    this._nextId = Math.max(Number.isFinite(data?.nextId) ? data.nextId : 1, ...ids.map((i) => i + 1), 1);
    this.fillOffers();
  }
}
