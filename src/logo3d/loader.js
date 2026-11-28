/* 首页照片右上角的 3D 玻璃 Logo —— 入口（很小，所有页面都会加载）
   页面上先显示静态图 zy-logo-poster.webp；只有条件合适时才在空闲时加载 3D 部分（scene.js + three.js）。
   以下情况一直只显示静态图，不下载 three.js：
     · 系统开了「减少动态效果」
     · 省流量模式 / 2G 网络
     · 低配设备（≤ 2 核或 ≤ 2 GB 内存）
     · 浏览器不支持 WebGL 2
   打包：npm run logo3d（见 scripts/logo3d.mjs），结果在 static/logo3d/。 */

const box = document.getElementById('logo3d');

function canUse3D() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const c = navigator.connection;
  if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return false;
  if ((navigator.hardwareConcurrency || 8) <= 2) return false;
  if (navigator.deviceMemory && navigator.deviceMemory <= 2) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

if (box && canUse3D()) {
  const go = () => import('./scene.js').then((m) => m.start(box)).catch(() => { /* 出错就保留静态图 */ });
  // 等首屏忙完再加载，不和照片、文字抢带宽
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 2000 });
  else setTimeout(go, 400);
}
