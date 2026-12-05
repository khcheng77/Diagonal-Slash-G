import * as THREE from 'three';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { projectBoxToScreen } from '../utils/screenMath.js';

const _z = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * 槍械：持有的武器與子彈、目前的武器、開火、子彈／火箭飛行與命中、爆炸、槍口火光。
 *
 * 開火（render 之後、用這一幀的矩陣）：點擊位置附近有目標（怪物、市民、警察的螢幕投影框外擴 aimPadding）就瞄準它的中心，
 * 否則瞄準點擊位置在胸口高度水平面上的那一點。子彈從槍口直線飛行（不受重力），每個固定步長檢查：
 * 城牆（'attack'）、建築、地面、目標（XZ 線段到目標中心的距離＋高度範圍）。傷害走 combat.damageMonster()，
 * 所以打死怪物一樣切成兩半、給經驗金幣；打到市民或警察一樣算犯罪。火箭碰到東西就爆炸，範圍內全部受傷。
 *
 * 畫面：子彈與火箭共用一個 InstancedMesh（每個實例自己的顏色與長寬）；槍口火光一個 mesh；爆炸火球一個小池子。
 */
export class WeaponSystem {
  constructor({ scene, camera, player, progression, combat, spawner, townsfolk, walls, buildings, chunks, dust, sfx, cameraFollow }) {
    Object.assign(this, { scene, camera, player, progression, combat, spawner, townsfolk, walls, buildings, chunks, dust, sfx, cameraFollow });
    const w = config.weapons;
    this.owned = { sword: Infinity }; // 武器 → 子彈數（劍是無限）
    this.current = 'sword';
    this.cooldown = 0;
    /** @type {(message: string) => void} 沒子彈時的提示（Game 注入） */
    this.onEmpty = null;
    /** @type {(x: number, z: number) => void} 開火（Game：城裡的市民嚇跑） */
    this.onShot = null;
    /** @type {() => void} 目前的武器或子彈數改變（Game：更新武器按鈕） */
    this.onChange = null;

    this.bullets = Array.from({ length: w.maxBullets }, () => ({
      alive: false,
      pos: new THREE.Vector3(),
      prev: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      life: 0,
      damage: 0,
      def: null,
    }));
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, w.maxBullets);
    this.mesh.name = 'bullets';
    this.mesh.frustumCulled = false;
    this.tracerColor = new THREE.Color(w.tracerColor);
    this.rocketColor = new THREE.Color(w.rocketColor);
    for (let i = 0; i < w.maxBullets; i++) {
      this.mesh.setMatrixAt(i, ZERO);
      this.mesh.setColorAt(i, this.tracerColor);
    }
    scene.add(this.mesh);

