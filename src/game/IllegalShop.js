import { config } from '../config.js';

/** 每樣商品在每間店的價格浮動（-1..1），固定種子：同一間店同一樣東西永遠一樣 */
function jitter(shopId, key) {
  let h = (2166136261 ^ (shopId * 374761393)) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296 * 2 - 1;
}

const coin = (n) => `<i class="coin"></i> ${n}`;

/**
 * 非法商店：每間店（config.shop.locations）價格都不一樣（priceFactor × 每樣商品的浮動），
 * 分頁賣武器（槍、子彈）與同伴（雇用、升級、復活）。
 * 選單畫面是 ui/ShopMenu.js；這裡組商品列表、算價格、處理購買。
 */
export class IllegalShop {
  /**
   * @param {object} deps
   * @param {import('../ui/ShopMenu.js').ShopMenu} deps.menu
   * @param {import('../systems/Economy.js').Economy} deps.economy
   * @param {import('../systems/WeaponSystem.js').WeaponSystem} deps.weapons
   * @param {import('../systems/CompanionSystem.js').CompanionSystem} deps.companions
   * @param {(kind:string, level:number) => string} deps.describeCompanion
   * @param {(key:string) => string} deps.describeWeapon
   * @param {{sfx: object, banner: object, save: () => void}} deps.feedback
   */
  constructor({ menu, economy, weapons, companions, describeCompanion, describeWeapon, feedback }) {
    Object.assign(this, { menu, economy, weapons, companions, describeCompanion, describeWeapon, feedback });
    this.shop = null;
    this.tab = 'weapons';
  }

  /** 這間店的價格：基本價 × 店家倍率 × 這樣商品的浮動，取到 5 的倍數 */
  price(base, key, shop = this.shop) {
    const f = shop.priceFactor * (1 + config.shop.priceJitter * jitter(shop.id, key));
    return Math.max(5, Math.round((base * f) / 5) * 5);
  }

  open(shop) {
    this.shop = shop;
    this.menu.open(this.state());
  }

  setTab(tab) {
    this.tab = tab;
    this.refresh();
  }

  refresh() {
    if (this.menu.isOpen) this.menu.render(this.state());
  }

  state() {
    const shop = this.shop;
    const pct = Math.round((shop.priceFactor - 1) * 100);
    const subtitle = pct === 0 ? '價格：一般行情（每樣東西還是會有點不同）' : `價格：比行情${pct < 0 ? '便宜' : '貴'} ${Math.abs(pct)}%（每樣東西還是會有點不同）`;
    const items = this.tab === 'weapons' ? this._weaponItems() : this._companionItems();
    return {
      title: `🏴 ${shop.name}`,
      subtitle,
      note: this.tab === 'weapons' ? '點擊／輕觸畫面上的目標開槍；右下角按鈕或數字鍵切換武器。打到市民或警察會被通緝。' : '同伴會自動跟著你戰鬥；攻擊力隨你的斬擊傷害成長。',
      gold: this.economy.gold,
      tab: this.tab,
      tabs: [
        { key: 'weapons', label: '🔫 武器' },
        { key: 'companions', label: '⚔ 同伴' },
      ],
      items,
    };
  }

  _weaponItems() {
    const gold = this.economy.gold;
    return config.weapons.order
      .filter((k) => k !== 'sword')
      .map((key) => {
        const d = config.weapons.types[key];
        const owned = this.weapons.owns(key);
        const buttons = [];
        if (!owned) {
          const p = this.price(d.price, key);
          buttons.push({ action: 'buy', label: `購買<br>${coin(p)}`, disabled: gold < p });
        } else {
          const p = this.price(d.ammoPrice, `${key}-ammo`);
          buttons.push({ action: 'ammo', label: `子彈 +${d.ammoPack}<br>${coin(p)}`, disabled: gold < p });
        }
        return {
          id: key,
          icon: d.icon,
          name: d.name,
          badge: `<span class="shop-level">${owned ? `持有・${this.weapons.ammo(key)} 發` : '未持有'}</span>`,
          role: d.desc,
          stat: this.describeWeapon(key),
          buttons,
        };
      });
  }

  _companionItems() {
    const gold = this.economy.gold;
    const max = config.companions.maxLevel;
    const c = this.companions;
    return Object.keys(config.companions.types).map((kind) => {
      const def = config.companions.types[kind];
      const level = c.levelOf(kind);
      const downed = c.isDowned(kind);
      const info = this.describeCompanion(kind, Math.max(1, level));
      const next = level > 0 && level < max ? `<br>升級後：${this.describeCompanion(kind, level + 1)}` : '';
      let button;
      if (downed) {
        const p = this.price(c.revivePriceOf(kind), `${kind}-revive`);
        button = { action: 'revive', label: `復活<br>${coin(p)}`, disabled: gold < p, cls: 'revive' };
      } else if (c.priceOf(kind) == null) {
        button = { action: 'none', label: '滿級', disabled: true };
      } else {
        const p = this.price(c.priceOf(kind), `${kind}-${level}`);
        button = { action: 'hire', label: `${level === 0 ? '雇用' : '升級'}<br>${coin(p)}`, disabled: gold < p };
      }
      return {
        id: kind,
        swatch: def.color,
        name: def.name,
        badge: `<span class="shop-level">${level === 0 ? '未雇用' : `Lv ${level}${level >= max ? '（滿級）' : ''}`}</span>${downed ? '<span class="shop-downed">倒下</span>' : ''}`,
        role: def.role,
        stat: info + next,
        buttons: [button],
      };
    });
  }

  /** 選單按鈕 */
  buy(id, action) {
    const { sfx, banner, save } = this.feedback;
    const pay = (p) => {
      if (this.economy.spend(p)) return true;
      sfx.play('denied');
      return false;
    };
    if (this.tab === 'weapons') {
      const d = config.weapons.types[id];
      if (action === 'buy') {
        if (!pay(this.price(d.price, id))) return;
        this.weapons.give(id);
        banner.show(`買到了${d.name}！`, ['點擊畫面上的目標開槍', '右下角按鈕切換武器']);
      } else if (action === 'ammo') {
        if (!pay(this.price(d.ammoPrice, `${id}-ammo`))) return;
        this.weapons.addAmmo(id, d.ammoPack);
      }
    } else {
      const c = this.companions;
      const name = config.companions.types[id].name;
      if (action === 'revive') {
        if (!pay(this.price(c.revivePriceOf(id), `${id}-revive`))) return;
        c.revive(id);
        sfx.play('revive');
        banner.show(`${name} 復活了！`);
        save();
        this.refresh();
        return;
      }
      if (action !== 'hire' || c.priceOf(id) == null) return;
      if (!pay(this.price(c.priceOf(id), `${id}-${c.levelOf(id)}`))) return;
      const level = c.hireOrUpgrade(id);
      banner.show(level === 1 ? `${name} 加入隊伍！` : `${name} 升到 Lv ${level}`);
    }
    sfx.play('buy');
    save();
    this.refresh();
  }
}
