import * as THREE from 'three';
import { config } from '../config.js';
import { crossesWater } from '../game/waterways.js';
import { Pet } from '../entities/Pet.js';

const _n = new THREE.Vector3();

/**
 * 魔物寶寶：持有的種類與成長值、目前帶出門的那一隻（最多一隻，手機效能）。
 *
 * AI：以玩家為中心 aggroRange 內最近的魔物（不打市民和警察；不隔著河或城牆）→ 走過去攻擊；
 * 沒有目標就跟在玩家身邊。離玩家太遠（或被河、城牆隔開）就傳回玩家身邊。寶寶不會受傷。
 * 攻擊：一般近戰；雪怪寶寶重踏（周圍範圍）、惡魔寶寶噴火（前方扇形）。傷害走 combat.damageMonster()，
 * 打倒的魔物一樣給玩家經驗與金幣。
 * 成長：自己打倒魔物、或玩家在附近打倒魔物會累積成長值，達到門檻就長大（體型、攻擊力）。
 *
 * 外部注入（Game）：resolve(pos, prev, r)、wallBlocks(ax, az, bx, bz, who)、onGrow(species, stage)
 */
export class PetSystem {
  constructor({ scene, player, spawner, combat, progression, dust, sfx, models }) {
    Object.assign(this, { scene, player, spawner, combat, progression, dust, sfx, models });
    /** @type {Object<string, number>} 種類 → 成長值 */
    this.owned = {};
    this.active = null; // 帶出門的種類
    /** @type {Pet|null} */
    this.pet = null;
    this.resolve = () => {};
    this.wallBlocks = () => false;
    this.onGrow = null;
  }

  // ---------- 持有、成長 ----------

  owns(species) {
    return species in this.owned;
  }

  /** 成長階段的索引（0 = 寶寶） */
  stageOf(species) {
    const xp = this.owned[species] ?? 0;
    const stages = config.pets.stages;
    let i = 0;
    while (i + 1 < stages.length && xp >= stages[i + 1].xp) i++;
    return i;
  }

  stage(species) {
    return config.pets.stages[this.stageOf(species)];
  }

  /** 下一階段的門檻（已是最後階段回傳 null） */
  nextStageXp(species) {
    return config.pets.stages[this.stageOf(species) + 1]?.xp ?? null;
  }

  damageOf(species) {
    const d = config.pets.species[species];
    return this.progression.petDamage(d.damageRatio, this.stage(species).power);
  }

  /** 買一隻（並帶出門） */
  give(species) {
    if (!this.owns(species)) this.owned[species] = 0;
    this.setActive(species);
  }

  /** 換一隻帶出門（null = 都不帶） */
  setActive(species) {
    if (species && !this.owns(species)) return;
    this.active = species;
    this.pet?.dispose();
    this.pet = null;
    if (!species) return;
    const def = config.pets.species[species];
    const pet = new Pet(species, this.models?.get(def.model) ?? null);
    pet.setScale(this.stage(species).scale);
    const p = this.player.position;
    pet.placeAt(p.x + 1.5, p.z + 1.5);
    pet.yaw = pet.prevYaw = this.player.yaw;
    this.scene.add(pet.object);
    this.pet = pet;
  }

  _gainXp(species, amount) {
    const before = this.stageOf(species);
    this.owned[species] += amount;
    const after = this.stageOf(species);
    if (after === before) return;
    if (this.pet?.species === species) {
      this.pet.setScale(config.pets.stages[after].scale);
      this.dust.burst(this.pet.position.x, this.pet.position.y + 0.5, this.pet.position.z, 0.8, 24, 1);
    }
    this.onGrow?.(species, config.pets.stages[after]);
  }

  /**
   * 有魔物被打倒（Game.onKill 呼叫）：寶寶附近的擊殺給「助攻」成長值；寶寶自己打倒的在攻擊時就算過了
   */
  onKill(monster) {
    const pet = this.pet;
    if (!pet || this._attacking) return; // 寶寶自己的攻擊：在 _attack 裡算
    const c = config.pets;
    if (Math.hypot(monster.position.x - pet.position.x, monster.position.z - pet.position.z) > c.assistRange) return;
    this._gainXp(pet.species, c.xpPerAssist * (monster.isBoss ? c.bossXpFactor : 1));
  }

  serialize() {
    return { pets: { ...this.owned }, pet: this.active };
  }

  restore(pets, active) {
    this.owned = {};
    for (const [k, xp] of Object.entries(pets ?? {})) if (config.pets.species[k]) this.owned[k] = xp;
    this.setActive(active && this.owns(active) ? active : null);
  }

  // ---------- AI ----------

