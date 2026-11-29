import * as THREE from 'three';

/**
 * 木框招牌（Sprite，不受霧影響、永遠面向鏡頭）：冒險者公會、市政府等建築門口上方用。
 * @param {string} text
 * @param {{width?: number}} [opts] width：世界寬度（公尺），高度是寬度的 1/4
 */
export function createSignSprite(text, { width = 3.2 } = {}) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(40, 28, 16, 0.85)';
  ctx.strokeStyle = '#d9b25f';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 112, 24);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f4dc9c';
  ctx.font = 'bold 60px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false }));
  sprite.scale.set(width, width / 4, 1);
  return sprite;
}
