import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../config.js';
import { heightAt } from '../game/terrain.js';
import { shortestAngle } from '../utils/screenMath.js';
import { addCameraFade } from '../utils/cameraFade.js';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * 一台車：位置、車頭方向（heading，與角色的 yaw 同定義：atan2(dx, dz)）、沿車頭的速度（負值是倒車）。
 * 開法由 VehicleSystem 決定（玩家、路人、警察）。
 * 外型是程式產生的低多邊形：車身（頂點色為白色的部分會乘上 material.color = 車色）、車窗、車燈、輪子；
 * 警車另外有車頂警示燈（紅藍兩個 mesh，自己的材質，閃爍）。
 */
export class Car {
  /**
   * @param {'civilian'|'police'} kind
   * @param {string} color 車身顏色
   */
  constructor(kind, color) {
    this.kind = kind;
    this.object = new THREE.Group();
    this.object.name = `car-${kind}`;
    const geo = kind === 'police' ? policeGeometry() : carGeometry();
    this.material = addCameraFade(new THREE.MeshLambertMaterial({ vertexColors: true, color }), 'car');
    this.body = new THREE.Mesh(geo, this.material);
    this.body.castShadow = true;
    this.object.add(this.body);
    if (kind === 'police') {
      this.lights = ['#ff2a2a', '#2a6aff'].map((c, i) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.3), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
        m.position.set(i === 0 ? -0.26 : 0.26, 1.62, -0.15);
        this.object.add(m);
        return m;
      });
    }
    this.position = new THREE.Vector3();
    this.prevPosition = new THREE.Vector3();
    this.heading = 0;
    this.prevHeading = 0;
    this.speed = 0;
    /** @type {'npc'|'police'|'player'|null} 誰在開 */
    this.driver = null;
    this.route = null; // 路人車：{ road, i, dir }
    this.deployed = false; // 警車：已經放出警察
    this.cooldown = 0;
    this.lightTimer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.wrecked = false;
    this.wreckTimer = 0;
    this.playerOwned = false; // 玩家開過的車：不會報廢
    this.bumpTimer = 0;
  }

  /** 報廢：熄火、變黑、警示燈熄掉（之後由 VehicleSystem 冒煙、淡出） */
  wreck() {
    this.wrecked = true;
    this.wreckTimer = 0;
    this.driver = null;
    this.route = null;
    const w = config.vehicles.wreck;
    this.material.color.lerp(new THREE.Color(w.burntColor), w.burnt);
    if (this.lights) for (const l of this.lights) l.visible = false;
  }

  /** 淡出（0..1） */
  setOpacity(o) {
    this.material.transparent = o < 1;
    this.material.opacity = o;
  }

  get forwardX() {
    return Math.sin(this.heading);
  }

  get forwardZ() {
    return Math.cos(this.heading);
  }

  placeAt(x, z, heading) {
    this.position.set(x, heightAt(x, z), z);
    this.prevPosition.copy(this.position);
    this.heading = this.prevHeading = heading;
    this.speed = 0;
  }

  beginStep() {
    this.prevPosition.copy(this.position);
    this.prevHeading = this.heading;
  }

  /** 前後兩個碰撞圓的中心（寫入 out：[前, 後]） */
  circles(out) {
    const o = config.vehicles.car.circleOffset;
    out[0].set(this.position.x + this.forwardX * o, 0, this.position.z + this.forwardZ * o);
    out[1].set(this.position.x - this.forwardX * o, 0, this.position.z - this.forwardZ * o);
    return out;
  }

  /** 依前後輪與左右的地面高度算出車身傾斜（只影響畫面） */
  endStep() {
    const c = config.vehicles.car;
    const fx = this.forwardX;
    const fz = this.forwardZ;
    const hl = c.length * 0.4;
    const hw = c.width * 0.4;
    const x = this.position.x;
    const z = this.position.z;
    const hf = heightAt(x + fx * hl, z + fz * hl);
    const hb = heightAt(x - fx * hl, z - fz * hl);
    const hr = heightAt(x + fz * hw, z - fx * hw);
    const hL = heightAt(x - fz * hw, z + fx * hw);
    this.position.y = (hf + hb + hr + hL) / 4;
    this.pitch = Math.atan2(hb - hf, hl * 2);
    this.roll = Math.atan2(hL - hr, hw * 2);
  }

  render(alpha, dt) {
    this.object.position.lerpVectors(this.prevPosition, this.position, alpha);
    const h = this.prevHeading + shortestAngle(this.prevHeading, this.heading) * alpha;
    this.object.quaternion.copy(_q.setFromEuler(_e.set(this.pitch, h, this.roll, 'YXZ')));
    if (this.lights && !this.wrecked) {
      this.lightTimer += dt;
      const on = Math.floor(this.lightTimer / config.vehicles.police.lightFlash) % 2 === 0;
      this.lights[0].visible = on;
      this.lights[1].visible = !on;
    }
  }

  dispose() {
    this.object.removeFromParent();
    this.material.dispose();
  }
}

