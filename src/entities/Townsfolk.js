import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { dampFactor, shortestAngle } from '../utils/screenMath.js';
import { AnimatedModel } from './AnimatedModel.js';

const HURT_RED = new THREE.Color('#ff2a2a');
const _tint = new THREE.Color();

/**
 * 城裡的一個人：市民（role 'citizen'）或警察（'police'）。
 * 只負責位置、移動、朝向、受傷與動畫；怎麼走、什麼時候逃跑或追捕由 TownsfolkSystem 決定。
 *
 * 斬擊判定與切成兩半沿用怪物的介面：mesh（根物件）＋ localBox（區域座標包圍盒）、hit()、anim、velocity、size。
 * townsfolk 為真，CombatSystem 看到它就交給 TownsfolkSystem 處理（不給經驗、算犯罪）。
 */
export class Townsfolk {
  /**
   * @param {'citizen'|'police'} role
   * @param {{file:string, height:number, tint?:string, attack?:string}} look 模型與色調
   * @param {object|null} modelEntry characterAssets 的模型；沒有就用方塊人
   * @param {{hp:number, speed:number, ranged?:boolean, tint?:THREE.Color, hide?:string[]}} opts
   */
  constructor(role, look, modelEntry, opts) {
    this.townsfolk = true;
    this.role = role;
    this.look = look;
    this.ranged = !!opts.ranged;
    this.maxHp = opts.hp;
    this.hp = opts.hp;
    this.speed = opts.speed;
    this.size = 1;
    this.alive = true;
    this.rising = false; // 與怪物相容（同伴、斬擊判定會讀）
    this.tint = opts.tint ?? new THREE.Color(look.tint ?? '#ffffff');
    // 警察制服：微微發藍光（look.glow）
    this.glow = look.glow ? new THREE.Color(look.glow) : new THREE.Color(0, 0, 0);
    this.glowIntensity = look.glow ? config.townsfolk.police.glowIntensity : 0;

    this.mesh = new THREE.Group();
    this.mesh.name = `townsfolk-${role}`;
    const h = look.height;
    this.localBox = new THREE.Box3(new THREE.Vector3(-0.38, 0, -0.32), new THREE.Vector3(0.38, h, 0.32));
    /** @type {AnimatedModel|null} */
    this.anim = null;
    if (modelEntry) {
      this.anim = new AnimatedModel(modelEntry, { scale: h / modelEntry.rawHeight, hide: opts.hide });
      this.mesh.add(this.anim.root);
      this.material = this.anim.material;
    } else {
      const body = new THREE.Mesh(blockFigure(h), new THREE.MeshLambertMaterial({ vertexColors: true, color: this.tint }));
      this.mesh.add(body);
      this.body = body;
      this.material = body.material;
    }

    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.prevYaw = this.yaw;

    // AI 狀態（TownsfolkSystem 使用）
    this.state = 'walk'; // 市民：walk／idle／flee；警察：chase
    this.stateTimer = 0;
    this.cooldown = 0;
    this.attackAnim = 0;
    this.flashTimer = 0;
    this.route = null; // 市民：{ road, i, dir, lane }
    this.fleeFrom = new THREE.Vector3();
  }

  placeAt(x, z) {
    this.position.set(x, heightAt(x, z), z);
    this.prevPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
  }

  beginStep(dt) {
    this.prevPosition.copy(this.position);
    this.prevYaw = this.yaw;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.stateTimer -= dt;
  }

  /** 以 speed 往 (tx, tz) 走，距離小於 stopAt 時停下；回傳剩餘距離 */
  moveToward(dt, tx, tz, speed, stopAt = 0.3) {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const dist = Math.hypot(dx, dz);
    const want = dist > stopAt ? speed : 0;
    this._steer(dt, dist > 1e-6 ? (dx / dist) * want : 0, dist > 1e-6 ? (dz / dist) * want : 0);
    return dist;
  }

