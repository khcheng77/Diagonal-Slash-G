/**
 * 暫停按鈕（右上角）與暫停選單：繼續、音量／音樂音量／靜音、顯示 FPS、操作說明、重新開始。
 * 選單蓋在畫面上方並攔下所有指標事件，暫停時不會誤觸斬擊或搖桿。
 */
export class PauseMenu {
  /**
   * @param {object} handlers
   * @param {() => void} handlers.onPause
   * @param {() => void} handlers.onResume
   * @param {(settings: object) => void} handlers.onSettingsChange
   * @param {() => void} handlers.onRestart
   */
  constructor({ onPause, onResume, onSettingsChange, onRestart }) {
    this.handlers = { onPause, onResume, onSettingsChange, onRestart };
    this.isOpen = false;
    this.settings = null;
    this._confirmTimer = null;

    this.button = document.createElement('button');
    this.button.className = 'pause-btn';
    this.button.type = 'button';
    this.button.setAttribute('aria-label', '暫停');
    this.button.innerHTML = '<span></span><span></span>';
    this.button.addEventListener('click', () => this.handlers.onPause());
    document.body.appendChild(this.button);

    this.overlay = document.createElement('div');
    this.overlay.className = 'pause-overlay';
    this.overlay.innerHTML = `
      <div class="pause-panel" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <h2 id="pause-title">暫停</h2>
        <div class="pause-stats"></div>
        <button type="button" class="pause-primary" data-action="resume">繼續遊戲</button>

        <div class="pause-section">
          <label class="pause-row">
            <span>音量</span>
            <input type="range" min="0" max="100" step="1" data-setting="volume" />
            <span class="pause-value" data-value="volume"></span>
          </label>
          <label class="pause-row">
            <span>音樂</span>
            <input type="range" min="0" max="100" step="1" data-setting="musicVolume" />
            <span class="pause-value" data-value="musicVolume"></span>
          </label>
          <label class="pause-row pause-check">
            <input type="checkbox" data-setting="muted" /><span>靜音</span>
          </label>
          <label class="pause-row pause-check">
            <input type="checkbox" data-setting="showFps" /><span>顯示 FPS</span>
          </label>
        </div>

        <details class="pause-section pause-help">
          <summary>操作說明</summary>
          <p><b>桌機</b>：WASD／方向鍵移動；按住滑鼠左鍵快速拖過敵人斬擊；Esc 或 P 暫停。</p>
          <p><b>手機</b>：按住左下角的搖桿移動；畫面其他地方快速滑過敵人斬擊，兩手可同時操作。</p>
          <p>滑太慢不算斬擊；弓手的箭可以在空中斬落；Lv5 起可以斬斷建築。</p>
          <p>晨星城的城牆內沒有魔物，出城門才會遇到；右上角的箭頭在城裡指向市政府、在城外指向最近的城門。</p>
          <p><b>槍械</b>：在非法商店買。點擊／輕觸畫面上的目標開槍（拖曳仍是斬擊），衝鋒槍按住不放連發；右下角按鈕、數字鍵 1～5 或 Q／E 切換武器。</p>
          <p><b>核彈</b>：非法商店買一次無限使用，點擊地面落下；範圍內的魔物、樹、石頭、房屋都會消失（公共建築留著），坑洞留到重新載入。市民與警察會逃跑，沒逃掉的被炸死不算犯罪。</p>
          <p><b>車子</b>：走到車旁按「上車」或 F（搶車不算犯罪）。推搖桿的方向就是車子開的方向；坐在車上受傷只扣 1，撞到魔物和人會直接撞倒。</p>
          <p><b>訓練場</b>：晨風區東邊的圍欄，走進去就有打不完的哥布林機器人（不會痛、沒有經驗金幣），按「結束訓練」或走出去結束。</p>
          <p><b>懸賞</b>：走到市政府門口接懸賞，完成後回去領賞（金幣＋經驗）。</p>
          <p><b>魔物寶寶</b>：在非法商店買，會跟著你打魔物，一起戰鬥就會長大（頭上有愛心）。</p>
          <p>砍市民或警察會被<b>通緝</b>（最多 5 星），警察會追捕你；躲開警察的視線（出城更快）通緝就會降低。通緝中倒下會被逮捕並罰款。</p>
        </details>

        <button type="button" class="pause-danger" data-action="restart">重新開始（清除進度）</button>
        <p class="pause-note">進度會自動存在這台裝置的瀏覽器裡。</p>
      </div>
    `;
    document.body.appendChild(this.overlay);

    this.statsEl = this.overlay.querySelector('.pause-stats');
    this.restartBtn = this.overlay.querySelector('[data-action="restart"]');
    this.overlay.querySelector('[data-action="resume"]').addEventListener('click', () => this.handlers.onResume());
    this.restartBtn.addEventListener('click', () => this._restartClicked());
    // 點選單外的暗色區域也可以繼續
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.handlers.onResume();
    });

    for (const key of ['volume', 'musicVolume']) {
      const slider = this.overlay.querySelector(`[data-setting="${key}"]`);
      slider.addEventListener('input', () => this._change({ [key]: Number(slider.value) / 100 }));
    }
    for (const key of ['muted', 'showFps']) {
      const box = this.overlay.querySelector(`[data-setting="${key}"]`);
      box.addEventListener('change', () => this._change({ [key]: box.checked }));
    }
  }

  /** 套用設定到控制項（不觸發 onSettingsChange） */
  setSettings(settings) {
    this.settings = { ...settings };
    const q = (s) => this.overlay.querySelector(s);
    for (const key of ['volume', 'musicVolume']) {
      q(`[data-setting="${key}"]`).value = String(Math.round(settings[key] * 100));
      q(`[data-value="${key}"]`).textContent = `${Math.round(settings[key] * 100)}%`;
    }
    q('[data-setting="muted"]').checked = settings.muted;
    q('[data-setting="showFps"]').checked = settings.showFps;
  }

  _change(patch) {
    this.setSettings({ ...this.settings, ...patch });
    this.handlers.onSettingsChange(this.settings);
  }

  /** 重新開始需要按兩次，避免誤觸 */
  _restartClicked() {
    if (this._confirmTimer) {
      clearTimeout(this._confirmTimer);
      this._confirmTimer = null;
      this._resetRestartButton();
      this.handlers.onRestart();
      return;
    }
    this.restartBtn.classList.add('confirm');
    this.restartBtn.textContent = '確定要清除進度嗎？再按一次';
    this._confirmTimer = setTimeout(() => {
      this._confirmTimer = null;
      this._resetRestartButton();
    }, 3000);
  }

  _resetRestartButton() {
    this.restartBtn.classList.remove('confirm');
    this.restartBtn.textContent = '重新開始（清除進度）';
  }

  /** @param {{level:number, kills:number, playTime:number}} stats */
  open(stats) {
    this.isOpen = true;
    const min = Math.floor(stats.playTime / 60);
    const sec = Math.floor(stats.playTime % 60);
    this.statsEl.textContent = `Lv ${stats.level} ・ 擊殺 ${stats.kills} ・ 遊玩 ${min} 分 ${String(sec).padStart(2, '0')} 秒`;
    this.overlay.classList.add('open');
    this.button.classList.add('hidden');
    this.overlay.querySelector('[data-action="resume"]').focus({ preventScroll: true });
  }

  close() {
    this.isOpen = false;
    this.overlay.classList.remove('open');
    this.button.classList.remove('hidden');
    if (this._confirmTimer) {
      clearTimeout(this._confirmTimer);
      this._confirmTimer = null;
      this._resetRestartButton();
    }
  }
}
