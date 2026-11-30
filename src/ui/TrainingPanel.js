/**
 * 訓練中的小面板（畫面下方中央）：第幾波、打倒幾隻、「結束訓練」按鈕。
 * 按鈕自己攔下指標事件，不會變成斬擊或開槍。只在數值改變時寫入 DOM。
 */
export class TrainingPanel {
  /** @param {() => void} onStop */
  constructor(onStop) {
    this.el = document.createElement('div');
    this.el.className = 'training-panel';
    this.el.innerHTML = '<span class="training-text"></span><button type="button">結束訓練</button>';
    document.body.appendChild(this.el);
    this.text = this.el.querySelector('.training-text');
    const btn = this.el.querySelector('button');
    for (const type of ['pointerdown', 'pointerup', 'pointermove']) btn.addEventListener(type, (e) => e.stopPropagation());
    btn.addEventListener('click', () => onStop());
    this._key = '';
  }

  /** @param {{active:boolean, wave:number, defeated:number}} s */
  update(s) {
    const key = s.active ? `${s.wave}|${s.defeated}` : '';
    if (key === this._key) return;
    this._key = key;
    this.el.classList.toggle('visible', s.active);
    if (s.active) this.text.textContent = `🤖 訓練中・第 ${s.wave} 波・打倒 ${s.defeated} 隻`;
  }
}