  /** 往 (dx, dz) 方向（不必是單位向量）以 speed 移動 */
  moveDir(dt, dx, dz, speed) {
    const len = Math.hypot(dx, dz) || 1;
    this._steer(dt, (dx / len) * speed, (dz / len) * speed);
  }

  stop(dt) {
    this._steer(dt, 0, 0);
  }

  _steer(dt, vx, vz) {
    const k = dampFactor(9, dt);
    this.velocity.x += (vx - this.velocity.x) * k;
    this.velocity.z += (vz - this.velocity.z) * k;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
  }

  face(dt, tx, tz) {
    const target = Math.atan2(tx - this.position.x, tz - this.position.z);
    this.yaw += shortestAngle(this.yaw, target) * dampFactor(12, dt);
  }

  endStep(dt, facingTarget = null) {
    this.position.y = heightAt(this.position.x, this.position.z);
    if (facingTarget) this.face(dt, facingTarget.x, facingTarget.z);
    else if (Math.hypot(this.velocity.x, this.velocity.z) > 0.3) this.face(dt, this.position.x + this.velocity.x, this.position.z + this.velocity.z);
  }

  /** 被打：扣血、往後退、閃紅；回傳是否倒下 */
  hit(damage, fromX, fromZ) {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashTimer = config.monster.hitFlashTime * 2;
    const dx = this.position.x - fromX;
    const dz = this.position.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.velocity.x += (dx / len) * config.monster.hitKnockback;
    this.velocity.z += (dz / len) * config.monster.hitKnockback;
    if (this.hp <= 0) this.alive = false;
    return !this.alive;
  }

  triggerAttack() {
    this.attackAnim = config.characterModels.attackAnimTime;
  }

  animate(dt) {
    if (!this.anim) return;
    const c = config.characterModels;
    this.attackAnim = Math.max(0, this.attackAnim - dt);
    if (this.flashTimer > 0) this.anim.play(c.clips.hit);
    else if (this.attackAnim > 0 && this.look.attack) this.anim.play(this.look.attack, 1.3);
    else {
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      if (speed < 0.3) this.anim.play(c.clips.idle);
      else if (speed > c.runThreshold) this.anim.play(c.clips.run, speed / c.runReferenceSpeed);
      else this.anim.play(c.clips.walk, speed / c.walkReferenceSpeed);
    }
    this.anim.update(dt);
  }

  render(alpha) {
    this.mesh.position.lerpVectors(this.prevPosition, this.position, alpha);
    this.mesh.rotation.y = this.prevYaw + shortestAngle(this.prevYaw, this.yaw) * alpha;
    _tint.copy(this.tint);
    if (this.anim) {
      if (this.flashTimer > 0) this.anim.setLook(_tint, HURT_RED, 0.35);
      else this.anim.setLook(_tint, this.glow, this.glowIntensity);
    } else {
      this.material.emissive.copy(this.flashTimer > 0 ? HURT_RED : this.glow);
      this.material.emissiveIntensity = this.flashTimer > 0 ? 1 : this.glowIntensity || 1;
    }
  }
}

/** 方塊人（模型載入失敗時）：腳、身體、頭，頂點色乘上色調 */
let _blockGeo = null;
function blockFigure(height) {
  if (!_blockGeo) {
    const paint = (geo, color) => {
      const c = new THREE.Color(color);
      const g = geo.index ? geo.toNonIndexed() : geo;
      const arr = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return g;
    };
    _blockGeo = mergeGeometries([
      paint(new THREE.BoxGeometry(0.5, 0.8, 0.3).translate(0, 0.4, 0), '#4a3b2a'),
      paint(new THREE.BoxGeometry(0.62, 0.7, 0.36).translate(0, 1.15, 0), '#ffffff'),
      paint(new THREE.BoxGeometry(0.36, 0.36, 0.36).translate(0, 1.7, 0), '#e8c39e'),
    ]);
    _blockGeo.computeBoundingBox();
  }
  const g = _blockGeo.clone();
  g.scale(1, height / 1.88, 1);
  return g;
}
