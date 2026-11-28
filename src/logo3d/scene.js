/* 3D 玻璃 Logo —— 渲染部分（由 loader.js 按需加载，和 three.js 一起打包，不依赖任何 CDN）
   · 玻璃：半透明 + 环境反射，画布本身透明，所以网页背景的光晕会直接透过玻璃边缘
   · 环境光：蓝 / 紫 / 青色光板，呼应首页背景；跟随深色 / 浅色主题
   · 动作：轻微浮动和摆动；电脑跟随鼠标倾斜，手机跟随陀螺仪；悬停或点击整圈翻转；加载后自动翻转一次
   · 高光：一盏跟着鼠标 / 手机倾斜移动的点光，扫过玻璃边缘
   · 车灯彩蛋（html.lights-on）：青色圆点像灯一样亮起，并在变暗的页面上方留一个光点；扫过的高光变成暖色
   · 阴影：画在 Logo 后面，随转动角度和浮动高度变化
   · 省电：安静时 30 帧，有动作时 60 帧；不在屏幕内或标签页隐藏时停止渲染 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Color, Vector3,
  DirectionalLight, PointLight, PMREMGenerator, BoxGeometry, PlaneGeometry,
  MeshBasicMaterial, CanvasTexture, ACESFilmicToneMapping, BackSide, DoubleSide,
  CustomBlending, AddEquation, OneFactor, OneMinusSrcAlphaFactor
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const root = document.documentElement;
const coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const follow = (k, dt) => 1 - Math.pow(1 - k, dt * 60);   // 与帧率无关的平滑系数
const isDark = () => {
  const t = root.getAttribute('data-theme');
  return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};

/* 环境贴图：一个暗房间 + 几块彩色光板，只用来产生反射 */
function envScene(dark) {
  const s = new Scene();
  s.add(new Mesh(new BoxGeometry(12, 12, 12), new MeshBasicMaterial({ color: dark ? 0x04050a : 0x8f98ad, side: BackSide })));
  const panel = (w, h, hex, k, x, y, z) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(k), side: DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(5, 2, '#ffffff', 2.6, 0, 3.6, 2.6);              // 顶部柔光箱：玻璃上沿的高光
  panel(1.4, 5, '#3d7bff', 3.2, -4.6, 0.6, 1.2);         // 左侧蓝光
  panel(1.4, 5, '#7c4dff', 2.8, 4.6, -0.4, 1.0);         // 右侧紫光
  panel(4, 1.2, '#20b8a8', 1.4, 0.8, -4.4, 1.4);         // 下方青光
  panel(6, 6, '#2b4fd8', dark ? 0.5 : 0.9, 0, 0, -5);    // 背后的蓝色底光
  return s;
}

