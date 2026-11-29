import * as THREE from 'three';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { createSignSprite } from '../utils/signSprite.js';

/**
 * 冒險者公會：起始村莊（VILLAGES 第一個）裡標記 guild: true 的建築。
 * - 玩家倒下後在公會門口醒來（respawnPoint）
 * - 屋頂上方的招牌（Sprite，不受霧影響）
 * 建築本體由建築系統產生（indestructible）。
 */
export class GuildSystem {
  constructor(scene) {
    const r = config.respawn;
    const village = config.villageModels.villages[0];
    const place = village.layout.find((p) => p.guild) ?? { x: village.x, z: village.z, rot: 0 };
    const rot = THREE.MathUtils.degToRad(place.rot ?? 0);
    this.villageName = village.name;
    this.position = new THREE.Vector3(place.x, heightAt(place.x, place.z), place.z);
    // 建築正面朝 +z（依 rot 旋轉）；醒來的位置在門前、面向外
    this.facing = rot;
    this.respawn = new THREE.Vector3(
      place.x + Math.sin(rot) * r.doorOffset,
      0,
      place.z + Math.cos(rot) * r.doorOffset,
    );
    this.respawn.y = heightAt(this.respawn.x, this.respawn.z);

    this.sign = this._createSign();
    // 招牌掛在正面門口上方（在屋頂前面，鏡頭從正面看得到）
    this.sign.position.set(
      place.x + Math.sin(rot) * r.signOffset,
      this.position.y + r.signHeight,
      place.z + Math.cos(rot) * r.signOffset,
    );
    scene.add(this.sign);
  }

  _createSign() {
    const sprite = createSignSprite('⚔ 冒險者公會');
    sprite.name = 'guild-sign';
    return sprite;
  }
}
