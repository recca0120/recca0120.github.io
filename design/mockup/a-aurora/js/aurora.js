// Aurora shader: raw WebGL, one full-screen triangle, rendered at reduced resolution.
// Pauses when the tab is hidden or the canvas scrolls off-screen.
// prefers-reduced-motion: renders a single still frame.

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const FRAG = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uGain;
uniform float uShift;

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

  // deep ink base
  vec3 col=mix(vec3(.02,.035,.08),vec3(.012,.018,.05),smoothstep(-.5,.6,p.y));

  vec3 cEm=vec3(.16,.86,.58);   // emerald
  vec3 cTe=vec3(.12,.74,.78);   // teal
  vec3 cVi=vec3(.52,.40,.95);   // violet
  vec3 cAm=vec3(.98,.66,.30);   // amber

  // mouse pulls the curtains a little toward the pointer
  float pull=exp(-pow((p.x-m.x)*1.8,2.))*(m.y+.5)*.12;

  for(int i=0;i<3;i++){
    float fi=float(i);
    float center=-.3+uShift+fi*.16
      +.15*sin(p.x*(1.2+.4*fi)+t*(5.+fi*1.7)+r.y*2.6)
      +.24*(r.x-.5)+pull;
    float d=p.y-center;
    // sharp lower edge, long luminous tail upward: the curtain shape
    float curtain=smoothstep(-.035,.015,d)*exp(-max(d,0.)*(2.2+fi*.9));
    // vertical rays, folded for contrast
    float n1=noise(vec2(p.x*(9.+fi*5.)+r.x*6.+fi*7.,t*3.+fi));
    float n2=noise(vec2(p.x*34.+r.y*8.+fi*3.,t*5.));
    float rays=pow(.25+.75*n1,2.2)*(.6+.55*n2);
    // green at the base, violet/magenta higher up, like a real aurora
    vec3 base=i==0?cEm:(i==1?mix(cTe,cEm,q.x):cTe);
    vec3 top=i==2?vec3(.85,.42,.9):cVi;
    vec3 c=mix(base,top,smoothstep(.02,.42,d));
    c=mix(c,vec3(.7,1.,.88),smoothstep(.04,0.,abs(d))*.45);
    col+=c*curtain*rays*(1.05-fi*.22);
  }

  // warm amber haze near the horizon, like the cover renders
  float haze=exp(-pow((p.y+.48)*3.2,2.))*(.35+.65*fbm(p*2.+t));
  col+=cAm*haze*.22;
  // faint glow around the pointer
  col+=mix(cTe,cEm,.5)*exp(-length(p-m)*4.)*.07;

  col*=uGain;
  col=1.-exp(-col*1.6);                       // soft tonemap
  col*=1.-.35*pow(length(uv-.5)*1.25,2.);      // vignette
  col+=(hash(gl_FragCoord.xy+fract(uTime))-.5)/255.; // dither against banding
  gl_FragColor=vec4(col,1.);
}`;

export function mountAurora(canvas, { scale = 0.5, gain = 1, shift = 0, interactive = true } = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) return null;

  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uMouse = gl.getUniformLocation(prog, 'uMouse');
  gl.uniform1f(gl.getUniformLocation(prog, 'uGain'), gain);
  gl.uniform1f(gl.getUniformLocation(prog, 'uShift'), shift);

  const mouse = { x: 0.5, y: 0.55, tx: 0.5, ty: 0.55 };
  let visible = true, raf = 0, last = performance.now(), time = 18 + Math.random() * 40;

  const resize = () => {
    const w = Math.max(1, Math.round(canvas.clientWidth * scale));
    const h = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(uRes, w, h);
  };

  const draw = () => {
    mouse.x += (mouse.tx - mouse.x) * 0.04;
    mouse.y += (mouse.ty - mouse.y) * 0.04;
    gl.uniform1f(uTime, time);
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const loop = (now) => {
    time += Math.min(now - last, 50) / 1000;
    last = now;
    draw();
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (reduce || raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  resize();
  draw();
  canvas.classList.add('is-live');

  new ResizeObserver(() => { resize(); if (!raf) draw(); }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  if (interactive && !reduce) {
    addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = (e.clientX - r.left) / r.width;
      mouse.ty = 1 - (e.clientY - r.top) / r.height;
    }, { passive: true });
  }
  start();
  return { start, stop };
}
