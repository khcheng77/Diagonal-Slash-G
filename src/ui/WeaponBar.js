import { config } from '../config.js';

/**
 * 右下角的武器按鈕：顯示目前的武器與子彈數，點一下換到下一把擁有的武器。
 * 桌機也可以用數字鍵 1～5（依 weapons.order）或 Q／E 切換。
 * 只有劍的時候不顯示。按鈕自己攔下指標事件，不會變成斬擊或開槍。
 */
export class WeaponBar {
  /**
   * @param {{onCycle: (dir: number) => void, onSelect: (key: string) => void}} handlers
   */
  constructor({ onCycle, onSelect }) {
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'weapon-bar';
    this.el.innerHTML = '<span class="weapon-icon"></span><span class="weapon-text"><b class="weapon-name"></b><em class="weapon-ammo"></em></span><span class="weapon-hint">切換</span>';
    document.body.appendChild(this.el);
    this.icon = this.el.querySelector('.weapon-icon');
    this.name = this.el.querySelector('.weapon-name');
    this.ammo = this.el.querySelector('.weapon-ammo');
    this._key = '';
    for (const type of ['pointerdown', 'pointerup', 'pointermove']) this.el.addEventListener(type, (e) => e.stopPropagation());
    this.el.addEventListener('click', () => onCycle(1));
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      const order = config.weapons.order;
      const n = Number(e.key);
      if (n >= 1 && n <= order.length) onSelect(order[n - 1]);
      else if (e.key === 'q' || e.key === 'Q') onCycle(-1);
      else if (e.key === 'e' || e.key === 'E') onCycle(1);
    });
  }

  /** @param {{current: string, ammo: number, ownsGun: boolean}} s */
  update(s) {
    const key = `${s.current}|${s.ammo}|${s.ownsGun}`;
    if (key === this._key) return;
    this._key = key;
    this.el.classList.toggle('visible', s.ownsGun);
    const def = config.weapons.types[s.current];
    this.icon.textContent = def.icon;
    this.name.textContent = def.name;
    this.ammo.textContent = s.current === 'sword' ? '斬擊' : s.ammo === Infinity ? '無限' : `${s.ammo} 發`;
    this.el.classList.toggle('empty', s.current !== 'sword' && s.ammo <= 0);
  }
}
