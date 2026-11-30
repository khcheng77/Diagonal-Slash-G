/**
 * 非法商店的選單：店名、手上的金幣、分頁（武器／同伴…）與商品列表。
 * 內容由 Game 組好傳進來（render(state)），選單只負責畫與回報點了哪個按鈕。
 * 開著時遊戲暫停（由 Game 控制），選單蓋住整個畫面並攔下指標事件。
 */
export class ShopMenu {
  /**
   * @param {object} handlers
   * @param {(id: string, action: string) => void} handlers.onBuy 點了某商品的某個按鈕
   * @param {(tab: string) => void} handlers.onTab 切換分頁
   * @param {() => void} handlers.onClose
   * @param {string} [closeLabel] 關閉按鈕的文字
   */
  constructor({ onBuy, onTab, onClose }, closeLabel = '離開商店') {
    this.handlers = { onBuy, onTab, onClose };
    this.isOpen = false;

    this.overlay = document.createElement('div');
    this.overlay.className = 'pause-overlay shop-overlay';
    this.overlay.innerHTML = `
      <div class="pause-panel shop-panel" role="dialog" aria-modal="true" aria-labelledby="shop-title">
        <h2 id="shop-title"></h2>
        <p class="shop-subtitle"></p>
        <div class="shop-gold"><i class="coin"></i><b></b></div>
        <div class="shop-tabs"></div>
        <div class="shop-list"></div>
        <button type="button" class="pause-primary" data-action="close"></button>
        <p class="pause-note"></p>
      </div>
    `;
    document.body.appendChild(this.overlay);
    this.titleEl = this.overlay.querySelector('#shop-title');
    this.subtitleEl = this.overlay.querySelector('.shop-subtitle');
    this.goldEl = this.overlay.querySelector('.shop-gold b');
    this.tabsEl = this.overlay.querySelector('.shop-tabs');
    this.list = this.overlay.querySelector('.shop-list');
    this.noteEl = this.overlay.querySelector('.pause-note');
    this.overlay.querySelector('[data-action="close"]').textContent = closeLabel;
    this.overlay.querySelector('[data-action="close"]').addEventListener('click', () => this.handlers.onClose());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.handlers.onClose();
    });
  }

  /**
   * @param {{title:string, subtitle:string, note:string, gold:number, tab:string, tabs:{key:string,label:string}[],
   *   items:{id:string, swatch?:string, icon?:string, name:string, badge?:string, role?:string, stat?:string,
   *   buttons:{action:string, label:string, disabled:boolean, cls?:string}[]}[]}} state
   *   name、badge、stat、按鈕的 label 可以含 HTML（由 Game 組，不含玩家輸入）
   */
  render(state) {
    this.titleEl.textContent = state.title;
    this.subtitleEl.textContent = state.subtitle ?? '';
    this.noteEl.textContent = state.note ?? '';
    this.goldEl.textContent = String(state.gold);
    this.tabsEl.replaceChildren(
      ...state.tabs.map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `shop-tab${t.key === state.tab ? ' active' : ''}`;
        b.textContent = t.label;
        b.addEventListener('click', () => this.handlers.onTab(t.key));
        return b;
      }),
    );
    this.list.replaceChildren(
      ...state.items.map((it) => {
        const row = document.createElement('div');
        row.className = 'shop-item';
        const lead = it.icon ? `<div class="shop-icon">${it.icon}</div>` : `<div class="shop-swatch" style="background:${it.swatch}"></div>`;
        row.innerHTML = `
          ${lead}
          <div class="shop-info">
            <div class="shop-name">${it.name}${it.badge ?? ''}</div>
            ${it.role ? `<div class="shop-role">${it.role}</div>` : ''}
            ${it.stat ? `<div class="shop-stat">${it.stat}</div>` : ''}
          </div>
        `;
        const box = document.createElement('div');
        box.className = 'shop-buttons';
        for (const btnDef of it.buttons) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `shop-buy${btnDef.cls ? ` ${btnDef.cls}` : ''}`;
          btn.innerHTML = btnDef.label;
          btn.disabled = btnDef.disabled;
          btn.addEventListener('click', () => this.handlers.onBuy(it.id, btnDef.action));
          box.appendChild(btn);
        }
        row.appendChild(box);
        return row;
      }),
    );
  }

  open(state) {
    this.isOpen = true;
    this.render(state);
    this.overlay.classList.add('open');
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.remove('open');
  }
}