    const glow = (color) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.flash = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), glow(w.flashColor));
    this.flash.visible = false;
    this.flashTimer = 0;
    scene.add(this.flash);
    this.blasts = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), glow(w.blastColor));
      m.visible = false;
      m.userData = { t: 0, radius: 1 };
      scene.add(m);
      return m;
    });
  }

  // ---------- 持有與切換 ----------

  def(key = this.current) {
    return config.weapons.types[key];
  }

  owns(key) {
    return key in this.owned;
  }

  ammo(key = this.current) {
    if (this.def(key).unlimited && this.owns(key)) return Infinity; // 核彈：買了就無限使用
    return this.owned[key] ?? 0;
  }

  /** 買槍（附 ammo 發子彈）並切換過去；已經有了就只加子彈 */
  give(key) {
    const d = this.def(key);
    this.owned[key] = (this.owned[key] ?? 0) + (d.ammo ?? 0);
    this.current = key;
    this.onChange?.();
  }

  addAmmo(key, n) {
    if (!this.owns(key)) return;
    this.owned[key] += n;
    this.onChange?.();
  }

  select(key) {
    if (!this.owns(key) || key === this.current) return;
    this.current = key;
    this.sfx.play('equip');
    this.onChange?.();
  }

  /** 換到下一把（dir = 1）或上一把（-1）擁有的武器 */
  cycle(dir = 1) {
    const order = config.weapons.order.filter((k) => this.owns(k));
    const i = order.indexOf(this.current);
    this.select(order[(i + dir + order.length) % order.length]);
  }

  /** 存檔用：{ 武器: 子彈數 }（不含劍）與目前的武器 */
  serialize() {
    const weapons = {};
    for (const [k, n] of Object.entries(this.owned)) if (k !== 'sword') weapons[k] = n;
    return { weapons, weapon: this.current };
  }

  restore(weapons, current) {
    this.owned = { sword: Infinity };
    for (const [k, n] of Object.entries(weapons ?? {})) if (config.weapons.types[k] && k !== 'sword') this.owned[k] = n;
    this.current = this.owns(current) ? current : 'sword';
    this.onChange?.();
  }

  // ---------- 開火 ----------

  /** 可以被子彈打到的目標：怪物（不含正在從地面升起的）與市民、警察 */
  _targets() {
    const out = [];
    for (const m of this.spawner.monsters) if (m.alive && !m.rising) out.push(m);
    for (const t of this.townsfolk.targets) if (t.alive) out.push(t);
    return out;
  }

  /**
   * render 之後呼叫：處理這一幀的點擊與按住（連發）
   * @param {import('../input/GunInput.js').GunInput} input
   */
  handleInput(input, now) {
    const taps = input.consumeTaps();
    if (this.current === 'sword' || this.player.dead) return;
    for (const tap of taps) this._tryFire(tap.x, tap.y);
    if (this.def().auto) for (const p of input.held(now)) this._tryFire(p.x, p.y);
  }

  _tryFire(sx, sy) {
    const d = this.def();
    if (this.cooldown > 0) return;
    if (this.ammo() <= 0) {
      this.cooldown = d.cooldown;
      this.sfx.play('empty');
      this.onEmpty?.(`${d.name}沒子彈了`);
      return;
    }
    if (d.nuke) return this._fireNuke(sx, sy, d);
    this.owned[this.current]--;
    this.cooldown = d.cooldown;
    const w = config.weapons;
    const pl = this.player.position;
    this._aimPoint(sx, sy, _aim);
    const yaw = Math.atan2(_aim.x - pl.x, _aim.z - pl.z);
    this.player.aimAt(yaw, w.aimTime);
    _origin.set(pl.x + Math.sin(yaw) * w.muzzleForward, pl.y + w.muzzleHeight, pl.z + Math.cos(yaw) * w.muzzleForward);
    _dir.copy(_aim).sub(_origin).normalize();
    const damage = this.progression.gunDamage(d.damage);
    for (let i = 0; i < d.pellets; i++) this._spawn(d, _origin, _dir, damage);

    this.flash.position.copy(_origin).addScaledVector(_dir, 0.3);
    this.flash.scale.setScalar(w.flashSize * (d.rocket ? 1.6 : d.pellets > 1 ? 1.3 : 1));
    this.flash.visible = true;
    this.flashTimer = w.flashTime;
    this.sfx.play(d.sound);
    this.cameraFollow.addTrauma(d.rocket ? w.shotTrauma * 3 : w.shotTrauma);
    this.onShot?.(pl.x, pl.z);
    this.onChange?.();
  }

  /**
   * 核彈：落點是點擊位置的地面（點在目標上就是目標腳下）；坑洞半徑依目前畫面在主角那一排看得到的地面寬度。
   * onNuke（Game）回傳 false 表示上一顆還沒結束
   */
  _fireNuke(sx, sy, d) {
    const n = config.nuke;
    const pl = this.player.position;
    this._groundPoint(sx, sy, _aim);
    const radius = Math.min(n.maxRadius, Math.max(n.minRadius, (this._groundWidth() * n.screenFactor) / 2));
    this.cooldown = d.cooldown;
    if (!this.onNuke?.(_aim.x, _aim.z, radius)) {
      this.sfx.play('empty');
      this.onEmpty?.('上一顆核彈還沒結束');
      return;
    }
    this.player.aimAt(Math.atan2(_aim.x - pl.x, _aim.z - pl.z), config.weapons.aimTime);
    this.sfx.play(d.sound);
  }

  /** 點擊位置對到的地面（以主角腳下的高度當地面；點到天空就沿點擊方向取遠方一點） */
  _groundPoint(sx, sy, out) {
    const pl = this.player.position;
    _ndc.set((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    _ray.setFromCamera(_ndc, this.camera);
    const o = _ray.ray.origin;
    const v = _ray.ray.direction;
    if (v.y < -1e-4) {
      out.copy(o).addScaledVector(v, (pl.y - o.y) / v.y);
      const d = Math.hypot(out.x - pl.x, out.z - pl.z);
      if (d <= config.nuke.maxRange) return out;
    }
    const len = Math.hypot(v.x, v.z) || 1;
    return out.set(pl.x + (v.x / len) * config.nuke.maxRange, pl.y, pl.z + (v.z / len) * config.nuke.maxRange);
  }

  /** 畫面在主角那一排（主角的螢幕高度）看得到的地面寬度（公尺） */
  _groundWidth() {
    const pl = this.player.position;
    _p.copy(pl).project(this.camera);
    const y = pl.y;
    const hit = (ndcX, out) => {
      _ndc.set(ndcX, _p.y);
      _ray.setFromCamera(_ndc, this.camera);
      const o = _ray.ray.origin;
      const v = _ray.ray.direction;
      if (v.y > -1e-4) return null;
      return out.copy(o).addScaledVector(v, (y - o.y) / v.y);
    };
    const a = hit(-1, _origin);
    const b = hit(1, _n);
    return a && b ? a.distanceTo(b) : 2 * config.nuke.minRadius;
  }

  /** 點擊位置的瞄準點：附近有目標就是它的中心，否則是點擊位置在胸口高度水平面上的點 */
  _aimPoint(sx, sy, out) {
    const pad = config.weapons.aimPadding;
    const pl = this.player.position;
    let best = null;
    let bestD = Infinity;
    for (const t of this._targets()) {
      const r = projectBoxToScreen(t.localBox, t.mesh.matrixWorld, this.camera, _corner);
      if (!r || sx < r[0] - pad || sx > r[2] + pad || sy < r[1] - pad || sy > r[3] + pad) continue;
      const d = Math.hypot(t.position.x - pl.x, t.position.z - pl.z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best) return best.localBox.getCenter(out).applyMatrix4(best.mesh.matrixWorld);
    _ndc.set((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
    _ray.setFromCamera(_ndc, this.camera);
    const y = pl.y + config.weapons.muzzleHeight * 0.75;
    const o = _ray.ray.origin;
    const v = _ray.ray.direction;
    if (v.y < -1e-4) {
      const t = (y - o.y) / v.y;
      return out.copy(o).addScaledVector(v, t);
    }
    // 點在地平線上方：沿點擊方向水平射出
    return out.set(pl.x + v.x * 100, y, pl.z + v.z * 100);
  }

  _spawn(d, origin, dir, damage) {
    const b = this.bullets.find((x) => !x.alive);
    if (!b) return;
    b.alive = true;
    b.age = 0;
    b.life = d.range / d.speed;
    b.damage = damage;
    b.def = d;
    b.pos.copy(origin);
    b.prev.copy(origin);
    // 散布：在垂直於方向的平面上隨機偏一點
    _n.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.4, Math.random() - 0.5).multiplyScalar(d.spread * 2);
    b.vel.copy(dir).add(_n).normalize().multiplyScalar(d.speed);
  }

  // ---------- 飛行與命中（固定步長） ----------

  fixedUpdate(dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const targets = this._targets();
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.prev.copy(b.pos);
      b.pos.addScaledVector(b.vel, dt);
      b.age += dt;
      if (b.def.rocket && Math.random() < 0.5) this.dust.burst(b.prev.x, b.prev.y, b.prev.z, 0.05, 1, 0.25); // 尾煙
      const hit = this._hitTarget(b, targets);
      if (hit) {
        if (b.def.rocket) this._explode(b.prev, b.def, targets);
        else {
          _n.set(Math.random() - 0.5, 0.7, Math.random() - 0.5).normalize();
          this.combat.damageMonster(hit, b.damage, this.player.position, _n);
        }
        b.alive = false;
        continue;
      }
      const blocked =
        b.age >= b.life ||
        b.pos.y < heightAt(b.pos.x, b.pos.z) ||
        this.walls.blocks(b.prev.x, b.prev.z, b.pos.x, b.pos.z, 'attack') ||
        this.buildings.isBlocked(b.pos.x, b.pos.z, 0) ||
        this.chunks.isBlocked(b.pos.x, b.pos.z, 0);
      if (!blocked) continue;
      b.alive = false;
      if (b.def.rocket) this._explode(b.prev, b.def, targets);
      else this.dust.burst(b.prev.x, b.prev.y, b.prev.z, 0.05, 3, 0.3); // 打到牆、地面：一點煙塵
    }
  }

  /** 這一步的子彈線段碰到的第一個目標（XZ 距離＋高度範圍） */
  _hitTarget(b, targets) {
    const ax = b.prev.x;
    const az = b.prev.z;
    const dx = b.pos.x - ax;
    const dz = b.pos.z - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    let best = null;
    let bestT = Infinity;
    for (const t of targets) {
      if (!t.alive) continue;
      const r = (t.townsfolk ? 0.4 : config.monster.radius * t.size) + config.weapons.hitRadius;
      const u = Math.max(0, Math.min(1, ((t.position.x - ax) * dx + (t.position.z - az) * dz) / len2));
      const px = ax + dx * u - t.position.x;
      const pz = az + dz * u - t.position.z;
      if (px * px + pz * pz > r * r || u >= bestT) continue;
      const y = b.prev.y + (b.pos.y - b.prev.y) * u;
      const height = t.localBox.max.y * t.mesh.scale.y;
      if (y < t.position.y - 0.2 || y > t.position.y + height + 0.3) continue;
      best = t;
      bestT = u;
    }
    return best;
  }

  /** 火箭爆炸：範圍內全部受傷（玩家與同伴不會），火球、煙塵、震動 */
  _explode(pos, d, targets) {
    const w = config.weapons;
    for (const t of targets) {
      if (!t.alive) continue;
      const dist = Math.hypot(t.position.x - pos.x, t.position.z - pos.z);
      if (dist > d.blastRadius + (t.size ?? 1) * 0.4 || Math.abs(t.position.y - pos.y) > d.blastRadius) continue;
      _n.set(t.position.x - pos.x, 0.8, t.position.z - pos.z).normalize();
      this.combat.damageMonster(t, this.progression.gunDamage(d.damage), pos, _n);
    }
    this.dust.burst(pos.x, Math.max(pos.y, heightAt(pos.x, pos.z) + 0.3), pos.z, d.blastRadius * 0.5, 40, 1.6);
    const blast = this.blasts.find((m) => !m.visible) ?? this.blasts[0];
    blast.visible = true;
    blast.position.copy(pos);
    blast.userData.t = 0;
    blast.userData.radius = d.blastRadius;
    this.sfx.play('explosion');
    const dist = this.player.position.distanceTo(pos);
    this.cameraFollow.addTrauma(w.blastTrauma * Math.max(0.2, 1 - dist / 30));
    this.onShot?.(pos.x, pos.z);
  }

  clear() {
    for (const b of this.bullets) b.alive = false;
  }

  // ---------- 畫面 ----------

  render(alpha, dt) {
    const w = config.weapons;
    this.bullets.forEach((b, i) => {
      if (!b.alive) {
        this.mesh.setMatrixAt(i, ZERO);
        return;
      }
      _dir.copy(b.vel).normalize();
      _q.setFromUnitVectors(_z, _dir);
      const rocket = b.def.rocket;
      const len = rocket ? 0.9 : w.tracerLength;
      const width = rocket ? 0.2 : w.tracerWidth;
      _p.lerpVectors(b.prev, b.pos, alpha).addScaledVector(_dir, -len / 2);
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(width, width, len)));
      this.mesh.setColorAt(i, rocket ? this.rocketColor : this.tracerColor);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    this.flashTimer -= dt;
    this.flash.visible = this.flashTimer > 0;
    for (const m of this.blasts) {
      if (!m.visible) continue;
      m.userData.t += dt;
      const k = m.userData.t / w.blastTime;
      if (k >= 1) {
        m.visible = false;
        continue;
      }
      m.scale.setScalar(m.userData.radius * (0.3 + 0.7 * Math.sqrt(k)));
      m.material.opacity = 1 - k;
    }
  }
}

