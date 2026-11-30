import * as THREE from 'three';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { createSignSprite } from '../utils/signSprite.js';

/**
 * 訓練場：走進圍欄（WallSystem 的一圈 uncuttable 木圍欄）就開始，哥布林機器人一波打完再來一波；
 * 機器人（monster.robot）不會傷人、沒有經驗金幣（EncounterDirector、Game.onKill、CombatSystem 各自略過）。
 * 「結束訓練」或走出圍欄就結束：清掉所有機器人；按結束後要先走出去才會再開始。
 *
 * - update(dt, player)：回傳 'start'／'stop'（那一刻），其他時候 null
 * - onRobotKilled()：Game.onKill 遇到機器人時呼叫（計數）
 */
export class TrainingSystem {
  /** @param {{scene: THREE.Scene, spawner: object, progression: object}} deps */
  constructor({ scene, spawner, progression }) {
    Object.assign(this, { scene, spawner, progression });
    const t = config.training;
    this.x = t.x;
    this.z = t.z;
    this.radius = t.radius;
    this.active = false;
    this.armed = true; // false：按了「結束訓練」，要先走出去
    this.wave = 0;
    this.defeated = 0;
    this._timer = 0;
    // 門口招牌
    const a = THREE.MathUtils.degToRad(t.gate);
    const sx = t.x + Math.cos(a) * (t.radius + t.signOffset);
    const sz = t.z + Math.sin(a) * (t.radius + t.signOffset);
    this.sign = createSignSprite('🤖 訓練場', { width: 3.6 });
    this.sign.name = 'training-sign';
    this.sign.position.set(sx, heightAt(sx, sz) + t.signHeight, sz);
    scene.add(this.sign);
  }

  get robots() {
    return this.spawner.monsters.filter((m) => m.robot && m.alive);
  }

  inside(pos) {
    return Math.hypot(pos.x - this.x, pos.z - this.z) < this.radius - 0.8;
  }

  update(dt, player) {
    const inside = this.inside(player.position) && !player.dead;
    if (!inside) this.armed = true;
    if (!this.active) {
      if (inside && this.armed) {
        this.active = true;
        this.wave = 0;
        this.defeated = 0;
        this._timer = 0.6;
        return 'start';
      }
      return null;
    }
    if (!inside) {
      this.stop();
      return 'stop';
    }
    if (this.robots.length === 0) {
      this._timer -= dt;
      if (this._timer <= 0) {
        this._spawnWave(player);
        this._timer = config.training.waveDelay;
      }
    }
    return null;
  }

  _spawnWave(player) {
    const t = config.training;
    this.wave++;
    const n = Math.min(t.firstWave + t.perWave * (this.wave - 1), t.maxWave);
    const hp = this.progression.difficulty().monsterHp * config.enemies.goblin.hpMultiplier * t.hpFactor;
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 8; tries++) {
        const a = Math.random() * Math.PI * 2;
        const r = this.radius * (t.spawnRing[0] + Math.random() * (t.spawnRing[1] - t.spawnRing[0]));
        const x = this.x + Math.cos(a) * r;
        const z = this.z + Math.sin(a) * r;
        if (Math.hypot(x - player.position.x, z - player.position.z) < t.minPlayerDistance) continue;
        this.spawner.spawnRobot(x, z, hp);
        break;
      }
    }
  }

  onRobotKilled() {
    if (this.active) this.defeated++;
  }

  /** 結束：清掉所有機器人 */
  stop(byButton = false) {
    this.active = false;
    if (byButton) this.armed = false;
    for (const m of this.spawner.monsters.filter((m) => m.robot)) this.spawner.remove(m);
  }
}