  /** 以玩家為中心 aggroRange 內、離寶寶最近的魔物 */
  _findTarget(pet) {
    const c = config.pets;
    const p = this.player.position;
    let best = null;
    let bestD = Infinity;
    for (const mon of this.spawner.monsters) {
      if (!mon.alive || mon.rising) continue;
      if (Math.hypot(mon.position.x - p.x, mon.position.z - p.z) > c.aggroRange) continue;
      const d = Math.hypot(mon.position.x - pet.position.x, mon.position.z - pet.position.z);
      if (d >= bestD) continue;
      if (crossesWater(pet.position.x, pet.position.z, mon.position.x, mon.position.z)) continue;
      if (this.wallBlocks(pet.position.x, pet.position.z, mon.position.x, mon.position.z, 'attack')) continue;
      best = mon;
      bestD = d;
    }
    return best;
  }

  fixedUpdate(dt) {
    const pet = this.pet;
    if (!pet) return;
    const c = config.pets;
    const pp = this.player.position;
    pet.beginStep(dt);
    const toPlayer = Math.hypot(pet.position.x - pp.x, pet.position.z - pp.z);
    // 被河或城牆隔開、落後太遠：傳回玩家身邊
    if (
      toPlayer > c.teleportDistance ||
      (toPlayer > 6 && (crossesWater(pet.position.x, pet.position.z, pp.x, pp.z) || this.wallBlocks(pet.position.x, pet.position.z, pp.x, pp.z, 'ally')))
    ) {
      pet.placeAt(pp.x - Math.sin(this.player.yaw) * 1.5, pp.z - Math.cos(this.player.yaw) * 1.5);
      pet.target = null;
    }
    if (this.player.dead || toPlayer > c.leashDistance) pet.target = null;
    else if (!pet.target || !pet.target.alive) pet.target = this._findTarget(pet);

    const t = pet.target;
    if (t) {
      const reach = pet.def.range + t.size * 0.4;
      const dist = pet.moveToward(dt, t.position.x, t.position.z, reach * 0.8);
      pet.face(dt, t.position.x, t.position.z);
      if (dist <= reach && pet.cooldown <= 0) this._attack(pet, t);
    } else {
      // 跟在玩家身後一側
      const side = 1.2;
      const hx = pp.x - Math.sin(this.player.yaw) * c.followDistance + Math.cos(this.player.yaw) * side;
      const hz = pp.z - Math.cos(this.player.yaw) * c.followDistance - Math.sin(this.player.yaw) * side;
      pet.moveToward(dt, hx, hz, 0.5);
    }
    this.resolve(pet.position, pet.prevPosition, c.radius * Math.max(pet.scale, 0.5));
    pet.endStep(dt);
  }

  _attack(pet, target) {
    const d = pet.def;
    pet.cooldown = d.cooldown;
    pet.triggerAttack();
    const damage = this.damageOf(pet.species);
    let victims;
    if (d.stompRadius) {
      // 雪怪：重踏周圍
      const r = d.stompRadius * Math.max(pet.scale, 0.6);
      victims = this.spawner.monsters.filter((m) => m.alive && !m.rising && Math.hypot(m.position.x - pet.position.x, m.position.z - pet.position.z) < r + m.size * 0.4);
      this.dust.burst(pet.position.x, pet.position.y + 0.2, pet.position.z, r * 0.6, 20, 1);
      this.sfx.play('slam');
    } else if (d.coneAngle) {
      // 惡魔：噴火，前方扇形
      const fx = Math.sin(pet.yaw);
      const fz = Math.cos(pet.yaw);
      const half = ((d.coneAngle / 2) * Math.PI) / 180;
      victims = this.spawner.monsters.filter((m) => {
        if (!m.alive || m.rising) return false;
        const dx = m.position.x - pet.position.x;
        const dz = m.position.z - pet.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > d.range + m.size * 0.4) return false;
        return dist < 0.8 || Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / dist))) <= half;
      });
      for (let k = 1; k <= 3; k++) {
        this.dust.burst(pet.position.x + fx * k * 1.4, pet.position.y + 0.8, pet.position.z + fz * k * 1.4, 0.3 * k, 6, 0.6);
      }
      this.sfx.play('fire');
    } else {
      victims = [target];
      this.sfx.play('stab');
    }
    this._attacking = true;
    for (const m of victims) {
      _n.set(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize();
      if (this.combat.damageMonster(m, damage, pet.position, _n) && !m.robot) {
        this._gainXp(pet.species, config.pets.xpPerKill * (m.isBoss ? config.pets.bossXpFactor : 1));
      }
    }
    this._attacking = false;
  }

  // ---------- 渲染 ----------

  render(alpha, animDt) {
    if (!this.pet) return;
    this.pet.render(alpha);
    this.pet.animate(animDt);
  }
}
