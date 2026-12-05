import * as THREE from 'three';
import { config } from '../config.js';
import { roads, inWater, crossesWater } from '../game/waterways.js';
import { Townsfolk } from '../entities/Townsfolk.js';
import { isOnScreen } from '../utils/screenMath.js';

const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * 城裡的市民與警察（只生成在玩家附近）。
 *
 * 市民：在街道上（沿著道路折線，走在中心線的一側）散步，偶爾停下來；被攻擊或附近有人行兇（panic）就逃跑一陣子。
 * 警察：通緝中才出現（數量依星數），追捕玩家；近戰警察衝上來砍，飛刀警察（rangedMinStars 星起）保持距離丟飛刀。
 *   玩家在城牆外時，警察會先走到最近的城門再追出去。通緝解除後警察改成在街上巡邏，走遠就回收。
 *
 * 外部注入（Game）：
 * - isBlocked(x, z)：生成點是否壓到建築
 * - resolve(person)：把人推出建築、河、城牆（每步呼叫）
 * - wallBlocks(ax, az, bx, bz, who)：線段是否被城牆擋住
 * - hurtPlayer(damage, fromX, fromZ)、shoot(from, to, damage)：警察的攻擊
 */
export class TownsfolkSystem {
  /**
   * @param {{scene: THREE.Scene, city: import('./CitySystem.js').CitySystem, progression: object,
   *   wanted: import('./WantedSystem.js').WantedSystem, models: Map|null}} deps
   */
  constructor({ scene, city, progression, wanted, models }) {
    this.scene = scene;
    this.city = city;
    this.progression = progression;
    this.wanted = wanted;
    this.models = models;
    /** @type {Townsfolk[]} */
    this.people = [];
    this._citizenTimer = 0;
    this._policeTimer = 0;
    this.isBlocked = () => false;
    this.resolve = () => {};
    this.wallBlocks = () => false;
    this.hurtPlayer = () => {};
    this.shoot = () => {};
    // 魔物與市民／警察互打（Game 注入）
    this.monsters = () => [];
    this.hitMonster = () => {};
    this.wallBlocksAttack = () => false;

    // 城牆內的街道點（市民的路線、生成點）
    const margin = 6;
    this.roadPoints = [];
    for (const road of roads) {
      road.pts.forEach((p, i) => {
        if (Math.hypot(p.x - city.cx, p.z - city.cz) < city.radius - margin && !inWater(p.x, p.z, 2)) this.roadPoints.push({ road, i });
      });
    }
  }

  get citizens() {
    return this.people.filter((p) => p.role === 'citizen');
  }

  get police() {
    return this.people.filter((p) => p.role === 'police');
  }

  /** 斬擊判定用：還站著的人 */
  get targets() {
    return this.people;
  }

  // ---------- 生成 ----------