/* 柔和的圆形阴影（白色 = 不透明，用作 alphaMap） */
function shadowMap() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#fff'); r.addColorStop(0.45, '#8c8c8c'); r.addColorStop(1, '#000');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export async function start(box) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const cam = new PerspectiveCamera(28, 1, 0.1, 50);
  cam.position.set(0, 0, 6);

  const pmrem = new PMREMGenerator(renderer);
  const envs = {};
  const applyTheme = () => {
    const d = isDark();
    const k = d ? 'dark' : 'light';
    if (!envs[k]) envs[k] = pmrem.fromScene(envScene(d), 0.035).texture;
    scene.environment = envs[k];
    shadow.material.opacity = d ? 0.6 : 0.32;
  };

  const key = new DirectionalLight(0xffffff, 1.4); key.position.set(-2, 3, 4); scene.add(key);
  const sweep = new PointLight(0xdfe9ff, 4, 0, 2); sweep.position.set(0, 0, 2.4); scene.add(sweep);
  const COOL = new Color(0xdfe9ff), WARM = new Color(0xffe2a8);

  const shadow = new Mesh(new PlaneGeometry(2.3, 2.3),
    new MeshBasicMaterial({ color: 0x0b1240, alphaMap: shadowMap(), transparent: true, opacity: 0.6, depthWrite: false }));
  shadow.position.set(0.16, -0.24, -0.9);
  scene.add(shadow);

  /* 模型 */
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(box.dataset.model || '/zy-logo.glb');
  const pivot = new Group(); pivot.add(gltf.scene); scene.add(pivot);
  let dotMat = null; const dots = {};
  pivot.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m.name === 'ZY-ClearGlass') {
      // 网页版玻璃：反射叠加在网页上（预乘混合），只轻微压暗背后的内容
      m.transmission = 0; m.thickness = 0;
      m.color.set('#13224d'); m.roughness = 0.04; m.metalness = 0; m.envMapIntensity = 2.2;
      m.transparent = true; m.opacity = 0.16; m.depthWrite = false;
      m.blending = CustomBlending; m.blendEquation = AddEquation;
      m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor;
      m.blendSrcAlpha = OneFactor; m.blendDstAlpha = OneMinusSrcAlphaFactor;
      o.renderOrder = 2;
    }
    if (m.name === 'ZY-Cyan') {
      dotMat = m; m.emissiveIntensity = 1;
      o.geometry.computeBoundingSphere();
      // 正面的圆点朝向镜头（静止时 z > 0），背面的在另一侧
      const z = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld).z;
      dots[z > 0 ? 'front' : 'back'] = o;
    }
  });
  applyTheme();
  new MutationObserver(() => { applyTheme(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  /* 画布：先透明，第一帧画好后再淡入（CSS .logo3d.live） */
  box.appendChild(renderer.domElement);
  const resize = () => { const s = box.clientWidth; renderer.setSize(s, s, false); };
  resize();
  new ResizeObserver(resize).observe(box);

  /* 车灯彩蛋：圆点的光叠在变暗的页面之上 */
  const lamp = document.createElement('div');
  lamp.className = 'logo3d-lamp'; lamp.setAttribute('aria-hidden', 'true');
  document.body.appendChild(lamp);

  /* 输入：鼠标 / 陀螺仪 */
  let px = innerWidth / 2, py = innerHeight / 2, lastInput = -1e9;
  addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; lastInput = performance.now(); }, { passive: true });

  let tiltX = 0, tiltY = 0, base = null, askTilt = null;
  const onOrient = (e) => {
    if (e.beta == null || e.gamma == null) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.004;      // 慢慢回到当前握持角度
    base.g += (e.gamma - base.g) * 0.004;
    const nx = clamp((e.beta - base.b) / 25, -1, 1), ny = clamp((e.gamma - base.g) / 25, -1, 1);
    if (Math.abs(nx - tiltX) + Math.abs(ny - tiltY) > 0.02) lastInput = performance.now();
    tiltX = nx; tiltY = ny;
  };
  if (coarse && 'DeviceOrientationEvent' in window) {
    const D = window.DeviceOrientationEvent;
    if (typeof D.requestPermission === 'function') {   // iOS：要在用户点击时申请权限
      askTilt = () => { askTilt = null; D.requestPermission().then((s) => { if (s === 'granted') addEventListener('deviceorientation', onOrient); }).catch(() => {}); };
    } else addEventListener('deviceorientation', onOrient);
  }

  /* 翻转 */
  let spin = 0, spinTarget = 0;
  const flip = () => { if (Math.abs(spinTarget - spin) < 0.3) spinTarget += Math.PI * 2; };
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') flip(); });
  box.addEventListener('click', () => { flip(); if (askTilt) askTilt(); });

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(box);

  /* 动画循环 */
  let last = 0, frames = 0, rx = 0, ry = 0, litMix = 0;
  const lightTarget = new Vector3(), tmp = new Vector3();
  renderer.setAnimationLoop((t) => {
    if (!visible || document.hidden) { last = t; return; }
    const lit = root.classList.contains('lights-on');
    const busy = Math.abs(spinTarget - spin) > 0.002 || t - lastInput < 800 || Math.abs((lit ? 1 : 0) - litMix) > 0.002 || frames < 60;
    if (!busy && t - last < 1000 / 30 - 2) return;            // 安静时 30 帧就够
    const dt = clamp((t - last) / 1000, 0.001, 0.1); last = t; frames++;

    const r = box.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let tx, ty;
    if (coarse) {
      tx = tiltX * 0.45; ty = tiltY * 0.7;
      lightTarget.set(tiltY * 2.2, -tiltX * 2.2, 2.4);
    } else {
      tx = clamp((py - cy) / innerHeight, -0.5, 0.5) * 0.8;
      ty = clamp((px - cx) / innerWidth, -0.5, 0.5) * 1.2;
      lightTarget.set(clamp((px - cx) / r.width * 1.6, -3, 3), clamp(-(py - cy) / r.height * 1.6, -3, 3), 2.4);
    }
    const sway = Math.sin(t / 1800) * 0.22;
    spin += (spinTarget - spin) * follow(0.055, dt);
    rx += (tx - rx) * follow(0.1, dt);
    ry += (ty + sway - ry) * follow(0.1, dt);
    pivot.rotation.set(rx, ry + spin, 0);
    pivot.position.y = Math.sin(t / 1400) * 0.06;

    litMix += ((lit ? 1 : 0) - litMix) * follow(0.08, dt);
    sweep.position.lerp(lightTarget, follow(0.15, dt));
    sweep.color.copy(COOL).lerp(WARM, litMix);
    sweep.intensity = 4 + 20 * litMix;
    if (dotMat) dotMat.emissiveIntensity = 1 + 5 * litMix;

    // 阴影：侧过来时变窄，浮起来时变淡
    const cy2 = Math.abs(Math.cos(ry + spin)), cx2 = Math.abs(Math.cos(rx));
    shadow.scale.set(0.18 + 0.82 * cy2, 0.18 + 0.82 * cx2, 1);
    shadow.position.x = 0.16 + Math.sin(ry + spin) * 0.12;

    renderer.render(scene, cam);

    // 车灯模式：把朝向镜头的那个圆点投影到屏幕上，放一个光点
    if (litMix > 0.01) {
      const facing = Math.cos(ry + spin) * Math.cos(rx);
      const d = facing >= 0 ? dots.front : dots.back;
      if (d) {
        tmp.copy(d.geometry.boundingSphere.center).applyMatrix4(d.matrixWorld).project(cam);
        const sx = r.left + (tmp.x + 1) / 2 * r.width, sy = r.top + (1 - tmp.y) / 2 * r.height;
        const k = r.width / 150;
        lamp.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${k.toFixed(3)})`;
        lamp.style.opacity = (litMix * clamp((Math.abs(facing) - 0.15) / 0.45, 0, 1)).toFixed(3);
      }
    } else if (lamp.style.opacity !== '0') lamp.style.opacity = '0';

    if (frames === 2) {
      box.classList.add('live');                       // 淡入 3D，替换静态图
      setTimeout(flip, 900);                           // 入场：自动翻转一次，露出背面
    }
  });
}
