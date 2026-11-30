/**
 * 上車／下車按鈕：走到車子旁邊才出現（「🚗 上車」），開車時變成「下車」。桌機也可以按 F。
 * 按鈕自己攔下指標事件，不會變成斬擊或開槍。
 */
export class CarButton {
  /** @param {() => void} onPress */
  constructor(onPress) {
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'car-button';
    document.body.appendChild(this.el);
    for (const type of ['pointerdown', 'pointerup', 'pointermove']) this.el.addEventListener(type, (e) => e.stopPropagation());
    this.el.addEventListener('click', () => onPress());
    window.addEventListener('keydown', (e) => {
      if (!e.repeat && e.code === 'KeyF') onPress();
    });
    this._state = '';
  }

  /** @param {'enter'|'exit'|null} mode */
  update(mode) {
    if (mode === this._state) return;
    this._state = mode;
    this.el.classList.toggle('visible', !!mode);
    this.el.textContent = mode === 'exit' ? '🚶 下車 (F)' : '🚗 上車 (F)';
    this.el.classList.toggle('exit', mode === 'exit');
  }
}