  /** 離玩家 [min, max] 公尺內、城牆內的一個街道點（找不到回傳 null） */
  _spawnPoint(player, [min, max]) {
    const p = player.position;
    const candidates = [];
    for (const rp of this.roadPoints) {
      const q = rp.road.pts[rp.i];
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d >= min && d <= max) candidates.push(rp);
    }
    for (let tries = 0; tries < 6 && candidates.length; tries++) {
      const rp = pick(candidates);
      const lane = this._lane();
      const pos = this._lanePoint(rp.road, rp.i, lane);
      if (this.isBlocked(pos.x, pos.z) || inWater(pos.x, pos.z, 1)) continue;
      return { rp, lane, pos };
    }
    return null;
  }

  _lane() {
    const [a, b] = config.townsfolk.citizens.laneOffset;
    return (Math.random() < 0.5 ? -1 : 1) * rand(a, b);
  }

  /** 道路第 i 點往側邊偏 lane 公尺 */
  _lanePoint(road, i, lane, out = _to) {
    const pts = road.pts;
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b.x - a.x;
    const tz = b.z - a.z;
    const len = Math.hypot(tx, tz) || 1;
    return out.set(pts[i].x - (tz / len) * lane, 0, pts[i].z + (tx / len) * lane);
  }

  _add(person, x, z) {
    person.placeAt(x, z);
    person.render(1);
    this.scene.add(person.mesh);
    this.people.push(person);
    return person;
  }

  _newCitizen() {
    const c = config.townsfolk.citizens;
    const look = pick(c.models);
    return new Townsfolk('citizen', look, this.models?.get(look.file) ?? null, {
      hp: c.hp,
      speed: c.walkSpeed * rand(0.85, 1.15),
      tint: new THREE.Color(pick(c.tints)),
      hide: c.hideMeshes,
    });
  }

  _newPolice() {
    const pc = config.townsfolk.police;
    const ranged = this.wanted.stars >= pc.rangedMinStars && Math.random() < pc.rangedShare;
    const look = ranged ? pc.ranged : pc.model;
    const person = new Townsfolk('police', look, this.models?.get(look.file) ?? null, {
      hp: this.progression.policeHp(),
      speed: pc.speed + pc.speedPerStar * this.wanted.stars,
      ranged,
    });
    person.state = 'chase';
    return person;
  }

  _spawnCitizen(player) {
    const spot = this._spawnPoint(player, config.townsfolk.citizens.spawnDistance);
    if (!spot) return;
    const person = this._newCitizen();
    person.route = { road: spot.rp.road, i: spot.rp.i, dir: Math.random() < 0.5 ? -1 : 1, lane: spot.lane };
    this._add(person, spot.pos.x, spot.pos.z);
  }

  _spawnPolice(player) {
    const spot = this._spawnPoint(player, config.townsfolk.police.spawnDistance);
    if (!spot) return;
    this._add(this._newPolice(), spot.pos.x, spot.pos.z);
  }

  /**
   * 在指定位置放一個人（警車放出的警察、被搶車趕下來的司機）。
   * @param {'citizen'|'police'} role
   * @param {{fleeFrom?: {x:number, z:number}}} [opts] fleeFrom：一出來就背對那裡逃跑（市民）
   */
  spawnAt(role, x, z, opts = {}) {
    const person = role === 'police' ? this._newPolice() : this._newCitizen();
    if (role === 'police' && !this.wanted.active) person.state = 'walk';
    if (opts.fleeFrom && role === 'citizen') {
      person.state = 'flee';
      person.stateTimer = config.townsfolk.citizens.fleeTime;
      person.fleeFrom.set(opts.fleeFrom.x, 0, opts.fleeFrom.z);
    }
    return this._add(person, x, z);
  }

  remove(person) {
    person.alive = false;
    const i = this.people.indexOf(person);
    if (i >= 0) this.people.splice(i, 1);
    this.scene.remove(person.mesh);
  }

  /** 清掉所有警察（玩家被逮捕後） */
  clearPolice() {
    for (const p of this.police) this.remove(p);
  }

  /** 清掉所有人（重新載入位置等） */
  clear() {
    for (const p of [...this.people]) this.remove(p);
  }

  // ---------- 行為 ----------

  /** 核彈發射：落點 range 內的人（市民、警察）開始往外逃，直到 clearEvacuation()；之後生成的人在範圍內也會逃 */
  evacuate(x, z, range) {
    this._evacuation = { x, z, range };
  }

  clearEvacuation() {
    this._evacuation = null;
    for (const p of this.people) {
      if (!p.evacuating) continue;
      p.evacuating = false;
      // 驚魂未定：市民再逃一下，警察回去追你或巡邏
      if (p.role === 'citizen') {
        p.state = 'flee';
        p.stateTimer = config.townsfolk.citizens.fleeTime;
      } else p.state = this.wanted.active ? 'chase' : 'walk';
      p.route = null;
    }
  }

  /** 逃離核彈落點；不在範圍內回傳 false（照平常行動） */
  _evacuate(dt, p) {
    const e = this._evacuation;
    const dx = p.position.x - e.x;
    const dz = p.position.z - e.z;
    if (Math.hypot(dx, dz) > e.range && !p.evacuating) return false;
    if (!p.evacuating) {
      p.evacuating = true;
      p.evacDelay = rand(...config.nuke.reactionTime);
    }
    // 先愣住、抬頭看隕石
    if (p.evacDelay > 0) {
      p.evacDelay -= dt;
      p.stop(dt);
      p.face(dt, e.x, e.z);
      return true;
    }
    const base = p.role === 'police' ? p.speed : config.townsfolk.citizens.fleeSpeed;
    p.moveDir(dt, dx || 1, dz, base * config.nuke.evacuateSpeedBonus);
    return true;
  }

  /** 附近有人行兇或開槍：範圍內的市民逃跑；回傳新嚇到幾位 */
  panic(x, z, radius = config.townsfolk.citizens.panicRadius) {
    const c = config.townsfolk.citizens;
    let scared = 0;
    for (const p of this.people) {
      if (p.role !== 'citizen' || !p.alive) continue;
      if (Math.hypot(p.position.x - x, p.position.z - z) > radius) continue;
      if (p.state !== 'flee') scared++;
      p.state = 'flee';
      p.stateTimer = c.fleeTime * rand(0.8, 1.2);
      p.fleeFrom.set(x, 0, z);
    }
    return scared;
  }

  /**
   * @param {number} dt
   * @param {import('../entities/Player.js').Player} player
   * @returns {boolean} 有沒有警察看到玩家（通緝用）
   */
  fixedUpdate(dt, player) {
    const tc = config.townsfolk;
    const pp = player.position;
    const nearCity = Math.hypot(pp.x - this.city.cx, pp.z - this.city.cz) < this.city.radius + tc.citizens.despawnDistance;

    // 生成：市民只在城裡（含城牆外一小圈，好讓城門口也有人）；警察依通緝星數
    this._citizenTimer -= dt;
    if (nearCity && !player.dead && this._citizenTimer <= 0) {
      this._citizenTimer = tc.citizens.spawnInterval;
      if (this.citizens.length < tc.citizens.maxNear) this._spawnCitizen(player);
    }
    this._policeTimer -= dt;
    if (this.wanted.active && !player.dead && this._policeTimer <= 0) {
      this._policeTimer = tc.police.spawnInterval;
      const chasing = this.people.filter((p) => p.role === 'police' && p.state === 'chase').length;
      if (chasing < tc.police.maxByStars[this.wanted.stars]) this._spawnPolice(player);
    }

    let seen = false;
    for (const p of [...this.people]) {
      p.beginStep(dt);
      const d = Math.hypot(p.position.x - pp.x, p.position.z - pp.z);
      const far = p.role === 'police' ? tc.police.despawnDistance : tc.citizens.despawnDistance;
      if (d > far && !(p.role === 'police' && p.state === 'chase')) {
        this.remove(p);
        continue;
      }
      let face = null;
      // 核彈來了：不管在做什麼，先逃命（evacuate）
      if (this._evacuation && this._evacuate(dt, p)) {
        this.resolve(p);
        p.endStep(dt, null);
        continue;
      }
      // 附近的魔物：警察去打、市民逃跑
      const foe = this._nearestMonster(p, p.role === 'police' ? config.brawl.policeAggroRange : config.brawl.citizenFleeRange);
      if (p.role === 'police' && p.state === 'chase') {
        if (!this.wanted.active || player.dead) this._startPatrol(p);
        else if (foe && foe.d < d * config.brawl.policePreferFactor) face = this._fightMonster(dt, p, foe.m, foe.d);
        else face = this._chase(dt, p, player, d);
        if (p.state === 'chase' && d < tc.police.sightRange && this._canSee(p, player)) seen = true;
      } else if (p.role === 'police' && foe) {
        face = this._fightMonster(dt, p, foe.m, foe.d); // 巡邏中的警察也會打魔物
      } else if (p.role === 'citizen' && foe && p.state !== 'flee') {
        p.state = 'flee';
        p.stateTimer = tc.citizens.fleeTime;
        p.fleeFrom.copy(foe.m.position);
      }
      if (face) {
        // 已經在打魔物，這一步不再走路
      } else if (p.state === 'walk') this._walk(dt, p);
      else if (p.state === 'idle') {
        p.stop(dt);
        if (p.stateTimer <= 0) p.state = 'walk';
      } else if (p.state === 'flee') this._flee(dt, p);
      this.resolve(p);
      // 不要和玩家重疊
      const r = (p.role === 'police' ? tc.police.radius : tc.citizens.radius) + config.village.collisionRadius;
      const dx = p.position.x - pp.x;
      const dz = p.position.z - pp.z;
      const dd = Math.hypot(dx, dz);
      if (dd < r && dd > 1e-4) {
        p.position.x = pp.x + (dx / dd) * r;
        p.position.z = pp.z + (dz / dd) * r;
      }
      p.endStep(dt, face);
    }
    return seen;
  }

  /** 離這個人最近、range 內、沒隔著河或城牆的魔物（不含從地面升起中的、訓練場機器人）：{ m, d } 或 null */
  _nearestMonster(p, range) {
    let best = null;
    for (const m of this.monsters()) {
      if (!m.alive || m.rising || m.robot) continue;
      const d = Math.hypot(m.position.x - p.position.x, m.position.z - p.position.z);
      if (d >= range || (best && d >= best.d)) continue;
      if (crossesWater(p.position.x, p.position.z, m.position.x, m.position.z)) continue;
      if (this.wallBlocksAttack(p.position.x, p.position.z, m.position.x, m.position.z)) continue;
      best = { m, d };
    }
    return best;
  }

  /** 警察打魔物：近戰衝上去砍，飛刀警察保持距離丟飛刀。回傳要面向的位置 */
  _fightMonster(dt, p, m, d) {
    const pc = config.townsfolk.police;
    const mp = m.position;
    const reach = pc.attackRange + m.size * 0.4;
    if (p.ranged) {
      if (d > pc.rangedRange * 0.85) p.moveToward(dt, mp.x, mp.z, p.speed, 0);
      else if (d < pc.rangedMinRange) p.moveDir(dt, p.position.x - mp.x, p.position.z - mp.z, p.speed * 0.7);
      else p.stop(dt);
      if (d <= pc.rangedRange && p.cooldown <= 0) {
        p.cooldown = pc.rangedCooldown * rand(0.85, 1.15);
        p.triggerAttack();
        _from.set(p.position.x, p.position.y + 1.5, p.position.z);
        this.shoot(_from, _to.set(mp.x, mp.y + 1 * m.size, mp.z), 0);
      }
    } else {
      p.moveToward(dt, mp.x, mp.z, p.speed, reach * 0.8);
      if (d <= reach && p.cooldown <= 0) {
        p.cooldown = pc.attackCooldown;
        p.triggerAttack();
        this.hitMonster(m, p.position);
      }
    }
    return mp;
  }

  _canSee(p, player) {
    const a = p.position;
    const b = player.position;
    return !crossesWater(a.x, a.z, b.x, b.z) && !this.wallBlocks(a.x, a.z, b.x, b.z, 'attack');
  }

  /** 市民散步：沿著道路走到下一個路點；走到底就回頭；偶爾停下來 */
  _walk(dt, p) {
    const c = config.townsfolk.citizens;
    const r = p.route ?? this._attachRoute(p);
    if (!r) return p.stop(dt);
    const target = this._lanePoint(r.road, r.i, r.lane);
    const dist = p.moveToward(dt, target.x, target.z, p.speed, 0.2);
    if (dist > 0.6) return;
    const next = r.i + r.dir * 3;
    if (next < 0 || next >= r.road.pts.length || !this._inside(r.road.pts[next])) r.dir = -r.dir;
    else r.i = next;
    if (Math.random() < c.idleChance) {
      p.state = 'idle';
      p.stateTimer = rand(...c.idleTime);
    }
  }

  _inside(q) {
    return Math.hypot(q.x - this.city.cx, q.z - this.city.cz) < this.city.radius - 6;
  }

  /** 接上最近的街道（逃跑結束、巡邏開始時） */
  _attachRoute(p) {
    let best = null;
    let bestD = Infinity;
    for (const rp of this.roadPoints) {
      const q = rp.road.pts[rp.i];
      const d = Math.abs(q.x - p.position.x) + Math.abs(q.z - p.position.z);
      if (d < bestD) {
        bestD = d;
        best = rp;
      }
    }
    if (!best) return null;
    p.route = { road: best.road, i: best.i, dir: Math.random() < 0.5 ? -1 : 1, lane: this._lane() };
    return p.route;
  }

  /** 逃跑：背對行兇的地點跑；時間到就回到街上 */
  _flee(dt, p) {
    const c = config.townsfolk.citizens;
    p.moveDir(dt, p.position.x - p.fleeFrom.x, p.position.z - p.fleeFrom.z, c.fleeSpeed);
    if (p.stateTimer <= 0) {
      p.state = 'walk';
      p.route = null;
    }
  }

  _startPatrol(p) {
    p.state = 'walk';
    p.speed = config.townsfolk.citizens.walkSpeed;
    p.route = null;
  }

  /** 警察追捕：近戰衝上去砍；飛刀警察保持距離丟飛刀。隔著城牆時先去最近的城門。回傳要面向的位置 */
  _chase(dt, p, player, d) {
    const pc = config.townsfolk.police;
    const pp = player.position;
    // 隔著城牆：先走到「離自己與玩家路程最短」的城門
    if (this.wallBlocks(p.position.x, p.position.z, pp.x, pp.z, 'ally')) {
      let gate = null;
      let best = Infinity;
      for (const g of this.city.gates) {
        const cost = Math.hypot(g.x - p.position.x, g.z - p.position.z) + Math.hypot(g.x - pp.x, g.z - pp.z);
        if (cost < best) {
          best = cost;
          gate = g;
        }
      }
      p.moveToward(dt, gate.x, gate.z, p.speed, 0.5);
      return null;
    }
    const stars = this.wanted.stars;
    const damage = pc.damage + pc.damagePerStar * Math.max(0, stars - 1);
    if (p.ranged) {
      // 和弓手一樣：在畫面外就走近玩家，只有在畫面內才丟飛刀
      if (d > pc.rangedRange * 0.85 || !p.onScreen) p.moveToward(dt, pp.x, pp.z, p.speed, pc.attackRange);
      else if (d < pc.rangedMinRange) p.moveDir(dt, p.position.x - pp.x, p.position.z - pp.z, p.speed * 0.7);
      else p.stop(dt);
      if (p.onScreen && d <= pc.rangedRange && p.cooldown <= 0 && this._canSee(p, player)) {
        p.cooldown = pc.rangedCooldown * rand(0.85, 1.15);
        p.triggerAttack();
        _from.set(p.position.x, p.position.y + 1.5, p.position.z);
        this.shoot(_from, _to.set(pp.x, pp.y + 1.1, pp.z), damage);
      }
    } else {
      p.moveToward(dt, pp.x, pp.z, p.speed, pc.attackRange * 0.7);
      if (d <= pc.attackRange && p.cooldown <= 0) {
        p.cooldown = pc.attackCooldown;
        p.triggerAttack();
        this.hurtPlayer(damage, p.position.x, p.position.z);
      }
    }
    return pp;
  }

  // ---------- 渲染 ----------

  /** 每幀（鏡頭更新後）：飛刀警察記下自己是否在畫面內 */
  markOnScreen(camera) {
    const margin = config.townsfolk.police.onScreenMargin;
    for (const p of this.people) {
      if (!p.ranged) continue;
      _from.set(p.position.x, p.position.y + 1, p.position.z);
      p.onScreen = isOnScreen(_from, camera, margin, _to);
    }
  }

  render(alpha, animDt) {
    for (const p of this.people) {
      p.render(alpha);
      p.animate(animDt);
    }
  }
}