// ---------- 幾何體（區域座標：+z 是車頭、y 朝上；原點在車底中央） ----------

function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** 共用零件：車身（白色 = 乘上車色）、車廂、車窗、車燈、輪子 */
function parts(bodyColor = '#ffffff', cabinColor = '#ffffff') {
  const c = config.vehicles.car;
  const L = c.length;
  const W = c.width;
  const list = [
    paint(new THREE.BoxGeometry(W, 0.62, L).translate(0, 0.62, 0), bodyColor), // 車身
    paint(new THREE.BoxGeometry(W * 0.86, 0.5, L * 0.5).translate(0, 1.18, -0.2), cabinColor), // 車廂
    paint(new THREE.BoxGeometry(W * 0.8, 0.4, 0.05).translate(0, 1.18, L * 0.05 + 0.03), '#202833'), // 前擋風玻璃
    paint(new THREE.BoxGeometry(W * 0.8, 0.4, 0.05).translate(0, 1.18, -0.2 - L * 0.25 - 0.03), '#202833'), // 後窗
    paint(new THREE.BoxGeometry(0.05, 0.36, L * 0.42).translate(W * 0.43 + 0.03, 1.18, -0.2), '#202833'), // 側窗
    paint(new THREE.BoxGeometry(0.05, 0.36, L * 0.42).translate(-W * 0.43 - 0.03, 1.18, -0.2), '#202833'),
    paint(new THREE.BoxGeometry(0.4, 0.16, 0.06).translate(W * 0.32, 0.72, L / 2 + 0.02), '#fff6c8'), // 車頭燈
    paint(new THREE.BoxGeometry(0.4, 0.16, 0.06).translate(-W * 0.32, 0.72, L / 2 + 0.02), '#fff6c8'),
    paint(new THREE.BoxGeometry(0.36, 0.14, 0.06).translate(W * 0.34, 0.72, -L / 2 - 0.02), '#c0201a'), // 尾燈
    paint(new THREE.BoxGeometry(0.36, 0.14, 0.06).translate(-W * 0.34, 0.72, -L / 2 - 0.02), '#c0201a'),
    paint(new THREE.BoxGeometry(W * 0.9, 0.18, 0.12).translate(0, 0.38, L / 2 + 0.04), '#3a3a3a'), // 保險桿
    paint(new THREE.BoxGeometry(W * 0.9, 0.18, 0.12).translate(0, 0.38, -L / 2 - 0.04), '#3a3a3a'),
  ];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      list.push(paint(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 10).rotateZ(Math.PI / 2).translate(sx * (W / 2 - 0.05), 0.36, sz * L * 0.32), '#1c1c1c'));
    }
  }
  return list;
}

let _car = null;
function carGeometry() {
  if (!_car) {
    _car = mergeGeometries(parts());
    _car.computeBoundingSphere();
  }
  return _car;
}

let _police = null;
function policeGeometry() {
  if (!_police) {
    const pc = config.vehicles.police;
    const c = config.vehicles.car;
    // 警車：白車身＋深藍色的車門帶（不乘車色：material.color 設成白色）
    const list = parts(pc.bodyColor, pc.bodyColor);
    list.push(paint(new THREE.BoxGeometry(c.width + 0.02, 0.28, c.length * 0.5).translate(0, 0.62, -0.1), pc.trimColor));
    list.push(paint(new THREE.BoxGeometry(0.9, 0.08, 0.34).translate(0, 1.47, -0.15), '#333333')); // 警示燈座
    _police = mergeGeometries(list);
    _police.computeBoundingSphere();
  }
  return _police;
}
