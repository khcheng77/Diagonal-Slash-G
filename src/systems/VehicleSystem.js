import * as THREE from 'three';
import { config } from '../config.js';
import { inWater } from '../game/waterways.js';
import { Car } from '../entities/Car.js';
import { shortestAngle } from '../utils/screenMath.js';

const _circ = [new THREE.Vector3(), new THREE.Vector3()];
const _c = new THREE.Vector3();
const _v = new THREE.Vector3();
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * 車子：玩家開的車、路人車（沿著城裡的街道靠右行駛，前面有人或車就煞車，路的盡頭迴轉）、
 * 警車（通緝 2 星起出動：直接開向玩家；玩家在走路就停下放出警察，玩家在車上就撞過去）。
 *
 * 每個固定步長：開車 → 和世界碰撞（建築、樹、河、城牆，車身用前後兩個圓近似）→ 車與車互推 →
 * 把擋在車身上的人與魔物推開 → 玩家的車超過 killSpeed 撞到的人與魔物交給 onRunOver。
 *
 * 外部注入（Game）：resolveCircle(pos, r)、resolveWater(pos, prev, r)、resolveWall(pos, prev, r)、isBlocked(x, z)、
 * onRunOver(target, velocity)、onRamPlayer(damage, x, z)、onCrash(speed)、onDeployPolice(x, z, n)
 */
export class VehicleSystem {
  constructor({ scene, player, spawner, townsfolk, city, wanted, sfx }) {
    Object.assign(this, { scene, player, spawner, townsfolk, city, wanted, sfx });
    /** @type {Car[]} */
    this.cars = [];
    /** @type {Car|null} 玩家正在開的車 */
    this.driving = null;
    this._trafficTimer = 0;
    this._policeTimer = 0;
    this._sirenTimer = 0;
    this.resolveCircle = () => {};
    this.resolveWater = () => {};
    this.resolveWall = () => {};
    this.isBlocked = () => false;
    this.onRunOver = () => {};
    this.onRamPlayer = () => {};
    this.onCrash = () => {};
    this.onDeployPolice = () => {};
    this.onWreck = () => {};
    // 路人車的路線：城牆內、離城牆有點距離、不在河上的街道點
    this.roadPoints = townsfolk.roadPoints.filter((rp) => {
      const q = rp.road.pts[rp.i];
      return Math.hypot(q.x - city.cx, q.z - city.cz) < city.radius - 14;
    });
  }

  // ---------- 生成 ----------

  _spawnSpot([min, max]) {
    const p = this.player.position;
    const list = this.roadPoints.filter((rp) => {
      const q = rp.road.pts[rp.i];
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      return d >= min && d <= max;
    });
    for (let tries = 0; tries < 6 && list.length; tries++) {
      const rp = pick(list);
      const pts = rp.road.pts;
      if (rp.i < 1 || rp.i >= pts.length - 1) continue;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const a = pts[rp.i];
      const b = pts[rp.i + dir];
      const heading = Math.atan2(b.x - a.x, b.z - a.z);
      const lane = config.vehicles.traffic.lane;
      const x = a.x + Math.cos(heading) * lane;
      const z = a.z - Math.sin(heading) * lane;
      if (this.isBlocked(x, z) || inWater(x, z, 2)) continue;
      if (this.cars.some((c) => Math.hypot(c.position.x - x, c.position.z - z) < 10)) continue;
      return { rp, dir, x, z, heading };
    }
    return null;
  }

  _add(car, spot) {
    car.placeAt(spot.x, spot.z, spot.heading);
    this.scene.add(car.object);
    this.cars.push(car);
    car.render(1, 0);
    return car;
  }

  _spawnTraffic() {
    const spot = this._spawnSpot(config.vehicles.traffic.spawnDistance);
    if (!spot) return;
    const car = new Car('civilian', pick(config.vehicles.traffic.colors));
    car.driver = 'npc';
    car.route = { road: spot.rp.road, i: spot.rp.i, dir: spot.dir };
    car.speed = config.vehicles.traffic.cruiseSpeed * 0.6;
    this._add(car, spot);
  }

  _spawnPolice() {
    const spot = this._spawnSpot(config.vehicles.police.spawnDistance);
    if (!spot) return;
    const car = new Car('police', '#ffffff');
    car.driver = 'police';
    this._add(car, spot);
  }

