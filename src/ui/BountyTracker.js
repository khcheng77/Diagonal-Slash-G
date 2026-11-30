/**
 * 進行中的懸賞（HUD 左側的小清單）：標題＋進度；完成的那張發光，提示回市政府領賞。
 * 只在內容改變時寫入 DOM；沒有進行中的懸賞就隱藏。不攔截指標事件。
 */
export class BountyTracker {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'bounty-tracker';
    document.body.appendChild(this.el);
    this._key = '';
  }

  /** @param {{title:string, progress:string, done:boolean}[]} rows */
  update(rows) {
    const key = rows.map((r) => `${r.title}|${r.progress}|${r.done}`).join(';');
    if (key === this._key) return;
    this._key = key;
    this.el.classList.toggle('visible', rows.length > 0);
    this.el.replaceChildren(
      ...rows.map((r) => {
        const row = document.createElement('div');
        row.className = `bounty-row${r.done ? ' done' : ''}`;
        const t = document.createElement('b');
        t.textContent = `📜 ${r.title}`;
        const p = document.createElement('span');
        p.textContent = r.progress;
        row.append(t, p);
        return row;
      }),
    );
  }
}
