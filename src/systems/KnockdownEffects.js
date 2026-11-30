import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';

const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * 被車撞倒：複製目前的樣子（動畫模型複製骨架與姿勢），往車子前進的方向飛出、倒地，躺一陣子後淡出。
 * - 有「Death」動作的角色（市民、警察）播放倒地動作
 * - 沒有的（魔物）定格姿勢，用 fallTime 往後倒成躺平
 * 只是特效：原本的實體已經移除了。
 */
export class KnockdownEffects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
  }

  /**
   * @param {THREE.Object3D} source 要複製的根物件（動畫模型的 root 或方塊 mesh 的父物件）
   * @param {THREE.Vector3} velocity 車子的速度（飛出方向）
   * @param {THREE.AnimationClip|null} deathClip 有就播放倒地動作
   */
  add(source, velocity, deathClip = null) {
    const k = config.vehicles.knockdown;
    if (this.items.length >= k.maxActive) this._remove(this.items[0]);
    source.updateMatrixWorld(true);
    const obj = cloneSkinned(source);
    source.matrixWorld.decompose(obj.position, obj.quaternion, obj.scale);
    // 每個材質複製一份才能各自淡出
    const materials = [];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.material = o.material.clone();
      materials.push(o.material);
    });
    this.scene.add(obj);
    let mixer = null;
    if (deathClip) {
      mixer = new THREE.AnimationMixer(obj);
      const action = mixer.clipAction(deathClip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.timeScale = 1.6;
      action.play();
    }
    // 往後倒的轉軸：垂直於飛出方向的水平軸
    const dir = new THREE.Vector3(velocity.x, 0, velocity.z);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
    dir.normalize();
    _axis.set(dir.z, 0, -dir.x);
    this.items.push({
      obj,
      mixer,
      materials,
      vel: new THREE.Vector3(velocity.x * k.launchFactor, k.upSpeed, velocity.z * k.launchFactor),
      axis: _axis.clone(),
      startQuat: obj.quaternion.clone(),
      tip: !deathClip, // 沒有倒地動作：自己轉成躺平
      t: 0,
    });
  }

  update(dt) {
    const k = config.vehicles.knockdown;
    for (const it of [...this.items]) {
      it.t += dt;
      it.mixer?.update(dt);
      const p = it.obj.position;
      const ground = heightAt(p.x, p.z);
      // 飛出：重力＋落地後滑行減速
      it.vel.y -= 18 * dt;
      p.addScaledVector(it.vel, dt);
      if (p.y <= ground) {
        p.y = ground;
        it.vel.y = 0;
        const sp = Math.hypot(it.vel.x, it.vel.z);
        const ns = Math.max(0, sp - k.friction * dt);
        if (sp > 0) {
          it.vel.x *= ns / sp;
          it.vel.z *= ns / sp;
        }
      }
      if (it.tip) {
        const a = Math.min(it.t / k.fallTime, 1) * (Math.PI / 2);
        it.obj.quaternion.copy(it.startQuat).premultiply(_q.setFromAxisAngle(it.axis, a));
      }
      const fadeStart = k.lieTime;
      if (it.t > fadeStart) {
        const o = 1 - (it.t - fadeStart) / k.fadeTime;
        for (const m of it.materials) {
          m.transparent = true;
          m.opacity = Math.max(0, o);
        }
        if (o <= 0) this._remove(it);
      }
    }
  }

  _remove(it) {
    this.scene.remove(it.obj);
    for (const m of it.materials) m.dispose();
    this.items.splice(this.items.indexOf(it), 1);
  }

  clear() {
    for (const it of [...this.items]) this._remove(it);
  }
}