  remove(car) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.cars.splice(i, 1);
    car.dispose();
    if (this.driving === car) this.driving = null;
  }

  clear() {
    for (const c of [...this.cars]) if (c !== this.driving) this.remove(c);
  }

  // ---------- 上車、下車 ----------

  /** 玩家附近可以上的車（最近的一台） */
  nearestCar() {
    const p = this.player.position;
    let best = null;
    let bestD = config.vehicles.enterRange;
    for (const c of this.cars) {
      if (c.wrecked) continue; // 報廢的車開不動
      const d = Math.hypot(c.position.x - p.x, c.position.z - p.z);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  /** 上車：原本的司機（路人或警察）被趕下車；回傳被趕下來的是誰（'npc'／'police'／null） */
  enter(car) {
    const evicted = car.driver === 'npc' || car.driver === 'police' ? car.driver : null;
    car.driver = 'player';
    car.route = null;
    car.playerOwned = true;
    this.driving = car;
    return evicted;
  }

  /** 下車：回傳下車的位置（駕駛座那一側，被擋住就換另一側或車頭） */
  exit() {
    const car = this.driving;
    if (!car) return null;
    car.driver = null;
    car.speed = 0;
    this.driving = null;
    const fx = car.forwardX;
    const fz = car.forwardZ;
    const side = config.vehicles.car.width / 2 + 0.9;
    for (const [ox, oz] of [[-fz, fx], [fz, -fx], [fx * 2.6 / side, fz * 2.6 / side], [-fx * 2.6 / side, -fz * 2.6 / side]]) {
      const x = car.position.x + ox * side;
      const z = car.position.z + oz * side;
      if (!this.isBlocked(x, z) && !inWater(x, z, 0.5)) return { x, z };
    }
    return { x: car.position.x - fz * side, z: car.position.z + fx * side };
  }

  // ---------- 每步 ----------

  /**
   * @param {number} dt
   * @param {{x:number, z:number}} move 玩家的輸入（世界方向，長度 0..1）：開車時用
   */
  fixedUpdate(dt, move) {
    const V = config.vehicles;
    const pp = this.player.position;
    const nearCity = this.city.inside(pp.x, pp.z) || Math.hypot(pp.x - this.city.cx, pp.z - this.city.cz) < this.city.radius + 30;

    this._trafficTimer -= dt;
    if (nearCity && this._trafficTimer <= 0) {
      this._trafficTimer = V.traffic.spawnInterval;
      if (this.cars.filter((c) => c.driver === 'npc').length < V.traffic.maxNear) this._spawnTraffic();
    }
    this._policeTimer -= dt;
    if (this.wanted.active && this._policeTimer <= 0) {
      this._policeTimer = V.police.spawnInterval;
      const chasing = this.cars.filter((c) => c.driver === 'police').length;
      if (chasing < V.police.maxByStars[this.wanted.stars]) this._spawnPolice();
    }

    for (const car of [...this.cars]) {
      car.beginStep();
      car.cooldown = Math.max(0, car.cooldown - dt);
      const d = Math.hypot(car.position.x - pp.x, car.position.z - pp.z);
      const far = car.driver === 'police' ? V.police.despawnDistance : car.driver === 'npc' ? V.traffic.despawnDistance : 160;
      if (car !== this.driving && d > far) {
        this.remove(car);
        continue;
      }
      car.bumpTimer = Math.max(0, car.bumpTimer - dt);
      if (car.wrecked) {
        if (this._updateWreck(dt, car)) continue;
      } else if (car === this.driving) this._drivePlayer(dt, car, move);
      else if (car.driver === 'npc') this._driveTraffic(dt, car);
      else if (car.driver === 'police') this._drivePolice(dt, car, d);
      else this._coast(dt, car);
      this._integrate(dt, car);
      this._collideWorld(car);
      car.endStep();
    }
    this._collideCars();
    this._pushPeople();
    this._runOver();
    this._siren(dt);
  }

  // ---------- 駕駛 ----------

  /** 往 desired 方向轉；低速時轉得慢 */
  _steer(dt, car, desired, scale = 1) {
    const c = config.vehicles.car;
    const k = Math.min(1, Math.abs(car.speed) / 4) * 0.85 + 0.15;
    const diff = shortestAngle(car.heading, desired);
    const max = c.turnRate * k * dt * scale;
    car.heading += Math.max(-max, Math.min(max, diff));
  }

  /** 朝目標速度加速或煞車 */
  _throttle(dt, car, target) {
    const c = config.vehicles.car;
    const rate = Math.sign(target - car.speed) === Math.sign(car.speed) || car.speed === 0 ? c.acceleration : c.brake;
    const delta = target - car.speed;
    car.speed += Math.sign(delta) * Math.min(Math.abs(delta), rate * dt);
  }

  /** 報廢的車：滑行停下、冒煙，時間到淡出移除；回傳是否已移除 */
  _updateWreck(dt, car) {
    const W = config.vehicles.wreck;
    car.wreckTimer += dt;
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), W.friction * dt);
    if (car.wreckTimer < W.smokeTime) {
      car.smokeTimer = (car.smokeTimer ?? 0) - dt;
      if (car.smokeTimer <= 0) {
        car.smokeTimer = W.smokeInterval;
        this.onSmoke?.(car.position.x, car.position.y + 1.3, car.position.z);
      }
    }
    const fade = (car.wreckTimer - W.lifetime) / W.fadeTime;
    if (fade >= 1) {
      this.remove(car);
      return true;
    }
    if (fade > 0) car.setOpacity(1 - fade);
    return false;
  }

  /** 讓一台車報廢（你開過的車不會） */
  _wreck(car) {
    if (car.wrecked || car.playerOwned) return;
    const driver = car.driver;
    car.wreck();
    this.onWreck(car, driver);
  }

  _coast(dt, car) {
    this._throttle(dt, car, 0);
  }

  /** 玩家開車：搖桿推向哪裡就轉向那裡並加速；推的方向差太多就倒車；放開就煞車 */
  _drivePlayer(dt, car, move) {
    const c = config.vehicles.car;
    const mag = Math.min(1, Math.hypot(move.x, move.z));
    if (mag < 0.15) return this._throttle(dt, car, 0);
    const desired = Math.atan2(move.x, move.z);
    const diff = shortestAngle(car.heading, desired);
    const reverse = Math.abs(diff) > (c.reverseAngle * Math.PI) / 180;
    if (reverse) {
      // 倒車：讓車尾朝推的方向
      if (car.speed > 1) return this._throttle(dt, car, 0);
      this._steer(dt, car, desired + Math.PI, -1);
      this._throttle(dt, car, -c.reverseSpeed * mag);
    } else {
      this._steer(dt, car, desired);
      this._throttle(dt, car, c.maxSpeed * mag * (1 - Math.min(Math.abs(diff), 1.2) * 0.4)); // 轉大彎時慢一點
    }
  }

  /** 路人車：沿著道路走，靠右；前方有人或車就煞車；路的盡頭或快到城牆就迴轉 */
  _driveTraffic(dt, car) {
    const T = config.vehicles.traffic;
    const r = car.route;
    const pts = r.road.pts;
    let j = r.i + r.dir * T.lookAhead;
    const inside = (q) => Math.hypot(q.x - this.city.cx, q.z - this.city.cz) < this.city.radius - 14;
    if (j < 0 || j >= pts.length || !inside(pts[j])) {
      r.dir = -r.dir; // 迴轉
      j = Math.max(0, Math.min(pts.length - 1, r.i + r.dir * T.lookAhead));
    }
    const a = pts[Math.max(0, Math.min(pts.length - 1, j - r.dir))];
    const b = pts[j];
    const h = Math.atan2(b.x - a.x, b.z - a.z);
    const tx = b.x + Math.cos(h) * T.lane;
    const tz = b.z - Math.sin(h) * T.lane;
    this._steer(dt, car, Math.atan2(tx - car.position.x, tz - car.position.z), 1.4);
    // 走到目標點附近就往前推進路線
    const cur = pts[r.i];
    if (Math.hypot(cur.x - car.position.x, cur.z - car.position.z) < 4) r.i = Math.max(0, Math.min(pts.length - 1, r.i + r.dir));
    this._throttle(dt, car, this._blocked(car) ? 0 : T.cruiseSpeed);
  }

  /** 前方 brakeDistance 內有玩家、人或其他車 */
  _blocked(car) {
    const T = config.vehicles.traffic;
    const fx = car.forwardX;
    const fz = car.forwardZ;
    const ahead = (x, z) => {
      const dx = x - car.position.x;
      const dz = z - car.position.z;
      const along = dx * fx + dz * fz;
      if (along < 0.5 || along > T.brakeDistance) return false;
      return Math.abs(dx * fz - dz * fx) < config.vehicles.car.width;
    };
    const p = this.player.position;
    if (!this.driving && ahead(p.x, p.z)) return true;
    for (const t of this.townsfolk.people) if (ahead(t.position.x, t.position.z)) return true;
    for (const c of this.cars) if (c !== car && ahead(c.position.x, c.position.z)) return true;
    return false;
  }

  /** 警車：開向玩家。玩家走路時開到附近就停下、放出警察；玩家開車時直接撞過去。通緝解除就開走 */
  _drivePolice(dt, car, dist) {
    const P = config.vehicles.police;
    const p = this.player.position;
    if (!this.wanted.active) {
      // 收隊：背對玩家開走
      this._steer(dt, car, Math.atan2(car.position.x - p.x, car.position.z - p.z));
      return this._throttle(dt, car, P.chaseSpeed * 0.6);
    }
    const desired = Math.atan2(p.x - car.position.x, p.z - car.position.z);
    this._steer(dt, car, desired, 1.3);
    const onFoot = !this.driving;
    if (onFoot && dist < P.deployDistance) {
      this._throttle(dt, car, 0);
      if (!car.deployed && Math.abs(car.speed) < 1) {
        car.deployed = true;
        this.onDeployPolice(car.position.x, car.position.z, P.officers);
      }
      return;
    }
    const aligned = Math.abs(shortestAngle(car.heading, desired)) < 1.2;
    this._throttle(dt, car, aligned ? P.chaseSpeed + P.speedPerStar * this.wanted.stars : 4);
  }

  _integrate(dt, car) {
    const c = config.vehicles.car;
    if (car.driver === null) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), c.drag * dt);
    car.position.x += car.forwardX * car.speed * dt;
    car.position.z += car.forwardZ * car.speed * dt;
    const b = config.world.playBounds;
    car.position.x = Math.max(-b, Math.min(b, car.position.x));
    car.position.z = Math.max(-b, Math.min(b, car.position.z));
  }

  // ---------- 碰撞 ----------

  /** 和建築、樹、河、城牆碰撞：前後兩個圓各自推出，取平均移動車身；撞得用力就減速 */
  _collideWorld(car) {
    const c = config.vehicles.car;
    const r = c.collisionRadius;
    car.circles(_circ);
    _v.set(0, 0, 0);
    for (const q of _circ) {
      _c.copy(q);
      this.resolveCircle(_c, r);
      _v.x += _c.x - q.x;
      _v.z += _c.z - q.z;
    }
    car.position.x += _v.x / 2;
    car.position.z += _v.z / 2;
    const before = car.position.clone();
    this.resolveWater(car.position, car.prevPosition, r);
    this.resolveWall(car.position, car.prevPosition, r);
    const push = Math.hypot(_v.x / 2, _v.z / 2) + before.distanceTo(car.position);
    if (push > 0.02) {
      const sp = Math.abs(car.speed);
      if (car === this.driving && sp > c.crashSoundSpeed) this.onCrash(sp);
      car.speed *= c.crashSpeedLoss;
    }
  }

  /**
   * 車與車：中心距離太近就互推。
   * - 別人的車碰到你的車（正在開的、或你開過停在路邊的）：不管速度，那台都報廢；
   *   推開的距離大部分算在對方身上，你的車每次撞擊只掉一點速度（不會被擠住）
   * - 兩台別人的車撞得夠快：都報廢
   * - 警車撞到你的車：你受傷（坐在車上只扣 damageInCar）
   */
  _collideCars() {
    const V = config.vehicles;
    const W = V.wreck;
    const min = V.car.width + 0.4;
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        const lim = min + Math.abs(dx * a.forwardX + dz * a.forwardZ) / (d || 1) * (V.car.length - V.car.width) * 0.5;
        if (d >= lim || d < 1e-4) continue;
        // 「你的車」：正在開的、或你開過停在路邊的（兩台都是你的就只互推）
        const mineA = a === this.driving || a.playerOwned;
        const mineB = b === this.driving || b.playerOwned;
        const mine = mineA && !mineB ? a : mineB && !mineA ? b : null;
        const other = mine === a ? b : a;
        // 推開：和你的車互推時，大部分推對方
        const shareA = mine === a ? W.playerPushShare : mine === b ? 1 - W.playerPushShare : 0.5;
        const overlap = lim - d;
        a.position.x -= (dx / d) * overlap * shareA;
        a.position.z -= (dz / d) * overlap * shareA;
        b.position.x += (dx / d) * overlap * (1 - shareA);
        b.position.z += (dz / d) * overlap * (1 - shareA);
        // 相對速度（向量）
        const rel = Math.hypot(a.forwardX * a.speed - b.forwardX * b.speed, a.forwardZ * a.speed - b.forwardZ * b.speed);
        if (mine) {
          if (mine === this.driving && mine.bumpTimer <= 0 && rel > W.playerHitSpeed) {
            mine.bumpTimer = W.bumpCooldown;
            mine.speed *= W.playerSpeedKeep;
            this.onCrash(rel);
          }
          if (mine === this.driving && other.driver === 'police' && other.cooldown <= 0) {
            other.cooldown = V.police.ramCooldown;
            this.onRamPlayer(V.damageInCar, other.position.x, other.position.z);
          }
          this._wreck(other); // 碰到你的車就報廢，不管速度
          other.speed *= 0.5;
        } else {
          if (rel > W.crashSpeed) {
            this._wreck(a);
            this._wreck(b);
          }
          for (const c of [a, b]) {
            if (c.bumpTimer > 0) continue;
            c.bumpTimer = W.bumpCooldown;
            c.speed *= 0.7;
          }
        }
      }
    }
  }

  /** 車身擋住的人與魔物推開；警車撞到走路的玩家：受傷＋被撞開 */
  _pushPeople() {
    const V = config.vehicles;
    const r = V.car.collisionRadius;
    const p = this.player;
    for (const car of this.cars) {
      car.circles(_circ);
      const others = [];
      for (const m of this.spawner.monsters) if (m.alive) others.push([m.position, config.monster.radius * m.size]);
      for (const t of this.townsfolk.people) others.push([t.position, 0.4]);
      if (!this.driving) others.push([p.position, config.village.collisionRadius, true]);
      for (const [pos, rr, isPlayer] of others) {
        for (const q of _circ) {
          const dx = pos.x - q.x;
          const dz = pos.z - q.z;
          const d = Math.hypot(dx, dz);
          const lim = r + rr;
          if (d >= lim || d < 1e-4) continue;
          pos.x = q.x + (dx / d) * lim;
          pos.z = q.z + (dz / d) * lim;
          if (isPlayer && car.driver === 'police' && Math.abs(car.speed) > 3 && car.cooldown <= 0) {
            car.cooldown = V.police.ramCooldown;
            this.onRamPlayer(V.police.ramDamage, car.position.x, car.position.z);
          }
        }
      }
    }
  }

  /** 玩家的車開得夠快：撞到的魔物、市民、警察交給 onRunOver */
  _runOver() {
    const car = this.driving;
    const V = config.vehicles;
    if (!car || Math.abs(car.speed) < V.killSpeed) return;
    car.circles(_circ);
    const vel = _v.set(car.forwardX * car.speed, 0, car.forwardZ * car.speed).clone();
    const hit = (pos, rr) => {
      const a = _circ[0];
      const b = _circ[1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const u = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(pos.x - (a.x + dx * u), pos.z - (a.z + dz * u)) < V.car.collisionRadius + rr + V.impactRadius;
    };
    for (const m of [...this.spawner.monsters]) {
      if (m.alive && !m.rising && hit(m.position, config.monster.radius * m.size)) this.onRunOver(m, vel, car);
    }
    for (const t of [...this.townsfolk.people]) if (t.alive && hit(t.position, 0.4)) this.onRunOver(t, vel, car);
  }

  /** 有追捕中的警車在附近（通緝的「被看到」） */
  policeSees() {
    const p = this.player.position;
    const r = config.townsfolk.police.sightRange * 1.5;
    return this.cars.some((c) => c.driver === 'police' && Math.hypot(c.position.x - p.x, c.position.z - p.z) < r);
  }

  _siren(dt) {
    const P = config.vehicles.police;
    this._sirenTimer -= dt;
    if (this._sirenTimer > 0) return;
    const p = this.player.position;
    const near = this.cars.some((c) => c.driver === 'police' && this.wanted.active && Math.hypot(c.position.x - p.x, c.position.z - p.z) < P.sirenDistance);
    if (!near) return;
    this._sirenTimer = P.sirenInterval;
    this.sfx.play('siren');
  }

  // ---------- 渲染 ----------

  render(alpha, dt) {
    for (const c of this.cars) c.render(alpha, dt);
  }

  /** 開車時：讓玩家跟著車（位置、朝向；插值用的上一步也一起） */
  syncPlayer() {
    const car = this.driving;
    if (!car) return;
    const p = this.player;
    p.position.copy(car.position);
    p.prevPosition.copy(car.prevPosition);
    p.yaw = car.heading;
    p.prevYaw = car.prevHeading;
    p.velocity.set(car.forwardX * car.speed, 0, car.forwardZ * car.speed);
  }
}
