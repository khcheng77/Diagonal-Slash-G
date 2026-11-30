import * as THREE from 'three';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { dampFactor, shortestAngle } from '../utils/screenMath.js';
import { AnimatedModel } from './AnimatedModel.js';
import { getMonsterGeometry } from './monsterModels.js';

/**
 * 一隻魔物寶寶：沿用怪物的模型（縮小），位置、移動、朝向、攻擊動作。
 * 找目標、攻擊、成長由 PetSystem 決定。
 */
export class Pet {
  /**
   * @param {string} species config.pets.species 的鍵
   * @param {object|null} modelEntry monsterAssets 的模型；沒有就用方塊版怪物
   */
  constructor(species, modelEntry) {
    this.species = species;
    this.def = config.pets.species[species];
    this.entry = modelEntry;
    this.object = new THREE.Group();
    this.object.name = `pet-${species}`;
    this.anim = null;
    if (modelEntry) {
      this.anim = new AnimatedModel(modelEntry, { scale: modelEntry.scale });
      this.object.add(this.anim.root);
    } else {
      this.block = new THREE.Mesh(getMonsterGeometry(this.def.model), new THREE.MeshLambertMaterial({ vertexColors: true }));
      this.object.add(this.block);
    }
    // 頭上的愛心：長大後外型和敵人一樣，靠它分辨是自己的寶寶
    const top = modelEntry ? modelEntry.box.max.y : getMonsterGeometry(this.def.model).boundingBox.max.y;
    this.heart = heartSprite();
    this.heart.position.y = top + config.pets.heartOffset;
    this.object.add(this.heart);
    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.prevYaw = 0;
    this.cooldown = 0;
    this.attackAnim = 0;
    this.target = null;
    this.scale = 1;
  }

  /** 依成長階段縮放 */
  setScale(s) {
    this.scale = s;
    this.object.scale.setScalar(s);
    this._syncHeart();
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
  }

  /** 往 (tx, tz) 走，距離小於 stopAt 時停下（離得越遠走越快，追得上玩家）；回傳剩餘距離 */
  moveToward(dt, tx, tz, stopAt) {
    const dx = tx - this.position.x;
    const dz = tz - this.position.z;
    const dist = Math.hypot(dx, dz);
    let vx = 0;
    let vz = 0;
    if (dist > stopAt) {
      const speed = this.def.speed * Math.min(1.6, 0.6 + dist / 6);
      vx = (dx / dist) * speed;
      vz = (dz / dist) * speed;
    }
    const k = dampFactor(10, dt);
    this.velocity.x += (vx - this.velocity.x) * k;
    this.velocity.z += (vz - this.velocity.z) * k;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    return dist;
  }

  face(dt, tx, tz) {
    const target = Math.atan2(tx - this.position.x, tz - this.position.z);
    this.yaw += shortestAngle(this.yaw, target) * dampFactor(12, dt);
  }

  endStep(dt) {
    this.position.y = heightAt(this.position.x, this.position.z);
    if (!this.target && Math.hypot(this.velocity.x, this.velocity.z) > 0.3) {
      this.face(dt, this.position.x + this.velocity.x, this.position.z + this.velocity.z);
    }
  }

  triggerAttack() {
    this.attackAnim = config.monsterModels.attackAnimTime;
  }

  animate(dt) {
    if (!this.anim) return;
    const mm = config.monsterModels;
    const c = mm.clips;
    this.attackAnim = Math.max(0, this.attackAnim - dt);
    const speed = Math.hypot(this.velocity.x, this.velocity.z) / Math.max(this.scale, 0.3);
    if (this.attackAnim > 0) this.anim.play(c.attack, 1.4);
    else if (speed < 0.3) this.anim.play(c.idle);
    else if (speed > mm.runThreshold) this.anim.play(c.run, speed / mm.runReferenceSpeed);
    else this.anim.play(c.walk, speed / mm.walkReferenceSpeed);
    this.anim.update(dt);
  }

  render(alpha) {
    this.object.position.lerpVectors(this.prevPosition, this.position, alpha);
    this.object.rotation.y = this.prevYaw + shortestAngle(this.prevYaw, this.yaw) * alpha;
  }

  /** 讓愛心不要跟著體型縮得太小 */
  _syncHeart() {
    this.heart.scale.setScalar(config.pets.heartSize / Math.max(this.scale, 0.45));
  }

  dispose() {
    this.object.removeFromParent();
  }
}

let _heartTex = null;
function heartSprite() {
  if (!_heartTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    ctx.font = '52px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = config.pets.heartColor;
    ctx.strokeStyle = 'rgba(60, 0, 20, 0.8)';
    ctx.lineWidth = 4;
    ctx.strokeText('♥', 32, 36);
    ctx.fillText('♥', 32, 36);
    _heartTex = new THREE.CanvasTexture(c);
    _heartTex.colorSpace = THREE.SRGBColorSpace;
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: _heartTex, depthWrite: false }));
  sprite.name = 'pet-heart';
  return sprite;
}
