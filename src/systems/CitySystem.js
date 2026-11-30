import * as THREE from 'three';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { createSignSprite } from '../utils/signSprite.js';

/**
 * 晨星城：城牆內的範圍、城門位置、市政府（招牌與門口）。
 * - inside(x, z)：是否在城牆內（城內沒有魔物）
 * - guide(pos)：指引箭頭的目標：城內指向市政府，城外指向最近的城門
 * - update(pos)：回傳 'enter'／'leave'（走進城／走出城的那一刻），其他時候 null
 * - atHallDoor(pos)：剛走到市政府門口（懸賞公告）的那一刻回傳 true；要先走出觸發區才會再觸發
 * 市政府本體由建築系統產生（不可破壞）。
 */
export class CitySystem {
  constructor(scene) {
    const c = config.city;
    this.name = c.name;
    this.cx = c.x;
    this.cz = c.z;
    this.radius = c.wallRadius;
    this.gates = c.gates.map((deg) => {
      const a = THREE.MathUtils.degToRad(deg);
      return { x: c.x + Math.cos(a) * c.wallRadius, z: c.z + Math.sin(a) * c.wallRadius };
    });

    const hall = c.hall;
    const rot = THREE.MathUtils.degToRad(hall.rot ?? 0);
    // 正面朝建築區域的 +z（依 rot 旋轉）
    this.hall = {
      x: hall.x,
      z: hall.z,
      door: { x: hall.x + Math.sin(rot) * c.hallSignOffset, z: hall.z + Math.cos(rot) * c.hallSignOffset },
      trigger: { x: hall.x + Math.sin(rot) * c.hallDoorOffset, z: hall.z + Math.cos(rot) * c.hallDoorOffset },
    };
    this._atDoor = false;
    this.sign = createSignSprite('🏛 市政府', { width: 4.2 });
    this.sign.name = 'city-hall-sign';
    this.sign.position.set(this.hall.door.x, heightAt(hall.x, hall.z) + c.hallSignHeight, this.hall.door.z);
    scene.add(this.sign);
    this._inside = null;
  }

  inside(x, z) {
    return Math.hypot(x - this.cx, z - this.cz) < this.radius;
  }

  /** 指引箭頭：{ label, dx, dz, distance } */
  guide(pos) {
    if (this.inside(pos.x, pos.z)) {
      const dx = this.hall.door.x - pos.x;
      const dz = this.hall.door.z - pos.z;
      return { label: '市政府', dx, dz, distance: Math.hypot(dx, dz) };
    }
    let best = null;
    for (const g of this.gates) {
      const dx = g.x - pos.x;
      const dz = g.z - pos.z;
      const distance = Math.hypot(dx, dz);
      if (!best || distance < best.distance) best = { label: `${this.name}城門`, dx, dz, distance };
    }
    return best;
  }

  atHallDoor(pos) {
    const t = this.hall.trigger;
    const now = Math.hypot(pos.x - t.x, pos.z - t.z) < config.city.hallTriggerRadius;
    const entered = now && !this._atDoor;
    this._atDoor = now;
    return entered;
  }

  /** 走進城／走出城的那一刻回傳 'enter'／'leave'（第一次呼叫只記錄狀態） */
  update(pos) {
    const now = this.inside(pos.x, pos.z);
    const prev = this._inside;
    this._inside = now;
    if (prev === null || prev === now) return null;
    return now ? 'enter' : 'leave';
  }
}
