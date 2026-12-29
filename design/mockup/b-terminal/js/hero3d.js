// Interactive test matrix: 303 passing cubes + 1 focused (amber) cube.
// InstancedMesh, single draw call; bloom only on capable screens.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function initMatrix(canvas, { onCount = () => {}, onLive = () => {} } = {}) {
  const hero = canvas.closest('.hero');
  const COLS = 19, ROWS = 16, N = COLS * ROWS, GAP = 1.34;
  const FOCUS = 12 * COLS + 9;           // row 12 (front third), centre column

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const BG = new THREE.Color('#060a11');
  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.FogExp2(BG, 0.042);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);

  // ---- grid positions
  const pos = new Float32Array(N * 2);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c;
    pos[i * 2] = (c - (COLS - 1) / 2) * GAP;
    pos[i * 2 + 1] = (r - (ROWS - 1) / 2) * GAP;
  }
  const fx = pos[FOCUS * 2], fz = pos[FOCUS * 2 + 1];

  // ---- lights: dim teal sky, amber spotlight on the focused cube, teal rim
  scene.add(new THREE.HemisphereLight('#3fbfb4', '#04060a', 0.28));
  const spot = new THREE.SpotLight('#ffb547', 260, 26, Math.PI / 8.5, 0.65, 1.5);
  spot.position.set(fx, 10, fz + 1);
  spot.target.position.set(fx, 0, fz);
  scene.add(spot, spot.target);
  const rim = new THREE.DirectionalLight('#45d6c9', 0.9);
  rim.position.set(-8, 6, -14);
  scene.add(rim);

  // ---- face texture: dark frame + glowing core (matches the cover renders)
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
  // per-instance emissive: multiply emission by the instance colour
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor;\n#endif'
    );
  };
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const PENDING = new THREE.Color('#141c28');
  const PASS = new THREE.Color('#2fd57a');
  const FOCUSC = new THREE.Color('#ffc46b');
  for (let i = 0; i < N; i++) mesh.setColorAt(i, PENDING);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);

  // ---- floor + faint teal grid between cubes
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(160, 160),
    new THREE.MeshStandardMaterial({ color: '#070b12', roughness: 0.5, metalness: 0.55 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const grid = new THREE.GridHelper(GAP * 60, 60, '#45d6c9', '#45d6c9');
  grid.material.transparent = true; grid.material.opacity = 0.07; grid.material.depthWrite = false;
  grid.position.set(GAP / 2, 0.002, 0);
  scene.add(grid);

  // ---- post-processing
  const wantsBloom = () => innerWidth >= 768 && !matchMedia('(pointer: coarse)').matches;
  let composer = null, bloom = null;
  if (wantsBloom()) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.18);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  // no bloom on small/touch screens: compensate glow
  const boost = composer ? 1 : 1.5;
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

  // ---- interaction
  const pointer = new THREE.Vector2(0, 0);
  const hit = new THREE.Vector3(999, 0, 999);
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  let hovering = false, dragging = false, downX = 0, downY = 0, moved = 0;
  let yaw = 0.18, pitch = 0.46, yawV = 0, pitchV = 0;

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    hovering = true;
    if (dragging) {
      const dx = e.clientX - downX, dy = e.clientY - downY;
      moved += Math.abs(dx) + Math.abs(dy);
      yawV -= dx * 0.0045;
      pitchV += dy * 0.003;
      downX = e.clientX; downY = e.clientY;
    }
  });
  canvas.addEventListener('pointerleave', () => { hovering = false; });
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; moved = 0; downX = e.clientX; downY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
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
  function resize() {
    W = canvas.clientWidth || hero.clientWidth; H = canvas.clientHeight || hero.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // push the matrix to the right on wide screens so copy sits over empty floor
    if (W >= 1024) camera.setViewOffset(W, H, -W * 0.2, 0, W, H);
    else camera.setViewOffset(W, H, 0, H * 0.26, W, H); // narrow: lift the matrix above the copy
    camera.fov = W < 640 ? 46 : 36;
    scene.fog.density = W < 640 ? 0.026 : 0.04; // camera sits further back on phones
    camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(W, H); bloom.resolution.set(W / 2, H / 2); }
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- scroll → camera push
  let scrollP = 0;
  const onScroll = () => { scrollP = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight || 1))); };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---- loop with off-screen / hidden-tab pause
  let visible = true, raf = 0, first = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const target = new THREE.Vector3();

  function frame() {
    raf = 0;
    const t = clock.getElapsedTime();

    // camera orbit (inertia + idle drift + mouse parallax + scroll dolly)
    yaw += yawV; pitch += pitchV; yawV *= 0.9; pitchV *= 0.9;
    pitch = Math.min(1.12, Math.max(0.28, pitch));
    const drift = Math.sin(t * 0.07) * 0.22;
    const py = (hovering && !dragging ? pointer.x * 0.06 : 0);
    const pp = (hovering && !dragging ? pointer.y * 0.03 : 0);
    const k = scrollP * scrollP * (3 - 2 * scrollP);
    const dist = (W < 640 ? 25 : 21) * (1 - 0.45 * k);
    const a = yaw + drift + py, b = pitch + pp + k * 0.12;
    target.set(fx * k * 0.8, 0.4, (fz * 0.35) + k * (fz * 0.6));
    camera.position.set(
      target.x + Math.sin(a) * Math.cos(b) * dist,
      target.y + Math.sin(b) * dist,
      target.z + Math.cos(a) * Math.cos(b) * dist
    );
    camera.lookAt(target);

    // pointer → floor point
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

      // colour: pending → pass, hover brightens; focus stays amber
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
    if (count !== lastCount) { lastCount = count; onCount(count); }

    if (composer) composer.render(); else renderer.render(scene, camera);
    if (first) { first = false; onLive(); }
    schedule();
  }
  function schedule() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; schedule(); }, { rootMargin: '80px' }).observe(hero);
  document.addEventListener('visibilitychange', schedule);
  schedule();

  return { rerun: () => run(FOCUS, 0.1) };
}
