// Aurora sky: raw WebGL (no library), one full-screen triangle drawn into a
// fixed, low-resolution canvas behind the page. Separate bundle from main.js
// (layouts/_partials/design/scripts.html).
//
// - Never starts when the reader turned motion off (window.__reduced, set by
//   editorial's inline head script) or when WebGL is unavailable: the CSS sky
//   (body::before in design.css) is the static look and stays underneath.
// - Fades out as the page scrolls past the header and stops rendering once it
//   is invisible; pauses while the tab is hidden.
// - Render target is a fraction of CSS pixels (DPR ignored), smaller on
//   phones, and phones are capped at ~30 fps.

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uGain;
uniform float uLight;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
}
float fbm(vec2 p){
  float v=0.,a=.5;
  for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}
  return v;
}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  float asp=uRes.x/uRes.y;
  vec2 p=vec2((uv.x-.5)*asp,uv.y-.5);
  float t=uTime*.045;
  vec2 m=vec2((uMouse.x-.5)*asp,uMouse.y-.5);

  // domain warp drives the slow, organic drift
  vec2 q=vec2(fbm(p*1.1+vec2(t,-t*.6)),fbm(p*1.1+vec2(5.2-t*.8,1.3+t)));
  vec2 r=vec2(fbm(p*1.6+1.8*q+vec2(1.7,9.2)+t*1.2+m*.35),fbm(p*1.6+1.8*q+vec2(8.3,2.8)-t));

  vec3 cEm=vec3(.16,.86,.58);
  vec3 cTe=vec3(.12,.74,.78);
  vec3 cVi=vec3(.52,.40,.95);
  vec3 cAm=vec3(.98,.66,.30);

  float pull=exp(-pow((p.x-m.x)*1.8,2.))*(m.y+.5)*.12;
  vec3 glow=vec3(0.);
  for(int i=0;i<3;i++){
    float fi=float(i);
    float center=-.3+.12+fi*.16
      +.15*sin(p.x*(1.2+.4*fi)+t*(5.+fi*1.7)+r.y*2.6)
      +.24*(r.x-.5)+pull;
    float d=p.y-center;
    float curtain=smoothstep(-.035,.015,d)*exp(-max(d,0.)*(2.2+fi*.9));
    float n1=noise(vec2(p.x*(9.+fi*5.)+r.x*6.+fi*7.,t*3.+fi));
    float n2=noise(vec2(p.x*34.+r.y*8.+fi*3.,t*5.));
    float rays=pow(.25+.75*n1,2.2)*(.6+.55*n2);
    vec3 base=i==0?cEm:(i==1?mix(cTe,cEm,q.x):cTe);
    vec3 top=i==2?vec3(.85,.42,.9):cVi;
    vec3 c=mix(base,top,smoothstep(.02,.42,d));
    c=mix(c,vec3(.7,1.,.88),smoothstep(.04,0.,abs(d))*.45);
    glow+=c*curtain*rays*(1.05-fi*.22);
  }
  float haze=exp(-pow((p.y+.48)*3.2,2.))*(.35+.65*fbm(p*2.+t));
  glow+=cAm*haze*.22;
  glow+=mix(cTe,cEm,.5)*exp(-length(p-m)*4.)*.07;
  glow*=uGain;

  // night: additive light on deep ink
  vec3 night=mix(vec3(.02,.035,.08),vec3(.012,.018,.05),smoothstep(-.5,.6,p.y))+glow;
  night=1.-exp(-night*1.6);
  night*=1.-.35*pow(length(uv-.5)*1.25,2.);
  // contrast guard: compress the brightest curtains so light text on top
  // keeps WCAG AA for large type (luminance stays under ~0.2)
  float ln=dot(night,vec3(.2126,.7152,.0722));
  if(ln>.15) night*=(.15+(ln-.15)*.25)/ln;

  // dawn: the same curtains as pastel tints on a pale sky (stays light,
  // so dark ink keeps its contrast on top)
  vec3 sky=mix(vec3(.92,.94,.98),vec3(.965,.97,.99),smoothstep(-.5,.6,p.y));
  float s=clamp(max(glow.r,max(glow.g,glow.b)),0.,1.);
  vec3 hue=glow/max(s,.001);
  vec3 dawn=mix(sky,mix(min(hue,vec3(1.)),vec3(.95),.22),smoothstep(0.,.8,s)*.62);

  // and the reverse for dawn: never darker than luminance ~0.6 under dark ink
  float ld=dot(dawn,vec3(.2126,.7152,.0722));
  if(ld<.6) dawn+=vec3(.6-ld);
  vec3 col=mix(night,dawn,uLight);
  col+=(hash(gl_FragCoord.xy+fract(uTime))-.5)/255.;
  gl_FragColor=vec4(col,1.);
}`;

function mount() {
  if (window.__reduced) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'aurora-sky';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) return;

  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT);
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = (n) => gl.getUniformLocation(prog, n);
  const uRes = u('uRes'), uTime = u('uTime'), uMouse = u('uMouse'), uLight = u('uLight');
  const home = document.body.classList.contains('is-home');
  gl.uniform1f(u('uGain'), home ? 1.05 : 0.8);
  if (!home) canvas.classList.add('aurora-sky--band');

  const root = document.documentElement;
  const phone = matchMedia('(max-width: 639px), (pointer: coarse)').matches;
  const scale = phone ? 0.3 : 0.5;
  const frameMs = phone ? 33 : 0;
  const isLight = () => (root.dataset.theme === 'dark' ? 0 : 1);
  let light = isLight(), lightTo = light;
  const mouse = { x: 0.5, y: 0.6, tx: 0.5, ty: 0.6 };
  let raf = 0, last = 0, drawn = 0, time = 18 + Math.random() * 40, opacity = 1;

  const resize = () => {
    const w = Math.max(1, Math.round(innerWidth * scale));
    const h = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(uRes, w, h);
  };
  const draw = () => {
    mouse.x += (mouse.tx - mouse.x) * 0.04;
    mouse.y += (mouse.ty - mouse.y) * 0.04;
    light += (lightTo - light) * 0.08;
    if (Math.abs(lightTo - light) < 0.002) light = lightTo;
    gl.uniform1f(uTime, time);
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.uniform1f(uLight, light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (frameMs && now - drawn < frameMs) return;
    drawn = now;
    time += Math.min(now - last, 50) / 1000;
    last = now;
    draw();
  };
  const running = () => opacity > 0.01 && !document.hidden;
  const start = () => {
    if (raf || !running()) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  // fade with scroll: the sky belongs to the header (home: the hero and its pin)
  const fadeOver = () => innerHeight * (home ? 1.6 : 0.9);
  const onScroll = () => {
    opacity = Math.max(0, Math.min(1, 1 - scrollY / fadeOver()));
    canvas.style.setProperty('--sky-o', opacity.toFixed(3));
    running() ? start() : stop();
  };

  resize();
  draw();
  document.body.prepend(canvas);
  requestAnimationFrame(() => canvas.classList.add('is-live'));
  onScroll();

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { resize(); onScroll(); if (!raf) draw(); }, { passive: true });
  document.addEventListener('visibilitychange', () => (running() ? start() : stop()));
  addEventListener('themechange', () => {
    lightTo = isLight();
    if (!raf) { light = lightTo; draw(); }
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop(); canvas.remove(); });
  if (matchMedia('(pointer: fine)').matches) {
    addEventListener('pointermove', (e) => {
      mouse.tx = e.clientX / innerWidth;
      mouse.ty = 1 - e.clientY / innerHeight;
    }, { passive: true });
  }
  start();
}

// pointer spotlight on glass cards (fine pointers only)
function spotlight() {
  if (window.__reduced || !matchMedia('(pointer: fine)').matches) return;
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.card, .feature, .site-card');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - r.left}px`);
    card.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

mount();
spotlight();
