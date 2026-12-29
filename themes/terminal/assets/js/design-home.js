// Terminal home hero: an interactive "test matrix", one cube per post, the newest
// post as the amber focused test. InstancedMesh (one draw call), Unreal bloom on
// capable screens. Separate bundle (vendor/three 0.170.0), home page only.
// Never starts when the reader opted out of motion or WebGL is unavailable:
// the CSS stage (.t-floor) stays as the static picture and all copy is in the DOM.
import * as THREE from '../vendor/three/build/three.module.js';
import { EffectComposer } from '../vendor/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/examples/jsm/postprocessing/OutputPass.js';

const hero = document.querySelector('.t-hero');
const canvas = hero && hero.querySelector('.t-canvas');
const countEl = document.getElementById('t-pass');

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch (_) { return false; }
}

if (hero && canvas && !window.__reduced && hasWebGL()) {
  const start = () => {
    try { initMatrix(); } catch (err) { console.warn('[terminal] matrix disabled:', err); }
  };
  ('requestIdleCallback' in window) ? requestIdleCallback(start, { timeout: 700 }) : setTimeout(start, 200);
}

function initMatrix() {
  const phone = innerWidth < 768 || matchMedia('(pointer: coarse)').matches;
  const total = Math.max(24, Math.min(600, +hero.dataset.posts || 130));
  const COLS = Math.ceil(Math.sqrt(total * 1.25));
  const ROWS = Math.ceil(total / COLS);
  const N = total, GAP = 1.34;
  const scale = Math.max(0.9, Math.max(COLS, ROWS * 1.15) / 19); // mockup framing was tuned for 19 x 16
  // focused (newest) test: front third, centre column
  const FOCUS = Math.min(N - 1, Math.round(ROWS * 0.72) * COLS + Math.floor(COLS / 2));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: phone ? 'low-power' : 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const BG = new THREE.Color('#060a11');
  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.FogExp2(BG, 0.042 / scale);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

  // ---- grid positions (last row centred when it is partial)
  const pos = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / COLS), c = i % COLS;
    const inRow = r === ROWS - 1 ? N - r * COLS : COLS;
    pos[i * 2] = (c - (inRow - 1) / 2) * GAP;
    pos[i * 2 + 1] = (r - (ROWS - 1) / 2) * GAP;
  }
  const fx = pos[FOCUS * 2], fz = pos[FOCUS * 2 + 1];

  // ---- lights: dim teal sky, amber spot on the focused cube, teal rim
  scene.add(new THREE.HemisphereLight('#3fbfb4', '#04060a', 0.28));
  const spot = new THREE.SpotLight('#ffb547', 260, 26, Math.PI / 8.5, 0.65, 1.5);
  spot.position.set(fx, 10, fz + 1);
  spot.target.position.set(fx, 0, fz);
  scene.add(spot, spot.target);
  const rim = new THREE.DirectionalLight('#45d6c9', 0.9);
  rim.position.set(-8, 6, -14);
  scene.add(rim);

  // ---- face texture: dark frame + glowing core
  const tc = document.createElement('canvas');
  tc.width = tc.height = 128;
  const g = tc.getContext('2d');
  g.fillStyle = '#050805'; g.fillRect(0, 0, 128, 128);
  const rad = g.createRadialGradient(64, 64, 6, 64, 64, 80);
  rad.addColorStop(0, '#ffffff'); rad.addColorStop(1, '#8a8a8a');
  g.fillStyle = rad; g.fillRect(9, 9, 110, 110);
  const tex = new THREE.CanvasTexture(tc);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff', map: tex, emissive: '#ffffff', emissiveMap: tex,
    emissiveIntensity: 0.9, roughness: 0.42, metalness: 0.08,
  });
  // per-instance emissive: multiply the emission by the instance colour
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor;\n#endif'
    );
  };
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const PENDING = new THREE.Color('#141c28');
  const PASS = new THREE.Color('#2fd57a');
  const FOCUSC = new THREE.Color('#ffc46b');
  for (let i = 0; i < N; i++) mesh.setColorAt(i, PENDING);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  // ---- floor + faint teal grid
  const floorGeo = new THREE.PlaneGeometry(160, 160);
  const floorMat = new THREE.MeshStandardMaterial({ color: '#070b12', roughness: 0.5, metalness: 0.55 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(GAP * 60, 60, '#45d6c9', '#45d6c9');
  grid.material.transparent = true; grid.material.opacity = 0.07; grid.material.depthWrite = false;
  grid.position.set(GAP / 2, 0.002, 0);
  scene.add(grid);

  // ---- post-processing: bloom only on wide, fine-pointer screens
  let composer = null, bloom = null;
  if (!phone) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.18);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  const boost = composer ? 1 : 1.5; // no bloom: compensate the glow
  if (!composer) { mat.emissiveIntensity = 1.2; FOCUSC.set('#ff9422'); PASS.set('#22d46e'); }

  // ---- state
  const y = new Float32Array(N).fill(0.5);
  const passAt = new Float32Array(N);
  const col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { col[i * 3] = PENDING.r; col[i * 3 + 1] = PENDING.g; col[i * 3 + 2] = PENDING.b; }
  const seed = Float32Array.from({ length: N }, () => Math.random());
  const clock = new THREE.Clock();
  let lastCount = -1;

  function run(origin, delay = 0.6) {
    const t = clock.getElapsedTime() + delay;
    const ox = pos[origin * 2], oz = pos[origin * 2 + 1];
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(pos[i * 2] - ox, pos[i * 2 + 1] - oz);
      passAt[i] = t + d * 0.085 + seed[i] * 0.18;
    }
  }
  run(FOCUS, 0.9);

  // ---- interaction: drag to orbit, click a cube to rerun from it, hover lifts
  const pointer = new THREE.Vector2(0, 0);
  const hit = new THREE.Vector3(999, 0, 999);
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  let hovering = false, dragging = false, downX = 0, downY = 0, moved = 0;
  let yaw = 0.18, pitch = 0.46, yawV = 0, pitchV = 0;

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    hovering = e.pointerType === 'mouse' || dragging;
    if (dragging) {
      const dx = e.clientX - downX, dy = e.clientY - downY;
      moved += Math.abs(dx) + Math.abs(dy);
      yawV -= dx * 0.0045;
      pitchV += dy * 0.003;
      downX = e.clientX; downY = e.clientY;
    }
    schedule();
  });
  canvas.addEventListener('pointerleave', () => { hovering = false; });
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; downX = e.clientX; downY = e.clientY;
    if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId);
  });
  const end = (e) => {
    if (!dragging) return;
    dragging = false;
    if (moved < 6 && e.type === 'pointerup') {
      ray.setFromCamera(pointer, camera);
      const hits = ray.intersectObject(mesh);
      if (hits.length && hits[0].instanceId !== undefined) run(hits[0].instanceId, 0.15);
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // ---- sizing
  let W = 1, H = 1;
  let visible = true, raf = 0, first = true;
  function resize() {
    W = canvas.clientWidth || hero.clientWidth; H = canvas.clientHeight || hero.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // wide: push the matrix right so the copy sits over empty floor; narrow: lift it above the copy
    if (W >= 1024) camera.setViewOffset(W, H, -W * 0.2, 0, W, H);
    else camera.setViewOffset(W, H, 0, H * 0.27, W, H);
    camera.fov = W < 640 ? 46 : 36;
    scene.fog.density = (W < 640 ? 0.026 : 0.04) / scale;
    camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H); bloom.resolution.set(W / 2, H / 2); }
    schedule();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- scroll: camera dolly toward the focused cube
  let scrollP = 0;
  const onScroll = () => { scrollP = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight || 1))); };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- loop; paused off-screen and in hidden tabs
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const target = new THREE.Vector3();

  function frame() {
    raf = 0;
    const t = clock.getElapsedTime();

    yaw += yawV; pitch += pitchV; yawV *= 0.9; pitchV *= 0.9;
    pitch = Math.min(1.12, Math.max(0.28, pitch));
    const drift = Math.sin(t * 0.07) * 0.22;
    const py = hovering && !dragging ? pointer.x * 0.06 : 0;
    const pp = hovering && !dragging ? pointer.y * 0.03 : 0;
    const k = scrollP * scrollP * (3 - 2 * scrollP);
    const dist = (W < 640 ? 25 : 21) * scale * (1 - 0.45 * k);
    const a = yaw + drift + py, b = pitch + pp + k * 0.12;
    target.set(fx * k * 0.8, 0.4, fz * 0.35 + k * (fz * 0.6));
    camera.position.set(
      target.x + Math.sin(a) * Math.cos(b) * dist,
      target.y + Math.sin(b) * dist,
      target.z + Math.cos(a) * Math.cos(b) * dist
    );
    camera.lookAt(target);

    if (hovering) {
      ray.setFromCamera(pointer, camera);
      if (!ray.ray.intersectPlane(plane, hit)) hit.set(999, 0, 999);
    } else hit.set(999, 0, 999);

    let count = 0;
    for (let i = 0; i < N; i++) {
      const x = pos[i * 2], z = pos[i * 2 + 1];
      const d = Math.hypot(x - hit.x, z - hit.z);
      const hov = d < 3.4 ? 1 - d / 3.4 : 0;
      const hv = hov * hov * (3 - 2 * hov);
      const isF = i === FOCUS;
      const since = t - passAt[i];
      const passed = since >= 0;
      if (passed && !isF) count++;
      const pop = passed && since < 0.35 ? Math.sin((since / 0.35) * Math.PI) : 0;
      const wave = Math.sin(t * 1.1 + x * 0.32 + z * 0.24) * 0.07;
      const ty = 0.5 + wave + hv * 0.85 + pop * 0.35 + (isF ? 0.45 + Math.sin(t * 1.8) * 0.06 : 0);
      y[i] += (ty - y[i]) * 0.12;

      let tr, tg, tb;
      if (isF) { const f = (1.35 + Math.sin(t * 2.4) * 0.15) * boost; tr = FOCUSC.r * f; tg = FOCUSC.g * f; tb = FOCUSC.b * f; }
      else if (passed) { const f = (0.62 + seed[i] * 0.22 + hv * 0.9 + pop * 0.9) * boost; tr = PASS.r * f; tg = PASS.g * f; tb = PASS.b * f; }
      else { tr = PENDING.r; tg = PENDING.g; tb = PENDING.b; }
      const j = i * 3;
      col[j] += (tr - col[j]) * 0.18; col[j + 1] += (tg - col[j + 1]) * 0.18; col[j + 2] += (tb - col[j + 2]) * 0.18;
      mesh.instanceColor.setXYZ(i, col[j], col[j + 1], col[j + 2]);

      const sc = 1 + pop * 0.12 + (isF ? 0.06 : 0);
      v.set(x, y[i] * sc, z); s.set(sc, sc, sc);
      q.identity();
      m4.compose(v, q, s);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    if (count !== lastCount && countEl) { lastCount = count; countEl.textContent = count; }

    if (composer) composer.render(); else renderer.render(scene, camera);
    if (first) { first = false; hero.classList.add('is-live'); }
    schedule();
  }
  function schedule() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { rootMargin: '80px' }).observe(hero);
  document.addEventListener('visibilitychange', schedule);

  // the GPU can drop the context (tab in background on phones): fall back to the static stage
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); visible = false; hero.classList.remove('is-live'); });

  schedule();
}
