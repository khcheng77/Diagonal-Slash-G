import { config } from '../config.js';

const coin = (n) => `<i class="coin"></i> ${n}`;

/**
 * 市政府的懸賞公告（選單沿用 ui/ShopMenu.js）：
 * 進行中的懸賞在上面（完成的可以領賞、沒完成的可以放棄），下面是公告欄上可以接的懸賞。
 */
export class BountyBoard {
  /**
   * @param {object} deps
   * @param {import('../ui/ShopMenu.js').ShopMenu} deps.menu
   * @param {import('../systems/BountySystem.js').BountySystem} deps.bounties
   * @param {import('../systems/Economy.js').Economy} deps.economy
   * @param {(bounty: object) => void} deps.onClaim 領賞（Game：加金幣與經驗、橫幅、存檔）
   * @param {{sfx: object, save: () => void}} deps.feedback
   */
  constructor({ menu, bounties, economy, onClaim, feedback }) {
    Object.assign(this, { menu, bounties, economy, onClaim, feedback });
  }

  open() {
    this.bounties.fillOffers(); // 等級變高後才解鎖的懸賞
    this.menu.open(this.state());
  }

  refresh() {
    if (this.menu.isOpen) this.menu.render(this.state());
  }

  state() {
    const b = this.bounties;
    const full = b.active.length >= config.bounties.maxActive;
    const reward = (x) => `獎賞 ${coin(x.gold)}、經驗 ${x.xp}`;
    const items = [
      ...b.active.map((x) => ({
        id: String(x.id),
        icon: b.done(x) ? '✅' : '📜',
        name: b.title(x),
        badge: `<span class="shop-level">${b.done(x) ? '已完成' : '進行中'}</span>`,
        role: b.progressText(x),
        stat: reward(x),
        buttons: b.done(x) ? [{ action: 'claim', label: '領賞', disabled: false }] : [{ action: 'abandon', label: '放棄', disabled: false, cls: 'abandon' }],
      })),
      ...b.offers.map((x) => ({
        id: String(x.id),
        icon: '📌',
        name: b.title(x),
        badge: '<span class="shop-level">公告</span>',
        stat: reward(x),
        buttons: [{ action: 'accept', label: full ? '接滿了' : '接下', disabled: full }],
      })),
    ];
    return {
      title: '🏛 市政府・懸賞公告',
      subtitle: `進行中 ${b.active.length} / ${config.bounties.maxActive}（完成後回這裡領賞）`,
      note: '打倒魔物的方式不限：斬擊、槍、同伴、魔物寶寶都算。獎賞隨你的等級提高。',
      gold: this.economy.gold,
      tab: '',
      tabs: [],
      items,
    };
  }

  /** 選單按鈕 */
  act(id, action) {
    const { sfx, save } = this.feedback;
    const n = Number(id);
    if (action === 'accept') {
      if (!this.bounties.accept(n)) return sfx.play('denied');
      sfx.play('equip');
    } else if (action === 'abandon') {
      this.bounties.abandon(n);
      sfx.play('dull');
    } else if (action === 'claim') {
      const bounty = this.bounties.claim(n);
      if (!bounty) return;
      this.onClaim(bounty);
    }
    save();
    this.refresh();
  }
}
