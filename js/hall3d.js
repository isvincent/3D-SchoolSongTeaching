/* =========================================================
   楊中 3D 音樂廳 — Three.js 場景 ＋ Tone.js 音訊 ＋ GSAP 動畫
   與 app.js 透過 window.YMHS 與 ymhs:* 事件連動：
   播放校歌時合唱團開口唱、指揮打拍、LED 大螢幕顯示同步歌詞、
   燈光與頻譜儀表隨音樂變化。
   ========================================================= */
(async function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const host = $('#hall');
  if (!host) return;
  const Y = window.YMHS || null;
  const SONGS = window.SONGS;
  const t = (k, v) => (Y ? Y.t(k, v) : k);
  const lang = () => (Y ? Y.lang() : 'zh');
  const frame = $('#hallFrame');
  const loading = $('#hallLoading');
  const setLoad = (p, m) => { $('#hallLoadBar').style.width = p + '%'; if (m) $('#hallLoadMsg').textContent = m; };
  const fail = msg => { loading.classList.add('is-fail'); $('#hallLoadMsg').textContent = msg || t('hallFail'); host.classList.add('no3d'); };

  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) { fail(t('toastNo3d')); return; }

  /* ---------- 載入 Three.js 模組 ---------- */
  let THREE, OrbitControls, RoomEnvironment;
  try {
    setLoad(12, 'Three.js r170');
    THREE = await import('three');
    setLoad(40, 'OrbitControls / RoomEnvironment');
    const [oc, re] = await Promise.all([
      import('three/addons/controls/OrbitControls.js'),
      import('three/addons/environments/RoomEnvironment.js')
    ]);
    OrbitControls = oc.OrbitControls; RoomEnvironment = re.RoomEnvironment;
  } catch (e) { console.warn('[hall3d]', e); fail(); return; }

  const coarse = matchMedia('(pointer: coarse)').matches;
  const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const LOW = coarse || innerWidth < 760 || (navigator.hardwareConcurrency || 4) <= 4;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const G = window.gsap || null;
  const SONG_META = { anthem: { bpm: 120, key: 'F', timp: [87.31, 130.81] }, meigang: { bpm: 56, key: 'C', timp: [65.41, 98.0] } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const fmt = s => { if (!isFinite(s)) s = 0; return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const soundOK = () => !Y || Y.SFX.isEnabled();

  /* ---------- 補間動畫：優先 GSAP，失敗時用內建簡易版 ---------- */
  function tween(obj, vars) {
    if (G) return G.to(obj, vars);
    const dur = (vars.duration == null ? 0.5 : vars.duration) * 1000;
    const skip = ['duration', 'delay', 'repeat', 'yoyo'];
    const keys = Object.keys(vars).filter(k => typeof vars[k] === 'number' && !skip.includes(k));
    const from = {}; let t0 = null;
    const ease = x => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
    const step = ts => {
      if (t0 === null) { t0 = ts; keys.forEach(k => { from[k] = obj[k]; }); }
      const p = Math.min(1, (ts - t0) / Math.max(1, dur)), e = ease(p);
      keys.forEach(k => { obj[k] = from[k] + (vars[k] - from[k]) * e; });
      if (vars.onUpdate) vars.onUpdate();
      if (p < 1) requestAnimationFrame(step); else if (vars.onComplete) vars.onComplete();
    };
    setTimeout(() => requestAnimationFrame(step), (vars.delay || 0) * 1000);
    return { kill() {} };
  }
  const killTweens = o => { if (G) G.killTweensOf(o); };

  /* ---------- 渲染器、場景、鏡頭 ---------- */
  setLoad(52, 'Renderer');
  const wrap = $('#hallCanvas');
  const renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !LOW;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);
  const canvas = renderer.domElement;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08040b);
  scene.fog = new THREE.Fog(0x08040b, 48, 110);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;

  const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 240);
  camera.position.set(0, 9, 40);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 4.5, -12);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.2;
  controls.maxDistance = 50;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = coarse ? 0.65 : 0.85;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.update();

  /* ---------- 程序化貼圖 ---------- */
  function makeTex(w, h, draw, rx = 1, ry = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(rx, ry);
    tx.anisotropy = 8;
    return tx;
  }
  const grain = (c, w, h, n, a) => { for (let i = 0; i < n; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * a})`; c.fillRect(Math.random() * w, Math.random() * h, rnd(20, 120), 1); } };
  const panelTex = makeTex(512, 512, (c, w, h) => {
    for (let i = 0; i < 8; i++) {
      const g = c.createLinearGradient(i * 64, 0, i * 64 + 64, 0);
      g.addColorStop(0, '#6a3b22'); g.addColorStop(0.5, '#7d4a2b'); g.addColorStop(1, '#55301b');
      c.fillStyle = g; c.fillRect(i * 64, 0, 64, h);
      c.fillStyle = '#1c0d07'; c.fillRect(i * 64, 0, 3, h);
    }
    grain(c, w, h, 900, 0.14);
    c.fillStyle = 'rgba(212,170,72,.55)'; c.fillRect(0, 250, w, 6);
  }, 8, 2);
  const plankTex = makeTex(512, 512, (c, w, h) => {
    for (let r = 0; r < 16; r++) {
      const off = (r % 3) * 140;
      for (let k = -1; k < 3; k++) {
        const l = 34 + Math.random() * 14;
        c.fillStyle = `hsl(28,${45 + Math.random() * 10}%,${l}%)`;
        c.fillRect(off + k * 256, r * 32, 256, 32);
        c.fillStyle = 'rgba(60,30,10,.35)'; c.fillRect(off + k * 256, r * 32, 1, 32);
      }
      c.fillStyle = 'rgba(40,20,8,.55)'; c.fillRect(0, r * 32, w, 1);
    }
    grain(c, w, h, 1400, 0.12);
  }, 6, 3);
  const carpetTex = makeTex(256, 256, (c, w, h) => {
    c.fillStyle = '#3a0d2c'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(214,170,74,.28)';
    for (let y = 0; y < h; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < w; x += 32) { c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 5, y); c.lineTo(x, y + 5); c.lineTo(x - 5, y); c.fill(); }
  }, 14, 14);
  const beamAlpha = makeTex(8, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#555'); g.addColorStop(1, '#000');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  beamAlpha.colorSpace = THREE.NoColorSpace;
  const cycTex = makeTex(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h * 0.75, 10, w / 2, h * 0.6, w * 0.75);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#000000'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const blossomTex = makeTex(64, 64, (c, w) => {
    c.translate(w / 2, w / 2);
    for (let k = 0; k < 5; k++) { c.rotate(Math.PI * 2 / 5); c.fillStyle = k % 2 ? '#ff9db1' : '#ffc1cf'; c.beginPath(); c.ellipse(0, -13, 9, 13, 0, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = '#ffd86b'; c.beginPath(); c.arc(0, 0, 5, 0, Math.PI * 2); c.fill();
  });
  const noteTex = ['♪', '♫', '♬'].map(ch => makeTex(64, 64, (c, w) => {
    c.fillStyle = '#ffd77a'; c.font = 'bold 52px serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = '#ff9f43'; c.shadowBlur = 10; c.fillText(ch, w / 2, w / 2 + 2);
  }));

  /* ---------- 材質 ---------- */
  const std = o => new THREE.MeshStandardMaterial(o);
  const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
  const M = {
    gold: std({ color: 0xd9ab4a, metalness: 1, roughness: 0.24 }),
    goldDark: std({ color: 0x9a7430, metalness: 0.9, roughness: 0.38 }),
    velvet: new THREE.MeshPhysicalMaterial({ color: 0x780c25, roughness: 0.82, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(0xff6f8e), side: THREE.DoubleSide }),
    seat: new THREE.MeshPhysicalMaterial({ color: 0x5a1a5f, roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xd99af0) }),
    wall: std({ map: panelTex, roughness: 0.62 }),
    floor: std({ map: plankTex, roughness: 0.42 }),
    carpet: std({ map: carpetTex, roughness: 1 }),
    plaster: std({ color: 0x2b1323, roughness: 0.92 }),
    stageBox: std({ color: 0x120c12, roughness: 0.85 }),
    black: std({ color: 0x0b0a0d, roughness: 0.75 }),
    pianoBlack: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04 }),
    ivory: std({ color: 0xf5f0e2, roughness: 0.35 }),
    ebony: std({ color: 0x111014, roughness: 0.32 }),
    copper: std({ color: 0xc8703c, metalness: 1, roughness: 0.28 }),
    membrane: std({ color: 0xf0e8d2, roughness: 0.8 }),
    silver: std({ color: 0xdedde6, metalness: 1, roughness: 0.2 }),
    wood: std({ color: 0x6b3a1f, roughness: 0.5 }),
    white: std({ color: 0xd9d4cb, roughness: 0.7 }),
    deskTop: std({ color: 0x1b1b22, roughness: 0.4, metalness: 0.3 }),
    warmGlow: glow(3.2, 2.4, 1.4),
    lampGlow: glow(2.6, 1.9, 1.1),
    exitGlow: null,
    cyc: new THREE.MeshBasicMaterial({ map: cycTex, color: 0x5b1e7a })
  };
  const matCache = new Map();
  const mc = (hex, rough = 0.7) => { const k = hex + ':' + rough; if (!matCache.has(k)) matCache.set(k, std({ color: hex, roughness: rough })); return matCache.get(k); };

  /* ---------- 幾何小工具 ---------- */
  const shadow = (m, cast = true, recv = true) => { m.castShadow = cast && !LOW; m.receiveShadow = recv && !LOW; return m; };
  function add(geo, mat, x, y, z, parent = scene) { const m = shadow(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); parent.add(m); return m; }
  const box = (w, h, d, mat, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const cyl = (rt, rb, h, mat, x, y, z, parent, seg = 24) => add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, parent);

  /* ---------- 互動登錄 ---------- */
  const hits = [];
  function clickable(obj, tip, act) {
    obj.userData.hit = { tip, act };
    obj.traverse(o => { if (o.isMesh) hits.push(o); });
    return obj;
  }

  const STAGE_Y = 1.2;
  const ROWS = 14, rowZ = r => -2.2 + r * 1.2, rowY = r => r * 0.34;

  /* =========================================================
     建築：觀眾席、舞台、鏡框台口、牆面、天花板、包廂、二樓
     ========================================================= */
  setLoad(60, 'Architecture');
  // 觀眾席地板與階梯
  add(new THREE.PlaneGeometry(34, 23).rotateX(-Math.PI / 2), M.carpet, 0, 0, 3.7).receiveShadow = !LOW;
  for (let r = 1; r < ROWS; r++) {
    const h = rowY(r);
    const tier = box(34, h, 1.2, M.carpet, 0, h / 2, rowZ(r));
    tier.castShadow = false;
    box(34, 0.04, 0.05, M.goldDark, 0, h + 0.01, rowZ(r) - 0.6).castShadow = false;
  }
  // 舞台與弧形台唇
  const stageMats = [M.stageBox, M.stageBox, M.floor, M.stageBox, M.wood, M.stageBox];
  const stage = shadow(new THREE.Mesh(new THREE.BoxGeometry(30, STAGE_Y, 14), stageMats), false, true);
  stage.position.set(0, STAGE_Y / 2, -15); scene.add(stage);
  const apron = shadow(new THREE.Mesh(new THREE.CylinderGeometry(14, 14, STAGE_Y, 64, 1, false, -Math.PI / 2, Math.PI), [M.wood, M.floor, M.floor]), false, true);
  apron.scale.z = 0.2; apron.position.set(0, STAGE_Y / 2, -8); scene.add(apron);
  const apronRim = new THREE.Mesh(new THREE.TorusGeometry(14, 0.06, 8, 64, Math.PI), M.gold);
  apronRim.rotation.x = Math.PI / 2; apronRim.scale.y = 0.2; apronRim.position.set(0, STAGE_Y, -8); scene.add(apronRim);
  // 台口腳燈
  const footGeo = new THREE.BoxGeometry(0.22, 0.06, 0.12);
  for (let i = 0; i < 17; i++) {
    const a = -Math.PI / 2 + (i + 0.5) * Math.PI / 17;
    const f = new THREE.Mesh(footGeo, M.warmGlow);
    f.position.set(Math.sin(a) * 13.6, STAGE_Y + 0.04, -8 + Math.cos(a) * 13.6 * 0.2);
    f.rotation.y = a; scene.add(f);
  }
  // 舞台內部牆面與天幕
  box(34, 17.5, 0.5, M.plaster, 0, 8.75, -22.25).castShadow = false;
  box(0.5, 17.5, 14.5, M.plaster, -15.25, 8.75, -15).castShadow = false;
  box(0.5, 17.5, 14.5, M.plaster, 15.25, 8.75, -15).castShadow = false;
  const cyc = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), M.cyc);
  cyc.position.set(0, 9, -21.95); scene.add(cyc);

  // 觀眾席側牆、後牆、天花板
  const wallL = box(0.6, 17.5, 42, M.wall, -17.3, 8.75, 13.4); wallL.castShadow = false;
  const wallR = box(0.6, 17.5, 42, M.wall, 17.3, 8.75, 13.4); wallR.castShadow = false;
  box(35, 17.5, 0.6, M.wall, 0, 8.75, 34.3).castShadow = false;
  const ceil = add(new THREE.PlaneGeometry(35, 57).rotateX(Math.PI / 2), M.plaster, 0, 17.5, 6);
  ceil.castShadow = false;
  // 天花板金色格柵與嵌燈
  for (let z = -6; z <= 32; z += 4) box(34, 0.12, 0.18, M.goldDark, 0, 17.4, z).castShadow = false;
  for (let x = -16; x <= 16; x += 4) box(0.18, 0.12, 40, M.goldDark, x, 17.4, 13).castShadow = false;
  const dl = new THREE.InstancedMesh(new THREE.CircleGeometry(0.16, 12).rotateX(Math.PI / 2), M.lampGlow, 90);
  { const d = new THREE.Object3D(); let n = 0;
    for (let x = -14; x <= 14; x += 4) for (let z = -4; z <= 32 && n < 90; z += 4) { d.position.set(x + 2, 17.36, z + 2); d.updateMatrix(); dl.setMatrixAt(n++, d.matrix); }
    dl.count = n; scene.add(dl); }
  // 聲學反射雲板
  [-11, 11].forEach(x => [0, 6, 12].forEach(z => {
    const p = box(5, 0.18, 4, M.wall, x, 15.6, z); p.rotation.z = x < 0 ? 0.18 : -0.18; p.rotation.x = 0.08; p.castShadow = false;
  }));

  // 牆面金色壁柱與壁燈
  const sconces = [];
  [-1, 1].forEach(s => {
    for (let z = -4; z <= 32; z += 6) {
      box(0.3, 17, 0.7, M.goldDark, s * 16.9, 8.5, z).castShadow = false;
      const zc = z + 3; if (zc > 33) continue;
      box(0.18, 0.5, 0.3, M.gold, s * 16.92, 4.2, zc).castShadow = false;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), M.lampGlow);
      b.position.set(s * 16.7, 4.6, zc); scene.add(b); sconces.push(b);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.3, 14, 1, true), M.goldDark);
      shade.position.set(s * 16.7, 4.75, zc); scene.add(shade);
    }
  });

  // 兩側包廂（兩層 × 三間）
  const loges = [];
  [-1, 1].forEach(s => [5.8, 9.6].forEach(y => [1, 5.6, 10.2].forEach(z => {
    box(1.9, 0.22, 3.4, M.plaster, s * 16.1, y, z);
    box(0.16, 1.0, 3.4, M.velvet, s * 15.2, y + 0.55, z);
    const rail = cyl(0.06, 0.06, 3.5, M.gold, s * 15.2, y + 1.1, z); rail.rotation.x = Math.PI / 2;
    box(0.1, 0.3, 3.4, M.gold, s * 15.12, y - 0.05, z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M.lampGlow);
    lamp.position.set(s * 16.8, y + 1.5, z + 1.2); scene.add(lamp); sconces.push(lamp);
    loges.push({ x: s * 16.2, y: y + 0.11, z });
  })));

  // 鏡框台口
  box(3.3, 17.5, 1.2, M.plaster, -15.65, 8.75, -8).castShadow = false;
  box(3.3, 17.5, 1.2, M.plaster, 15.65, 8.75, -8).castShadow = false;
  box(28, 5, 1.2, M.plaster, 0, 15, -8).castShadow = false;
  box(0.36, 12.5, 0.34, M.gold, -14.02, 6.25, -7.32);
  box(0.36, 12.5, 0.34, M.gold, 14.02, 6.25, -7.32);
  box(28.4, 0.4, 0.34, M.gold, 0, 12.5, -7.32);
  box(28.4, 0.18, 0.3, M.goldDark, 0, 17.1, -7.32);
  [-1, 1].forEach(s => {
    cyl(0.42, 0.48, 0.5, M.gold, s * 14.5, 0.25, -6.9);
    cyl(0.32, 0.36, 11.4, M.goldDark, s * 14.5, 6.2, -6.9, scene, 16);
    box(1.0, 0.5, 1.0, M.gold, s * 14.5, 12.1, -6.9);
    const orn = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.07, 8, 24), M.gold);
    orn.position.set(s * 14.5, 12.65, -6.6); scene.add(orn);
  });

  // 觀眾席後方大廳牆、門、出口燈
  box(34, 6, 0.5, M.wall, 0, 3, 15.2).castShadow = false;
  [-8, 8].forEach(x => {
    box(2, 2.8, 0.12, M.wood, x, 1.4 + rowY(ROWS - 1) * 0, 14.92);
    box(0.06, 0.5, 0.06, M.gold, x + 0.5, 1.3, 14.84); box(0.06, 0.5, 0.06, M.gold, x - 0.5, 1.3, 14.84);
  });
  const exitTex = makeTex(256, 96, (c, w, h) => {
    c.fillStyle = '#073d1d'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7dffa8'; c.font = 'bold 54px "Noto Sans TC", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('出口 EXIT', w / 2, h / 2 + 2);
  });
  M.exitGlow = new THREE.MeshBasicMaterial({ map: exitTex, color: new THREE.Color(1.6, 1.6, 1.6) });
  [-8, 8].forEach(x => add(new THREE.PlaneGeometry(1.4, 0.52), M.exitGlow, x, 3.3, 14.93).rotation.y = Math.PI);

  // 二樓（樓座）
  const BAL_Y = 6.2;
  box(34, 0.5, 19, M.plaster, 0, BAL_Y - 0.25, 24.8);
  box(34, 1.0, 0.2, M.velvet, 0, BAL_Y + 0.5, 15.4);
  const brail = cyl(0.07, 0.07, 34, M.gold, 0, BAL_Y + 1.05, 15.4); brail.rotation.z = Math.PI / 2;
  box(34, 0.22, 0.24, M.gold, 0, BAL_Y - 0.4, 15.35);
  const BROWS = 6, bRowZ = r => 16.4 + r * 1.25, bRowY = r => BAL_Y + r * 0.42;
  for (let r = 1; r < BROWS; r++) { const h = r * 0.42; box(34, h, 1.25, M.carpet, 0, BAL_Y + h / 2, bRowZ(r)).castShadow = false; }
  box(34, (BROWS - 1) * 0.42, 34.3 - bRowZ(BROWS - 1) - 0.6, M.carpet, 0, BAL_Y + (BROWS - 1) * 0.21, (34 + bRowZ(BROWS - 1) + 0.6) / 2).castShadow = false;

  /* ---------- 座椅（InstancedMesh）與觀眾 ---------- */
  setLoad(66, 'Seats & audience');
  const seatSpots = [];
  for (let r = 0; r < ROWS; r++) {
    for (const side of [-1, 1]) for (let k = 0; ; k++) {
      const x = side * (1.5 + k * 0.62); if (Math.abs(x) > 15.6) break;
      if (r >= 10 && Math.abs(x) < 4.1) continue; // 控制台區
      seatSpots.push({ x, y: rowY(r), z: rowZ(r) + x * x * 0.004, ry: -x * 0.012, fill: 0.55 });
    }
  }
  for (let r = 0; r < BROWS; r++) for (const side of [-1, 1]) for (let k = 0; ; k++) {
    const x = side * (1.4 + k * 0.62); if (Math.abs(x) > 15.6) break;
    seatSpots.push({ x, y: bRowY(r), z: bRowZ(r) + x * x * 0.003, ry: -x * 0.01, fill: 0.4 });
  }
  const seatGeoA = new THREE.BoxGeometry(0.54, 0.12, 0.5), seatGeoB = new THREE.BoxGeometry(0.54, 0.66, 0.1);
  const seatA = new THREE.InstancedMesh(seatGeoA, M.seat, seatSpots.length);
  const seatB = new THREE.InstancedMesh(seatGeoB, M.seat, seatSpots.length);
  const dummy = new THREE.Object3D();
  seatSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.y + 0.45, s.z); dummy.rotation.set(0, s.ry, 0); dummy.updateMatrix(); seatA.setMatrixAt(i, dummy.matrix);
    dummy.position.set(s.x, s.y + 0.82, s.z + 0.26); dummy.updateMatrix(); seatB.setMatrixAt(i, dummy.matrix);
  });
  seatA.receiveShadow = seatB.receiveShadow = !LOW;
  scene.add(seatA, seatB);

  const crowd = [];
  const shirts = [0x2c3e66, 0x7a2340, 0x1f5d50, 0xe0d6c2, 0x3b2a4f, 0x8a6a2e, 0x46464f, 0xb5475b, 0x2b5e8c, 0x6a3d7a, 0xf0ede6, 0x1d1d24];
  const skins = [0xf1c8a4, 0xe2b48c, 0xd09a72, 0xf5d3b5, 0xc58c63];
  const hairs = [0x1a1210, 0x2b1d14, 0x3a2a1e, 0x0e0b0a, 0x5a3e2b];
  const fillMul = LOW ? 0.6 : 1;
  seatSpots.forEach(s => { if (Math.random() < s.fill * fillMul) crowd.push({ x: s.x, y: s.y, z: s.z + 0.02, ph: Math.random() * 6.28, c: shirts[(Math.random() * shirts.length) | 0], sk: skins[(Math.random() * skins.length) | 0], h: hairs[(Math.random() * hairs.length) | 0], f: Math.random() < 0.5 }); });
  loges.forEach(l => { [-0.6, 0.6].forEach(dz => crowd.push({ x: l.x, y: l.y, z: l.z + dz, ph: Math.random() * 6.28, c: shirts[(Math.random() * shirts.length) | 0], sk: skins[1], h: hairs[0], f: Math.random() < 0.5 })); });
  const bodyI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.21, 0.62, 10), std({ color: 0xffffff, roughness: 0.8 }), crowd.length);
  const headI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 12, 10), std({ color: 0xffffff, roughness: 0.6 }), crowd.length);
  const hairI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.124, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), std({ color: 0xffffff, roughness: 0.9 }), crowd.length);
  const tmpC = new THREE.Color();
  crowd.forEach((p, i) => {
    bodyI.setColorAt(i, tmpC.setHex(p.c)); headI.setColorAt(i, tmpC.setHex(p.sk)); hairI.setColorAt(i, tmpC.setHex(p.h));
  });
  [bodyI, headI, hairI].forEach(m => { m.castShadow = !LOW; scene.add(m); });
  let crowdStand = 0, crowdClap = 0, crowdDirty = true, standTimer = 0;
  function updateCrowd(T, playing, beatHz) {
    const stand = crowdStand, clap = crowdClap;
    crowd.forEach((p, i) => {
      let bob = playing ? 0.018 * Math.sin(T * beatHz * Math.PI + p.ph) : 0;
      if (clap > 0) bob += 0.045 * Math.abs(Math.sin(T * 13 + p.ph));
      const lift = stand * (p.y > 6 ? 0.3 : 0.42);
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(p.x, p.y + 0.82 + lift + bob, p.z); dummy.updateMatrix(); bodyI.setMatrixAt(i, dummy.matrix);
      const hz = p.f ? 1.06 : 1;
      dummy.position.set(p.x, p.y + 1.25 + lift + bob * 1.4, p.z - 0.02); dummy.scale.setScalar(hz); dummy.updateMatrix(); headI.setMatrixAt(i, dummy.matrix);
      dummy.position.y += 0.012; dummy.scale.set(hz * (p.f ? 1.12 : 1), hz * (p.f ? 1.25 : 1), hz * (p.f ? 1.12 : 1)); dummy.updateMatrix(); hairI.setMatrixAt(i, dummy.matrix);
      dummy.scale.set(1, 1, 1);
    });
    bodyI.instanceMatrix.needsUpdate = headI.instanceMatrix.needsUpdate = hairI.instanceMatrix.needsUpdate = true;
  }
  updateCrowd(0, false, 1);
  [bodyI, headI, hairI].forEach(m => m.computeBoundingSphere());
  clickable(bodyI, 'tipAudience', () => applause(3.2));
  clickable(headI, 'tipAudience', () => applause(3.2));

  /* =========================================================
     人物
     ========================================================= */
  setLoad(72, 'Performers');
  const PG = {
    leg: new THREE.CylinderGeometry(0.075, 0.068, 0.84, 10).translate(0, -0.42, 0),
    shoe: new THREE.BoxGeometry(0.12, 0.07, 0.25),
    skirt: new THREE.CylinderGeometry(0.17, 0.36, 0.96, 18),
    torso: new THREE.CylinderGeometry(0.21, 0.17, 0.62, 14),
    shoulder: new THREE.SphereGeometry(0.22, 14, 10).scale(1.15, 0.5, 0.8),
    neck: new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8),
    head: new THREE.SphereGeometry(0.125, 20, 16),
    hair: new THREE.SphereGeometry(0.134, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairBack: new THREE.BoxGeometry(0.25, 0.3, 0.09),
    eye: new THREE.SphereGeometry(0.017, 8, 6),
    mouth: new THREE.SphereGeometry(0.03, 12, 8),
    arm: new THREE.CylinderGeometry(0.052, 0.045, 0.56, 8).translate(0, -0.28, 0),
    hand: new THREE.SphereGeometry(0.05, 10, 8),
    folder: new THREE.BoxGeometry(0.34, 0.25, 0.02),
    shirt: new THREE.BoxGeometry(0.13, 0.32, 0.02),
    bow: new THREE.BoxGeometry(0.12, 0.045, 0.03),
    sash: new THREE.TorusGeometry(0.19, 0.022, 6, 20)
  };
  const mouthMat = mc(0x5a1420, 0.5), eyeMat = mc(0x120c0c, 0.3);
  const pm = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = !LOW; return m; };
  function person(o) {
    const g = new THREE.Group();
    const hip = 0.86;
    const skin = mc(o.skin || 0xeec09a, 0.6), cloth = mc(o.outfit, 0.72), pants = mc(o.pants || 0x15131a, 0.8), hairM = mc(o.hair || 0x1b120e, 0.9);
    const dress = o.gender === 'f' && !o.pantsuit;
    if (dress) { const sk = pm(PG.skirt, cloth); sk.position.y = 0.48; g.add(sk); }
    const legL = new THREE.Group(), legR = new THREE.Group();
    [legL, legR].forEach((L, i) => {
      L.position.set(i ? -0.1 : 0.1, hip, 0);
      L.add(pm(PG.leg, dress ? skin : pants));
      const sh = pm(PG.shoe, M.ebony); sh.position.set(0, -0.82, 0.04); L.add(sh);
      g.add(L);
    });
    const up = new THREE.Group(); up.position.y = hip; g.add(up);
    const torso = pm(PG.torso, cloth); torso.position.y = 0.31; up.add(torso);
    const sh = pm(PG.shoulder, cloth); sh.position.y = 0.56; up.add(sh);
    if (o.gender === 'm') {
      const shirt = pm(PG.shirt, M.white); shirt.position.set(0, 0.42, 0.185); shirt.rotation.x = -0.12; up.add(shirt);
      const bow = pm(PG.bow, mc(o.accent || 0xb3122b, 0.5)); bow.position.set(0, 0.57, 0.2); up.add(bow);
    } else {
      const sash = pm(PG.sash, M.gold); sash.position.y = 0.06; sash.rotation.x = Math.PI / 2; up.add(sash);
    }
    const neck = pm(PG.neck, skin); neck.position.y = 0.68; up.add(neck);
    const head = new THREE.Group(); head.position.y = 0.8; up.add(head);
    head.add(pm(PG.head, skin));
    const hair = pm(PG.hair, hairM); hair.position.set(0, 0.01, -0.012); hair.rotation.x = -0.25; head.add(hair);
    if (o.gender === 'f') { const hb = pm(PG.hairBack, hairM); hb.position.set(0, -0.12, -0.085); head.add(hb); }
    [-1, 1].forEach(s => { const e = new THREE.Mesh(PG.eye, eyeMat); e.position.set(s * 0.045, 0.025, 0.113); head.add(e); });
    const mouth = new THREE.Mesh(PG.mouth, mouthMat); mouth.position.set(0, -0.048, 0.112); mouth.scale.set(1, 0.25, 0.5); head.add(mouth);
    const armL = new THREE.Group(), armR = new THREE.Group();
    [armL, armR].forEach((A, i) => {
      A.position.set(i ? -0.27 : 0.27, 0.55, 0);
      A.add(pm(PG.arm, cloth));
      const hd = pm(PG.hand, skin); hd.position.y = -0.58; A.add(hd);
      up.add(A);
    });
    return { g, up, head, mouth, armL, armR, legL, legR, gender: o.gender, ph: Math.random() * 6.28, jump: 0, sing: 0 };
  }

  /* ---------- 合唱團（女聲在左、男聲在右）與合唱台 ---------- */
  const singers = [];
  const PER_ROW = LOW ? 6 : 10;
  for (let i = 0; i < 3; i++) {
    const h = 0.4 * (i + 1), z = -15.4 - i;
    box(15, h, 1.0, M.carpet, 0, STAGE_Y + h / 2, z);
    box(15, 0.05, 0.06, M.gold, 0, STAGE_Y + h, z + 0.5);
    for (let j = 0; j < PER_ROW; j++) {
      const x = (j - (PER_ROW - 1) / 2) * (13 / PER_ROW) + (i % 2 ? 0.3 : -0.3);
      const female = x < 0;
      const p = person(female
        ? { gender: 'f', outfit: 0x6b2c86, hair: hairs[(j + i) % hairs.length], skin: skins[(j * 3 + i) % skins.length] }
        : { gender: 'm', outfit: 0x15131c, hair: hairs[(j + i) % hairs.length], skin: skins[(j * 2 + i) % skins.length], accent: 0x9c65b9 });
      p.g.position.set(x, STAGE_Y + h, z);
      p.armL.rotation.set(-1.05, 0, -0.34); p.armR.rotation.set(-1.05, 0, 0.34);
      const folder = pm(PG.folder, M.black); folder.position.set(0, 0.3, 0.38); folder.rotation.x = -0.75; p.up.add(folder);
      p.baseY = p.g.position.y;
      scene.add(p.g);
      clickable(p.g, female ? 'tipSingerF' : 'tipSingerM', () => singerSing(p));
      singers.push(p);
    }
  }

  /* ---------- 指揮與指揮台 ---------- */
  box(1.2, 0.3, 1.2, M.wood, 0, STAGE_Y + 0.15, -10.3);
  box(1.24, 0.05, 1.24, M.gold, 0, STAGE_Y + 0.31, -10.3);
  const conductor = person({ gender: 'm', outfit: 0x0a0a0e, hair: 0x6b6460, skin: 0xe9bf98, accent: 0xf3f3f3 });
  conductor.g.position.set(0, STAGE_Y + 0.33, -10.3);
  conductor.g.rotation.y = Math.PI;
  const baton = pm(new THREE.CylinderGeometry(0.006, 0.012, 0.46, 6).translate(0, -0.23, 0), M.white);
  baton.position.y = -0.6; baton.rotation.x = -0.85; conductor.armR.add(baton);
  scene.add(conductor.g);
  clickable(conductor.g, 'tipConductor', () => {
    if (!Y) return;
    const cur = Y.current, wasPlaying = cur && !cur.audio.paused;
    Y.toggle(S.songId);
    if (wasPlaying) bow(conductor); else if (!curtainOpen) toggleCurtain(true);
  });
  // 譜架
  function musicStand(x, z, ry = 0) {
    const g = new THREE.Group(); g.position.set(x, STAGE_Y, z); g.rotation.y = ry;
    cyl(0.02, 0.02, 1.1, M.black, 0, 0.55, 0, g, 8);
    const desk = box(0.55, 0.38, 0.02, M.black, 0, 1.2, 0, g); desk.rotation.x = -0.45;
    const sheet = box(0.48, 0.32, 0.005, M.white, 0, 1.21, 0.015, g); sheet.rotation.x = -0.45;
    cyl(0.18, 0.18, 0.02, M.black, 0, 0.01, 0, g, 12);
    scene.add(g); return g;
  }
  musicStand(0, -11.05, Math.PI);

  /* ---------- 升降旋轉台 ＋ 平台鋼琴 ＋ 鋼琴伴奏 ---------- */
  setLoad(78, 'Grand piano');
  const lift = new THREE.Group(); lift.position.set(-8.2, STAGE_Y, -12.2); scene.add(lift);
  const liftDisk = cyl(2.8, 2.8, 0.16, M.floor, 0, 0.02, 0, lift, 64);
  cyl(2.8, 2.8, 1.6, M.goldDark, 0, -0.86, 0, lift, 64).castShadow = false;
  const liftRim = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.05, 8, 64), M.gold); liftRim.rotation.x = Math.PI / 2; liftRim.position.y = 0.1; lift.add(liftRim);
  const liftLights = [];
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.5, 0.6) }));
    l.position.set(Math.cos(a) * 2.68, 0.11, Math.sin(a) * 2.68); lift.add(l); liftLights.push(l);
  }
  clickable(liftDisk, 'tipLift', () => toggleLift());
  clickable(liftRim, 'tipLift', () => toggleLift());

  const piano = new THREE.Group(); piano.position.set(0.8, 0.1, 0.78); piano.rotation.y = Math.PI / 2; lift.add(piano);
  const pShape = new THREE.Shape();
  pShape.moveTo(0, 0); pShape.lineTo(1.55, 0); pShape.lineTo(1.55, 1.0);
  pShape.bezierCurveTo(1.5, 1.9, 0.95, 2.15, 0.45, 2.15);
  pShape.bezierCurveTo(0.22, 2.15, 0.05, 1.85, 0.12, 1.25);
  pShape.bezierCurveTo(0.18, 0.8, 0.0, 0.55, 0, 0);
  const caseGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24 });
  caseGeo.rotateX(-Math.PI / 2);
  const pCase = shadow(new THREE.Mesh(caseGeo, M.pianoBlack)); pCase.position.y = 0.64; piano.add(pCase);
  const lidGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.025, bevelEnabled: false, curveSegments: 24 }); lidGeo.rotateX(-Math.PI / 2);
  const lidPivot = new THREE.Group(); lidPivot.position.set(1.55, 0.97, 0); piano.add(lidPivot);
  const lid = shadow(new THREE.Mesh(lidGeo, M.pianoBlack)); lid.position.x = -1.55; lidPivot.add(lid);
  lidPivot.rotation.z = -0.62;
  const prop = box(0.02, 0.9, 0.02, M.ebony, 0.5, 1.3, -1.1, piano); prop.rotation.z = 0.5;
  // 鋼琴腳與踏板
  [[0.15, -0.25], [1.4, -0.25], [0.5, -1.85]].forEach(([x, z]) => cyl(0.06, 0.045, 0.64, M.pianoBlack, x, 0.32, z, piano, 12));
  const lyre = box(0.2, 0.5, 0.06, M.pianoBlack, 0.78, 0.3, -0.35, piano);
  box(0.3, 0.02, 0.12, M.gold, 0.78, 0.06, -0.3, piano);
  box(1.55, 0.1, 0.3, M.pianoBlack, 0.775, 0.7, 0.13, piano);   // 鍵床
  box(1.55, 0.14, 0.05, M.pianoBlack, 0.775, 0.81, -0.03, piano); // 譜架下擋板
  const desk = box(0.9, 0.3, 0.02, M.pianoBlack, 0.78, 1.08, -0.18, piano); desk.rotation.x = -0.3;
  void lyre; void desk;
  // 琴鍵 C3(48)–C6(84)
  const KEY_LO = 48, KEY_HI = 84, BLACK = [1, 3, 6, 8, 10];
  const whiteNotes = [], blackNotes = [];
  for (let n = KEY_LO; n <= KEY_HI; n++) (BLACK.includes(n % 12) ? blackNotes : whiteNotes).push(n);
  const KW = 1.45 / whiteNotes.length;
  const whiteI = new THREE.InstancedMesh(new THREE.BoxGeometry(KW * 0.92, 0.03, 0.24), M.ivory, whiteNotes.length);
  const blackI = new THREE.InstancedMesh(new THREE.BoxGeometry(KW * 0.55, 0.035, 0.14), M.ebony, blackNotes.length);
  const keyX = n => { const wi = whiteNotes.filter(w => w < n).length; return 0.05 + (BLACK.includes(n % 12) ? wi : wi + 0.5) * KW; };
  const keyPress = new Map();
  function updateKeys() {
    whiteNotes.forEach((n, i) => { dummy.position.set(keyX(n), 0.765 - (keyPress.get(n) || 0) * 0.014, 0.16); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); whiteI.setMatrixAt(i, dummy.matrix); });
    blackNotes.forEach((n, i) => { dummy.position.set(keyX(n), 0.79 - (keyPress.get(n) || 0) * 0.014, 0.11); dummy.updateMatrix(); blackI.setMatrixAt(i, dummy.matrix); });
    whiteI.instanceMatrix.needsUpdate = blackI.instanceMatrix.needsUpdate = true;
  }
  updateKeys(); piano.add(whiteI, blackI);
  const pressKey = n => { while (n < KEY_LO) n += 12; while (n > KEY_HI) n -= 12; keyPress.set(n, 1); };
  const midiOf = f => Math.round(69 + 12 * Math.log2(f / 440));
  clickable(piano, 'tipPiano', () => playPitch());
  // 琴椅與伴奏
  box(0.9, 0.08, 0.4, M.pianoBlack, 1.62, 0.56, 0, lift).rotation.y = Math.PI / 2;
  [[-0.35, -0.15], [0.35, -0.15], [-0.35, 0.15], [0.35, 0.15]].forEach(([dz, dx]) => cyl(0.025, 0.025, 0.5, M.pianoBlack, 1.62 + dx, 0.3, dz, lift, 6));
  const pianist = person({ gender: 'f', outfit: 0x1c1024, hair: 0x2b1d14, skin: 0xf1c8a4 });
  pianist.g.position.set(1.62, 0.6 - 0.86 + 0.02, 0);
  pianist.g.rotation.y = -Math.PI / 2;
  pianist.legL.rotation.x = pianist.legR.rotation.x = -1.45;
  pianist.armL.rotation.set(-1.15, 0, -0.18); pianist.armR.rotation.set(-1.15, 0, 0.18);
  lift.add(pianist.g);
  clickable(pianist.g, 'tipPianist', () => playPitch());
  let liftUp = false;
  function toggleLift(force) {
    liftUp = typeof force === 'boolean' ? force : !liftUp;
    killTweens(lift.position); killTweens(lift.rotation);
    tween(lift.position, { y: STAGE_Y + (liftUp ? 0.9 : 0), duration: reduce.matches ? 0.01 : 2.4, ease: 'power2.inOut' });
    tween(lift.rotation, { y: lift.rotation.y + Math.PI * 2 * (liftUp ? 1 : -1), duration: reduce.matches ? 0.01 : 3.4, ease: 'power3.inOut' });
    if (soundOK()) { const tn = TNget(); if (tn) tn.organ.triggerAttackRelease(liftUp ? ['C3', 'G3'] : ['G2', 'D3'], 1.2); }
    refreshStatus();
  }

  /* ---------- 定音鼓與打擊樂手 ---------- */
  const timpani = [];
  [[7.8, -13.0, 0.62], [9.35, -12.8, 0.54]].forEach(([x, z, r], i) => {
    const g = new THREE.Group(); g.position.set(x, STAGE_Y, z); scene.add(g);
    const bowl = shadow(new THREE.Mesh(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.copper));
    bowl.scale.y = 0.95; bowl.position.y = 0.88; g.add(bowl);
    const head = new THREE.Mesh(new THREE.CircleGeometry(r * 0.98, 32).rotateX(-Math.PI / 2), M.membrane); head.position.y = 0.885; g.add(head);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.03, 8, 32), M.silver); rim.rotation.x = Math.PI / 2; rim.position.y = 0.885; g.add(rim);
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; const l = cyl(0.025, 0.025, 0.5, M.silver, Math.cos(a) * r * 0.6, 0.22, Math.sin(a) * r * 0.6, g, 8); l.rotation.z = Math.cos(a) * 0.25; }
    clickable(g, 'tipTimpani', () => strikeTimpani(i));
    timpani.push({ g, head, wob: 0 });
  });
  const timpanist = person({ gender: 'm', outfit: 0x15131c, hair: 0x1a1210, skin: 0xd09a72, accent: 0x9c65b9 });
  timpanist.g.position.set(8.55, STAGE_Y, -14.15);
  timpanist.armL.rotation.set(-0.9, 0, -0.35); timpanist.armR.rotation.set(-0.9, 0, 0.35);
  const malletGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.36, 6).translate(0, -0.18, 0);
  [timpanist.armL, timpanist.armR].forEach(a => { const m = pm(malletGeo, M.wood); m.position.y = -0.6; m.rotation.x = -1.0; a.add(m); const b = pm(new THREE.SphereGeometry(0.035, 8, 6), M.white); b.position.set(0, -0.36, 0); m.add(b); });
  scene.add(timpanist.g);
  clickable(timpanist.g, 'tipTimpanist', () => strikeTimpani((Math.random() * 2) | 0));
  musicStand(8.55, -13.6, 0);

  /* ---------- 管風琴 ---------- */
  setLoad(83, 'Pipe organ');
  const organ = new THREE.Group(); organ.position.set(0, 0, -21.5); scene.add(organ);
  box(17, 7.6, 0.6, M.wood, 0, 8.3, -0.2, organ).castShadow = false;
  box(17.6, 0.4, 0.9, M.gold, 0, 12.2, 0, organ);
  box(17.6, 0.3, 0.9, M.gold, 0, 4.6, 0, organ);
  const pipeXs = []; for (let x = -7.6; x <= 7.61; x += 0.38) pipeXs.push(x);
  const pipeH = x => 2.2 + 3.4 * Math.exp(-Math.pow(Math.abs(x) - 4.6, 2) / 3.2) + 1.0 * Math.exp(-(x * x) / 1.5);
  const pipeI = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 16), M.silver, pipeXs.length);
  const lampI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }), pipeXs.length);
  pipeXs.forEach((x, i) => {
    const h = pipeH(x), r = 0.11 + 0.05 * (h / 6);
    dummy.position.set(x, 5.0 + h / 2, 0.25 + (i % 2) * 0.12); dummy.scale.set(r, h, r); dummy.updateMatrix(); pipeI.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 5.25, 0.5 + (i % 2) * 0.12); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); lampI.setMatrixAt(i, dummy.matrix);
    lampI.setColorAt(i, tmpC.setRGB(0.2, 0.12, 0.05));
  });
  pipeI.castShadow = !LOW; organ.add(pipeI, lampI);
  clickable(pipeI, 'tipOrgan', () => playOrgan());
  let organFlash = 0;

  /* ---------- 校徽圓章（管風琴中央與兩側台口） ---------- */
  const emblemTex = new THREE.TextureLoader().load('assets/img/ymhs-emblem.png', tx => { tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; });
  const emblemMat = new THREE.MeshBasicMaterial({ map: emblemTex, transparent: true, color: new THREE.Color(1.05, 1.05, 1.05) });
  const ivoryDisc = new THREE.MeshStandardMaterial({ color: 0xfbf4e6, roughness: 0.5 });
  const medallions = [];
  function medallion(x, y, z, r, parent = scene) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    g.add(new THREE.Mesh(new THREE.CircleGeometry(r, 48), ivoryDisc));
    const em = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.5, r * 1.5 * 404 / 488), emblemMat); em.position.z = 0.02; g.add(em);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.08, 10, 48), M.gold); g.add(ring);
    const back = new THREE.Mesh(new THREE.CircleGeometry(r, 48), M.goldDark); back.rotation.y = Math.PI; back.position.z = -0.01; g.add(back);
    clickable(g, 'tipEmblem', () => { killTweens(g.rotation); tween(g.rotation, { y: g.rotation.y + Math.PI * 2, duration: 1.6, ease: 'back.out(1.4)' }); if (soundOK() && Y) Y.SFX.play('stamp'); });
    medallions.push(g); return g;
  }
  medallion(0, 9.9, 0.4, 1.05, organ);
  medallion(-15.65, 11.0, -7.36, 1.0);
  medallion(15.65, 11.0, -7.36, 1.0);

  /* ---------- 布幕（含皺褶、擺動與開合） ---------- */
  setLoad(86, 'Curtains');
  function drape(w, h, segX, amp, freq) {
    const geo = new THREE.PlaneGeometry(w, h, segX, 8);
    const pos = geo.attributes.position;
    const base = Float32Array.from(pos.array);
    for (let i = 0; i < pos.count; i++) { const x = base[i * 3]; pos.setZ(i, amp * Math.sin(x * freq) + amp * 0.3 * Math.sin(x * freq * 2.3)); }
    geo.computeVertexNormals();
    return { geo, base, amp, freq };
  }
  const curtains = [];
  [-1, 1].forEach(s => {
    const piv = new THREE.Group(); piv.position.set(s * 14.2, STAGE_Y + 5.65, -8.75); scene.add(piv);
    const d = drape(14.4, 11.3, 110, 0.2, 3.4);
    const m = shadow(new THREE.Mesh(d.geo, M.velvet), true, true); m.position.x = -s * 7.2; piv.add(m);
    const fringe = box(14.4, 0.14, 0.1, M.gold, -s * 7.2, -5.62, 0.15, piv); fringe.castShadow = false;
    clickable(piv, 'tipCurtain', () => toggleCurtain());
    curtains.push({ piv, m, d, s });
  });
  const val = drape(29, 1.9, 140, 0.16, 3.0);
  const valance = shadow(new THREE.Mesh(val.geo, M.velvet)); valance.position.set(0, 11.6, -8.45); scene.add(valance);
  box(29, 0.16, 0.36, M.gold, 0, 10.65, -8.3);
  clickable(valance, 'tipCurtain', () => toggleCurtain());
  let curtainOpen = false;
  function toggleCurtain(force) {
    curtainOpen = typeof force === 'boolean' ? force : !curtainOpen;
    curtains.forEach(c => { killTweens(c.piv.scale); tween(c.piv.scale, { x: curtainOpen ? 0.13 : 1, duration: reduce.matches ? 0.01 : 2.6, ease: 'power2.inOut' }); });
    refreshStatus();
  }

  /* ---------- 節拍器（大型擺錘） ---------- */
  const metro = new THREE.Group(); metro.position.set(11.8, STAGE_Y, -9.7); metro.rotation.y = -0.5; scene.add(metro);
  box(0.8, 0.9, 0.8, M.black, 0, 0.45, 0, metro);
  box(0.86, 0.06, 0.86, M.gold, 0, 0.92, 0, metro);
  const mBody = cyl(0.18, 0.42, 1.2, M.wood, 0, 1.55, 0, metro, 4); mBody.rotation.y = Math.PI / 4;
  const mFace = box(0.3, 0.95, 0.02, M.ivory, 0, 1.55, 0.27, metro); mFace.rotation.x = -0.17;
  const pend = new THREE.Group(); pend.position.set(0, 1.12, 0.31); metro.add(pend);
  box(0.025, 0.95, 0.02, M.silver, 0, 0.47, 0, pend);
  const weight = box(0.12, 0.1, 0.05, M.gold, 0, 0.7, 0.02, pend);
  void weight;
  clickable(metro, 'tipMetro', () => toggleMetro());
  let metroOn = false, metroBeat = 0;
  function toggleMetro(force) { metroOn = typeof force === 'boolean' ? force : !metroOn; $('#btnMetro').setAttribute('aria-pressed', metroOn); refreshStatus(); }

  /* ---------- 吊燈（三盞水晶燈，可旋轉擺動） ---------- */
  setLoad(89, 'Chandeliers');
  const chandeliers = [];
  const crystalGeo = new THREE.OctahedronGeometry(0.06, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.1, roughness: 0.05, emissive: 0xffe0b0, emissiveIntensity: 0.5 });
  const candleGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.3) });
  [[0, 16.3, 2], [0, 16.3, 11], [0, 15.8, 25]].forEach(([x, y, z], ci) => {
    if (LOW && ci === 2) return;
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    cyl(0.03, 0.03, 17.5 - y, M.goldDark, 0, (17.5 - y) / 2, 0, g, 6);
    cyl(0.08, 0.14, 1.2, M.gold, 0, -0.2, 0, g, 12);
    const rings = [[1.25, -0.45, 14], [0.8, -0.05, 9]];
    const nCr = rings.reduce((a, r) => a + r[2] * 3, 0);
    const cr = new THREE.InstancedMesh(crystalGeo, crystalMat, nCr); let ci2 = 0;
    rings.forEach(([r, yy, n]) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 8, 48), M.gold); ring.rotation.x = Math.PI / 2; ring.position.y = yy; g.add(ring);
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), candleGlow); b.position.set(Math.cos(a) * r, yy + 0.14, Math.sin(a) * r); g.add(b);
        for (let q = 0; q < 3; q++) { dummy.position.set(Math.cos(a + 0.1) * r * (1 - q * 0.04), yy - 0.12 - q * 0.13, Math.sin(a + 0.1) * r * (1 - q * 0.04)); dummy.scale.setScalar(1 - q * 0.15); dummy.rotation.set(0, a, 0); dummy.updateMatrix(); cr.setMatrixAt(ci2++, dummy.matrix); }
      }
    });
    dummy.scale.set(1, 1, 1);
    g.add(cr);
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), M.gold); fin.position.y = -0.85; g.add(fin);
    let light = null;
    if (!LOW || ci === 0) { light = new THREE.PointLight(0xffd6a0, 60, 34, 1.6); light.position.y = -0.4; g.add(light); }
    clickable(g, 'tipChandelier', () => toggleHouse());
    chandeliers.push({ g, light, ph: ci * 1.7 });
  });

  /* ---------- 燈光：基礎照明、舞台主光、洗牆燈、搖頭燈、追蹤燈 ---------- */
  setLoad(92, 'Lighting rig');
  const hemi = new THREE.HemisphereLight(0xffe7cf, 0x1b0a14, 0.35); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff0dc, 2.2);
  key.position.set(4, 22, 4); key.target.position.set(0, STAGE_Y, -14);
  key.castShadow = !LOW;
  if (!LOW) {
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 5, far: 50 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  }
  scene.add(key, key.target);
  const wash = [];
  [[-9, 0xffd2a8], [9, 0xc9b8ff]].forEach(([x, c], i) => {
    if (LOW && i) return;
    const s = new THREE.SpotLight(c, 900, 60, 0.5, 0.6, 1.8); s.position.set(x, 15.5, 3); s.target.position.set(x * 0.3, STAGE_Y, -13);
    scene.add(s, s.target); wash.push(s);
  });
  // 燈架（truss）
  const truss = new THREE.Group(); truss.position.set(0, 11.7, -11.2); scene.add(truss);
  [[0, 0.22], [0, -0.22]].forEach(([, z]) => { const b = cyl(0.04, 0.04, 26, M.silver, 0, 0, z, truss, 8); b.rotation.z = Math.PI / 2; });
  for (let x = -13; x <= 13; x += 0.8) { const d = cyl(0.015, 0.015, 0.5, M.silver, x, 0, 0, truss, 4); d.rotation.x = Math.PI / 2; d.rotation.z = 0.6; }
  const movers = [];
  const moverXs = LOW ? [-6, 6] : [-9, -3, 3, 9];
  const beamGeo = new THREE.ConeGeometry(1.3, 14, 32, 1, true).translate(0, -7, 0).rotateX(-Math.PI / 2);
  moverXs.forEach((x, i) => {
    const yoke = new THREE.Group(); yoke.position.set(x, -0.3, 0); truss.add(yoke);
    box(0.4, 0.08, 0.3, M.black, 0, 0.1, 0, yoke);
    box(0.06, 0.4, 0.3, M.black, -0.2, -0.1, 0, yoke); box(0.06, 0.4, 0.3, M.black, 0.2, -0.1, 0, yoke);
    const head = new THREE.Group(); head.position.y = -0.25; yoke.add(head);
    const hb = cyl(0.16, 0.2, 0.42, M.black, 0, 0, 0, head, 16); hb.rotation.x = Math.PI / 2;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); lens.position.z = 0.22; head.add(lens);
    const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: beamAlpha, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    head.add(beam);
    const spot = new THREE.SpotLight(0xffffff, 0, 45, 0.17, 0.45, 1.6);
    const tgt = new THREE.Object3D(); scene.add(spot, tgt); spot.target = tgt;
    movers.push({ yoke, head, beam, lens, spot, tgt, x, ph: i * 1.3, aim: new THREE.Vector3(x * 0.5, STAGE_Y, -14), col: new THREE.Color(1, 1, 1) });
  });
  // 追蹤燈（二樓後方）
  const follow = new THREE.SpotLight(0xfff4e2, 0, 70, 0.05, 0.35, 1.2);
  follow.position.set(-13.5, 12.2, 27); const followTgt = new THREE.Object3D(); scene.add(follow, followTgt); follow.target = followTgt;
  const followBeam = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1, 24, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfff1d6, alphaMap: beamAlpha, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  followBeam.position.copy(follow.position); scene.add(followBeam);
  const followHousing = cyl(0.25, 0.3, 0.9, M.black, -13.7, 12.2, 27.4, scene, 14); followHousing.rotation.x = Math.PI / 2; followHousing.rotation.z = -0.4;
  let followTarget = conductor.g;
  const followPos = new THREE.Vector3(0, 3, -10);

  /* =========================================================
     顯示器：LED 歌詞大螢幕、頻譜／VU 側螢幕、控制台螢幕
     ========================================================= */
  setLoad(95, 'Displays');
  function screen(w, h, cw, ch, x, y, z, parent = scene) {
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); parent.add(m);
    return { cv, c: cv.getContext('2d'), tx, m, w: cw, h: ch };
  }
  const led = screen(12.4, 3.3, 1280, 340, 0, 14.75, -7.36);
  box(12.8, 3.7, 0.12, M.gold, 0, 14.75, -7.44).castShadow = false;
  clickable(led.m, 'tipLed', () => { if (Y) Y.goTo(S.songId); });
  const ledMask = document.createElement('canvas'); ledMask.width = led.w; ledMask.height = led.h;
  { const mc2 = ledMask.getContext('2d'); mc2.fillStyle = 'rgba(0,0,0,.32)'; for (let x = 0; x < led.w; x += 4) mc2.fillRect(x, 0, 1, led.h); for (let y = 0; y < led.h; y += 4) mc2.fillRect(0, y, led.w, 1); }
  const sideL = screen(2.5, 4.3, 300, 516, -15.65, 6.8, -7.36);
  const sideR = screen(2.5, 4.3, 300, 516, 15.65, 6.8, -7.36);
  [-15.65, 15.65].forEach(x => box(2.75, 4.55, 0.1, M.gold, x, 6.8, -7.43).castShadow = false);
  clickable(sideL.m, 'tipScreen', () => fly('stage'));
  clickable(sideR.m, 'tipScreen', () => fly('stage'));

  /* ---------- 混音控制台（FOH）與音控師 ---------- */
  setLoad(97, 'Mixing console');
  const FOH_Y = rowY(ROWS - 1) + 0.02;
  const foh = new THREE.Group(); foh.position.set(0, FOH_Y, 11.3); scene.add(foh);
  box(8, 1.8, 4.2, M.carpet, 0, -0.9, 0.2, foh);
  box(8.1, 0.9, 0.08, M.goldDark, 0, 0.45, -1.9, foh);
  box(4.4, 0.85, 1.3, M.deskTop, 0, 0.43, 0, foh);
  const slope = new THREE.Group(); slope.position.set(0, 0.9, 0); slope.rotation.x = 0.2; foh.add(slope);
  box(4.4, 0.06, 1.3, M.deskTop, 0, 0, 0, slope);
  const faders = [];
  for (let i = 0; i < 16; i++) {
    const x = -1.95 + i * 0.26;
    box(0.02, 0.01, 0.42, M.black, x, 0.035, 0.3, slope);
    const f = box(0.09, 0.05, 0.06, i > 13 ? M.gold : M.white, x, 0.06, 0.3, slope); faders.push(f);
  }
  const knobI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.035, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), 64);
  for (let i = 0; i < 64; i++) { const col = i % 16, row = (i / 16) | 0; dummy.position.set(-1.95 + col * 0.26, 0.05, -0.15 - row * 0.13); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); knobI.setMatrixAt(i, dummy.matrix); knobI.setColorAt(i, tmpC.setHex([0xd94848, 0x4a8fe0, 0x48c27a, 0xe0c048][row])); }
  slope.add(knobI);
  // 音量表燈條
  const SEG = 10, CH = 16;
  const meterI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), SEG * CH);
  box(4.4, 0.7, 0.1, M.black, 0, 1.35, -0.62, foh);
  for (let c2 = 0; c2 < CH; c2++) for (let s = 0; s < SEG; s++) { dummy.position.set(-1.95 + c2 * 0.26, 1.08 + s * 0.058, -0.56); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); meterI.setMatrixAt(c2 * SEG + s, dummy.matrix); meterI.setColorAt(c2 * SEG + s, tmpC.setRGB(0.05, 0.05, 0.05)); }
  foh.add(meterI);
  const monA = screen(1.9, 1.07, 512, 288, -1.15, 2.05, -0.55, foh);
  const monB = screen(1.9, 1.07, 512, 288, 1.15, 2.05, -0.55, foh);
  [-1.15, 1.15].forEach(x => { box(2.0, 1.17, 0.06, M.black, x, 2.05, -0.6, foh); cyl(0.03, 0.03, 0.4, M.black, x, 1.6, -0.62, foh, 8); });
  clickable(slope, 'tipConsole', () => fly('console'));
  clickable(monA.m, 'tipConsole', () => fly('console'));
  clickable(monB.m, 'tipConsole', () => fly('console'));
  const engineer = person({ gender: 'm', outfit: 0x1f2433, hair: 0x2b1d14, skin: 0xe2b48c, accent: 0x1f2433 });
  engineer.g.position.set(0.4, 0, 1.25); engineer.g.rotation.y = Math.PI;
  engineer.armL.rotation.set(-0.8, 0, -0.25); engineer.armR.rotation.set(-0.8, 0, 0.25);
  foh.add(engineer.g);
  clickable(engineer.g, 'tipEngineer', () => { wave(engineer); Y && Y.toast(t('toastEngineer')); });

  /* ---------- 帶位員（沿側走道來回巡走） ---------- */
  const ushers = [-1, 1].map((s, i) => {
    const u = person({ gender: i ? 'f' : 'm', pantsuit: true, outfit: 0x7a1030, hair: hairs[i + 1], skin: skins[i + 2], accent: 0xd9ab4a });
    const torch = pm(new THREE.CylinderGeometry(0.03, 0.025, 0.2, 8).translate(0, -0.1, 0), M.black);
    torch.position.y = -0.6; torch.rotation.x = -1.2; u.armR.add(torch);
    const tl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.warmGlow); tl.position.y = -0.2; torch.add(tl);
    u.armR.rotation.x = -0.6;
    scene.add(u.g);
    clickable(u.g, 'tipUsher', () => { wave(u); Y && Y.toast(t('toastUsher')); });
    return Object.assign(u, { x: s * 16.15, ph: i * Math.PI, pause: 0, waving: false });
  });
  const floorY = z => { if (z < rowZ(0) - 0.6) return 0; return rowY(clamp(Math.floor((z - (rowZ(0) - 0.6)) / 1.2), 0, ROWS - 1)); };

  /* ---------- 粒子：音符、梅花雨、點擊光圈 ---------- */
  const notes = [];
  for (let i = 0; i < 26; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex[i % 3], transparent: true, depthWrite: false, opacity: 0 }));
    sp.scale.setScalar(0.42); sp.visible = false; scene.add(sp);
    notes.push({ sp, life: 0, vx: 0, vy: 0 });
  }
  let noteAcc = 0;
  function spawnNote(pos) {
    const n = notes.find(q => q.life <= 0); if (!n) return;
    n.life = 1; n.sp.visible = true; n.sp.position.copy(pos); n.vx = rnd(-0.25, 0.25); n.vy = rnd(0.7, 1.2);
  }
  const PETALS = LOW ? 140 : 280;
  const petalI = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshBasicMaterial({ map: blossomTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }), PETALS);
  petalI.frustumCulled = false; petalI.visible = false; scene.add(petalI);
  const petals = Array.from({ length: PETALS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
  let petalTime = 0;
  function blossomRain(sec = 9) {
    petals.forEach(q => { q.p.set(rnd(-15, 15), rnd(12, 22), rnd(-16, 14)); q.v.set(rnd(-0.3, 0.3), rnd(-1.3, -0.7), rnd(-0.3, 0.3)); q.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); q.w.set(rnd(-2, 2), rnd(-2, 2), rnd(-2, 2)); });
    petalTime = sec; petalI.visible = true;
    if (soundOK() && Y) Y.SFX.play('fanfare');
  }
  const pings = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.32, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.9), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; scene.add(m); return { m, life: 0 };
  });
  function ping(p) { const q = pings.find(x => x.life <= 0) || pings[0]; q.life = 1; q.m.position.copy(p); q.m.visible = true; }

  /* =========================================================
     Tone.js 樂器（延遲建立，需使用者手勢）
     ========================================================= */
  let TN = null;
  function TNget() {
    const Tone = window.Tone; if (!Tone) return null;
    try { if (Tone.context.state !== 'running') Tone.start(); } catch (e) {}
    if (TN) return TN;
    try {
      const out = new Tone.Volume(-3).toDestination();
      const rev = new Tone.Reverb({ decay: 3.4, preDelay: 0.02, wet: 0.32 }).connect(out);
      const piano = new Tone.PolySynth(Tone.Synth, { maxPolyphony: 16, oscillator: { type: 'fattriangle', count: 2, spread: 10 }, envelope: { attack: 0.004, decay: 1.4, sustain: 0.12, release: 1.6 }, volume: -7 }).connect(rev);
      const vib = new Tone.Vibrato(5.2, 0.12).connect(rev);
      const voice = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'fatsine', count: 3, spread: 18 }, envelope: { attack: 0.12, decay: 0.3, sustain: 0.7, release: 0.9 }, volume: -9 }).connect(vib);
      const timp = new Tone.MembraneSynth({ pitchDecay: 0.06, octaves: 2.2, envelope: { attack: 0.002, decay: 1.6, sustain: 0, release: 1.2 }, volume: -1 }).connect(rev);
      const organ = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'custom', partials: [1, 0.55, 0.35, 0.22, 0.14, 0.08] }, envelope: { attack: 0.06, decay: 0.2, sustain: 0.85, release: 1.4 }, volume: -15 }).connect(rev);
      const tick = new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 4, envelope: { attack: 0.001, decay: 0.07, sustain: 0 }, volume: -10 }).connect(out);
      const clapF = new Tone.Filter(1700, 'bandpass').connect(rev);
      const clap = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 }, volume: -4 }).connect(clapF);
      TN = { Tone, piano, voice, timp, organ, tick, clap };
    } catch (e) { console.warn('[hall3d] Tone', e); TN = null; }
    return TN;
  }
  const songObj = () => SONGS[S.songId] || SONGS.anthem;

  function playPitch() {
    const s = songObj();
    const tn = TNget();
    const tonic = s.pitch.tonic, start = s.pitch.start;
    if (tn) {
      const now = tn.Tone.now();
      tn.piano.triggerAttackRelease(tonic, 1.5, now);
      tn.piano.triggerAttackRelease(start, 1.4, now + 1.5);
    } else if (Y) Y.pitch(S.songId);
    tonic.forEach(f => pressKey(midiOf(f)));
    setTimeout(() => pressKey(midiOf(start)), 1500);
    pianistPlay = 3.2;
    Y && Y.toast(s.startNote[lang()] || s.startNote.zh);
  }
  let pianistPlay = 0;
  function playOrgan() {
    organFlash = 1;
    if (!soundOK()) { Y && Y.toast(t('toastSoundOff')); return; }
    const tn = TNget(); const s = songObj();
    if (tn) tn.organ.triggerAttackRelease(s.pitch.tonic.map(f => f / 2).concat([s.pitch.tonic[0] / 4]), 2.4);
    else Y && Y.SFX.play('open');
  }
  function strikeTimpani(i) {
    const tp = timpani[i]; tp.wob = 1;
    const arm = i ? timpanist.armR : timpanist.armL;
    killTweens(arm.rotation);
    tween(arm.rotation, { x: -1.7, duration: 0.1, ease: 'power2.out', onComplete: () => tween(arm.rotation, { x: -0.9, duration: 0.25 }) });
    if (!soundOK()) return;
    const tn = TNget(); const f = (SONG_META[S.songId] || SONG_META.anthem).timp[i];
    if (tn) tn.timp.triggerAttackRelease(f, 1.2); else Y && Y.SFX.play('wrong');
  }
  function singerSing(p) {
    p.jump = 1; p.sing = 1.4;
    followTarget = p.g;
    if (!soundOK()) { Y && Y.toast(t('toastSoundOff')); return; }
    const s = songObj(), tn = TNget();
    const pick = s.pitch.tonic[(Math.random() * 3) | 0];
    const f = p.gender === 'f' ? pick * (pick < 400 ? 2 : 1) * (Math.random() < 0.5 ? 1 : 0.75) : pick / 2;
    if (tn) tn.voice.triggerAttackRelease(f, 0.95); else Y && Y.SFX.play('correct');
  }
  function applause(sec = 3.5) {
    crowdClap = sec;
    if (!soundOK()) return;
    const tn = TNget(); if (!tn) { Y && Y.SFX.play('fanfare'); return; }
    try {
      const now = tn.Tone.now() + 0.05; let tt = 0;
      while (tt < sec) { tt += rnd(0.018, 0.05) * (1 + tt / sec); tn.clap.triggerAttackRelease(0.03, now + tt, rnd(0.3, 1)); }
    } catch (e) {}
  }
  function bow(p) {
    p.bowing = true; killTweens(p.up.rotation);
    tween(p.up.rotation, { x: 0.75, duration: 0.7, ease: 'power2.out', onComplete: () => tween(p.up.rotation, { x: 0, duration: 0.8, delay: 0.5, ease: 'power2.inOut', onComplete: () => { p.bowing = false; } }) });
  }
  function wave(p) {
    killTweens(p.armR.rotation);
    const back = { x: p.armR.rotation.x, z: p.armR.rotation.z };
    p.waving = true;
    tween(p.armR.rotation, { x: -0.2, z: -2.6, duration: 0.35, ease: 'power2.out', onComplete: () => {
      let n = 0; const wv = () => { if (n++ >= 4) { tween(p.armR.rotation, { x: back.x, z: back.z, duration: 0.4, onComplete: () => { p.waving = false; } }); return; } tween(p.armR.rotation, { z: n % 2 ? -2.2 : -2.75, duration: 0.18, onComplete: wv }); };
      wv();
    } });
    p.jump = 0.6;
    if (soundOK()) { const tn = TNget(); if (tn) tn.voice.triggerAttackRelease(p.gender === 'f' ? 523.25 : 196, 0.35); }
  }

  /* =========================================================
     音訊分析（http/https 才接 MediaElementSource；file:// 或 iOS 用模擬）
     ========================================================= */
  const AN = { ctx: null, an: null, freq: null, time: null, ok: false };
  const canTap = /^https?:$/.test(location.protocol) && !iOS && Y;
  function gesture() {
    if (canTap && !AN.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        AN.ctx = new AC();
        AN.an = AN.ctx.createAnalyser(); AN.an.fftSize = 1024; AN.an.smoothingTimeConstant = 0.78;
        AN.an.connect(AN.ctx.destination);
        Y.players.forEach(p => { AN.ctx.createMediaElementSource(p.audio).connect(AN.an); });
        AN.freq = new Uint8Array(AN.an.frequencyBinCount); AN.time = new Uint8Array(AN.an.fftSize);
        AN.ok = true;
      } catch (e) { console.warn('[hall3d] analyser', e); AN.ok = false; }
    }
    if (AN.ctx && AN.ctx.state !== 'running') AN.ctx.resume();
  }
  document.addEventListener('pointerdown', gesture, true);
  document.addEventListener('keydown', gesture, true);
  const BANDS = 32, bands = new Float32Array(BANDS), peaks = new Float32Array(BANDS);
  let level = 0, levelPeak = 0;
  function analyse(T, playing, beat) {
    if (AN.ok && playing && AN.ctx.state === 'running') {
      AN.an.getByteFrequencyData(AN.freq); AN.an.getByteTimeDomainData(AN.time);
      let sum = 0; for (let i = 0; i < AN.time.length; i++) { const v = (AN.time[i] - 128) / 128; sum += v * v; }
      level = lerp(level, clamp(Math.sqrt(sum / AN.time.length) * 3.4, 0, 1), 0.35);
      const n = AN.freq.length;
      for (let b = 0; b < BANDS; b++) {
        const lo = Math.floor(Math.pow(n * 0.6, b / BANDS)), hi = Math.max(lo + 1, Math.floor(Math.pow(n * 0.6, (b + 1) / BANDS)));
        let m = 0; for (let k = lo; k < hi && k < n; k++) m = Math.max(m, AN.freq[k]);
        bands[b] = lerp(bands[b], m / 255, 0.5);
      }
    } else if (playing) {
      const pulse = Math.pow(1 - (beat % 1), 3);
      level = lerp(level, clamp(0.45 + 0.18 * Math.sin(T * 5.3) * Math.sin(T * 1.7) + 0.2 * pulse + rnd(-0.05, 0.05), 0, 1), 0.25);
      for (let b = 0; b < BANDS; b++) bands[b] = lerp(bands[b], clamp((0.75 - b / 52) * (0.55 + 0.35 * Math.sin(T * (1.6 + b * 0.31) + b) + 0.3 * pulse) + rnd(-0.06, 0.06), 0, 1), 0.3);
    } else {
      level = lerp(level, 0, 0.08);
      for (let b = 0; b < BANDS; b++) bands[b] = lerp(bands[b], 0.02 + 0.02 * Math.sin(T * 2 + b), 0.08);
    }
    for (let b = 0; b < BANDS; b++) peaks[b] = Math.max(bands[b], peaks[b] - 0.012);
    levelPeak = Math.max(level, levelPeak - 0.006);
  }

  /* =========================================================
     演出狀態
     ========================================================= */
  const S = { songId: 'anthem', ver: 'mixed', sync: true, playing: false, time: 0, dur: 0, active: -1, p: 0, bpm: 120, beat: 0 };
  function readState() {
    const cur = Y && Y.current;
    if (cur) {
      const a = cur.audio;
      S.songId = cur.song.id; S.ver = cur.ver.id; S.sync = cur.ver.sync; S.playing = !a.paused;
      S.time = a.currentTime; S.dur = a.duration || 0; S.active = cur.active;
      const L = cur.song.lyrics[S.active];
      S.p = L ? clamp((S.time - L.s) / (L.e - L.s), 0, 1) : 0;
    } else {
      const snap = Y && Y.snapshot(S.songId);
      if (snap) { S.ver = snap.ver; S.sync = snap.sync; S.dur = snap.duration || 0; }
      S.playing = false;
    }
    S.bpm = (SONG_META[S.songId] || SONG_META.anthem).bpm;
  }
  const verLabel = () => { const s = songObj(); const v = s.versions.find(x => x.id === S.ver) || s.versions[0]; return v.label[lang()] || v.label.zh; };
  const voiceOn = g => S.playing && S.sync && S.active >= 0 && (S.ver === 'mixed' || (S.ver === 'male' && g === 'm') || (S.ver === 'female' && g === 'f'));

  /* ---------- LED 大螢幕 ---------- */
  let ledKey = '';
  function drawLED(T) {
    const c = led.c, W = led.w, H = led.h, s = songObj(), L = lang();
    const k = [S.songId, S.ver, S.playing, S.active, Math.round(S.p * 60), Math.floor(S.time), L, Math.floor(T * 2)].join('|');
    if (k === ledKey) return; ledKey = k;
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1d0827'); g.addColorStop(1, '#07020a');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.textBaseline = 'middle';
    c.font = '700 30px "Noto Sans TC", sans-serif'; c.fillStyle = '#e6bd5c';
    c.textAlign = 'left'; c.fillText(`♪ ${s.title[L] || s.title.zh} ・ ${verLabel()}`, 40, 40);
    c.textAlign = 'right'; c.fillText(S.dur ? `${fmt(S.time)} / ${fmt(S.dur)}` : 'YMHS CONCERT HALL', W - 40, 40);
    c.textAlign = 'center';
    if (S.active >= 0 && S.sync) {
      const line = s.lyrics[S.active];
      let fs = 96; c.font = `900 ${fs}px "Noto Serif TC", serif`;
      let tw = c.measureText(line.zh).width; if (tw > W - 120) { fs = Math.floor(fs * (W - 120) / tw); c.font = `900 ${fs}px "Noto Serif TC", serif`; tw = c.measureText(line.zh).width; }
      const y = 160, x0 = W / 2 - tw / 2;
      c.fillStyle = '#6f4b7b'; c.fillText(line.zh, W / 2, y);
      c.save(); c.beginPath(); c.rect(x0, 60, tw * S.p, 200); c.clip();
      const tg = c.createLinearGradient(0, y - fs / 2, 0, y + fs / 2); tg.addColorStop(0, '#fff6d6'); tg.addColorStop(1, '#f2b84b');
      c.fillStyle = tg; c.shadowColor = 'rgba(255,190,80,.9)'; c.shadowBlur = 24; c.fillText(line.zh, W / 2, y); c.restore();
      c.font = '500 30px "Noto Sans TC", sans-serif'; c.fillStyle = '#d9c3e6'; c.fillText(line.en, W / 2, 250);
    } else if (S.playing && !S.sync) {
      c.font = '900 84px "Noto Serif TC", serif'; c.fillStyle = '#ffe6a8'; c.fillText(L === 'en' ? 'Instrumental ♪' : '演奏版 ♪ 一起跟著唱', W / 2, 165);
    } else {
      const pulse = 0.75 + 0.25 * Math.sin(T * 2);
      c.font = '900 92px "Noto Serif TC", serif'; c.fillStyle = `rgba(255,230,168,${pulse})`;
      c.fillText(L === 'en' ? 'Sing Meigang · Carry It On' : '唱響梅岡 ・ 傳承楊中', W / 2, 150);
      c.font = '500 30px "Noto Sans TC", sans-serif'; c.fillStyle = '#d9c3e6';
      c.fillText(t('hudIdle'), W / 2, 238);
    }
    // 進度條與句點
    const px = 40, pw = W - 80, py = H - 34;
    c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(px, py, pw, 8);
    c.fillStyle = '#e6bd5c'; c.fillRect(px, py, S.dur ? pw * clamp(S.time / S.dur, 0, 1) : 0, 8);
    if (S.dur && S.sync) s.lyrics.forEach((l, i) => { c.fillStyle = i === S.active ? '#fff' : i < S.active ? '#e6bd5c' : 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(px + pw * (l.s / S.dur), py + 4, i === S.active ? 8 : 5, 0, Math.PI * 2); c.fill(); });
    c.drawImage(ledMask, 0, 0);
    led.tx.needsUpdate = true;
  }

  /* ---------- 側螢幕：頻譜與 VU ---------- */
  function drawSide(T) {
    { const c = sideL.c, W = sideL.w, H = sideL.h;
      c.fillStyle = '#08030c'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#e6bd5c'; c.font = '700 22px "Noto Sans TC", sans-serif'; c.textAlign = 'center'; c.fillText('SPECTRUM 頻譜', W / 2, 30);
      const n = 24, bw = (W - 40) / n;
      for (let i = 0; i < n; i++) {
        const v = bands[Math.floor(i * BANDS / n)], h = v * (H - 90);
        const g = c.createLinearGradient(0, H - 30, 0, H - 30 - (H - 90)); g.addColorStop(0, '#9c65b9'); g.addColorStop(0.6, '#f2b84b'); g.addColorStop(1, '#ff4a5a');
        c.fillStyle = g; c.fillRect(20 + i * bw + 1, H - 30 - h, bw - 3, h);
        c.fillStyle = '#fff'; c.fillRect(20 + i * bw + 1, H - 32 - peaks[Math.floor(i * BANDS / n)] * (H - 90), bw - 3, 3);
      }
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(20, H - 28, W - 40, 1);
      sideL.tx.needsUpdate = true; }
    { const c = sideR.c, W = sideR.w, H = sideR.h, s = songObj(), meta = SONG_META[S.songId] || SONG_META.anthem;
      c.fillStyle = '#08030c'; c.fillRect(0, 0, W, H);
      c.textAlign = 'center'; c.fillStyle = '#e6bd5c'; c.font = '700 22px "Noto Sans TC", sans-serif'; c.fillText('VU METER 音量', W / 2, 30);
      [0, 1].forEach(ch => {
        const v = clamp(level * (ch ? 0.96 : 1.02) + rnd(-0.01, 0.01), 0, 1), x = 70 + ch * 110, top = 60, hgt = 260;
        for (let k = 0; k < 20; k++) { const on = k / 20 < v; c.fillStyle = on ? (k > 16 ? '#ff4a5a' : k > 12 ? '#f2b84b' : '#5fdc8c') : 'rgba(255,255,255,.07)'; c.fillRect(x - 30, top + hgt - (k + 1) * 13, 60, 10); }
        c.fillStyle = '#d9c3e6'; c.font = '600 18px sans-serif'; c.fillText(ch ? 'R' : 'L', x, top + hgt + 22);
      });
      const db = level > 0.003 ? (20 * Math.log10(level)).toFixed(1) : '-∞';
      c.font = '800 40px "Noto Sans TC", sans-serif'; c.fillStyle = '#fff'; c.fillText(db + ' dB', W / 2, 390);
      c.font = '700 24px "Noto Sans TC", sans-serif'; c.fillStyle = '#e6bd5c'; c.fillText(`♩=${meta.bpm}  ${meta.key} ${lang() === 'en' ? 'major' : '大調'}`, W / 2, 432);
      for (let b = 0; b < 4; b++) { const on = S.playing && Math.floor(S.beat % 4) === b; c.fillStyle = on ? (b ? '#f2b84b' : '#ff4a5a') : 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(W / 2 - 75 + b * 50, 475, 13, 0, Math.PI * 2); c.fill(); }
      void s; sideR.tx.needsUpdate = true; }
  }

  /* ---------- 控制台螢幕 ---------- */
  function drawConsole(T) {
    { const c = monA.c, W = monA.w, H = monA.h;
      c.fillStyle = '#04080c'; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(80,200,255,.15)'; c.lineWidth = 1;
      for (let x = 0; x < W; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
      for (let y = 0; y < H; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.strokeStyle = '#5fe0ff'; c.lineWidth = 2.5; c.beginPath();
      for (let x = 0; x <= W; x += 4) {
        let v;
        if (AN.ok && S.playing) v = (AN.time[Math.floor(x / W * (AN.time.length - 1))] - 128) / 128;
        else v = level * 0.7 * Math.sin(x * 0.06 + T * 18) * Math.sin(x * 0.011 + T * 3);
        const y = H * 0.42 + v * H * 0.32; x ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.stroke();
      const bw = W / BANDS;
      for (let i = 0; i < BANDS; i++) { c.fillStyle = `hsla(${280 - i * 6},80%,60%,.85)`; const h = bands[i] * H * 0.3; c.fillRect(i * bw + 1, H - h, bw - 2, h); }
      c.fillStyle = '#9fe9ff'; c.font = '700 18px monospace'; c.textAlign = 'left'; c.fillText('MAIN L/R  ·  FFT 1024', 12, 24);
      monA.tx.needsUpdate = true; }
    { const c = monB.c, W = monB.w, H = monB.h, s = songObj(), L = lang();
      c.fillStyle = '#0a0610'; c.fillRect(0, 0, W, H);
      c.fillStyle = '#e6bd5c'; c.font = '700 18px "Noto Sans TC", sans-serif'; c.textAlign = 'left';
      c.fillText(`CUE LIST ・ ${s.title[L] || s.title.zh}`, 12, 24);
      c.textAlign = 'right'; c.fillText(`${fmt(S.time)} / ${fmt(S.dur)}`, W - 12, 24); c.textAlign = 'left';
      s.lyrics.forEach((l, i) => {
        const y = 46 + i * 29, on = i === S.active && S.sync;
        if (on) { c.fillStyle = 'rgba(230,189,92,.25)'; c.fillRect(6, y - 4, W - 12, 26); c.fillStyle = '#e6bd5c'; c.fillRect(6, y - 4, (W - 12) * S.p, 3); }
        c.fillStyle = on ? '#fff' : i < S.active ? '#a58fb2' : '#6f5a7c';
        c.font = (on ? '700 ' : '500 ') + '17px "Noto Sans TC", sans-serif';
        c.fillText(`${String(i + 1).padStart(2, '0')}  ${fmt(l.s)}  ${l.zh}`, 14, y + 10);
      });
      monB.tx.needsUpdate = true; }
  }

  /* =========================================================
     HUD（HTML 儀表板）
     ========================================================= */
  const hud = {
    song: $('#hudSong'), ver: $('#hudVer'), line: $('#hudLine'), time: $('#hudTime'), prog: $('#hudProg'), marks: $('#hudMarks'),
    bpm: $('#hudBpm'), key: $('#hudKey'), beats: $$('.hud-beats i'), meter: $('#hudMeter'), spec: $('#hudSpec'),
    now: $('#hudNow')
  };
  const meterC = hud.meter.getContext('2d'), specC = hud.spec.getContext('2d');
  let hudMarkKey = '';
  function updateHUDText() {
    const s = songObj(), L = lang(), meta = SONG_META[S.songId] || SONG_META.anthem;
    hud.song.textContent = s.title[L] || s.title.zh;
    hud.ver.textContent = verLabel();
    const line = S.active >= 0 && S.sync ? s.lyrics[S.active] : null;
    hud.line.textContent = line ? (L === 'en' ? line.en : line.zh) : (S.playing && !S.sync ? (L === 'en' ? 'Instrumental — sing along!' : '演奏版：一起跟著唱！') : t('hudIdle'));
    hud.time.textContent = `${fmt(S.time)} / ${fmt(S.dur)}`;
    hud.prog.style.width = (S.dur ? clamp(S.time / S.dur, 0, 1) * 100 : 0) + '%';
    hud.now.classList.toggle('is-live', S.playing);
    hud.bpm.textContent = meta.bpm; hud.key.textContent = meta.key + (L === 'en' ? ' major' : ' 大調');
    const mk = S.songId + S.dur + S.sync;
    if (mk !== hudMarkKey) { hudMarkKey = mk; hud.marks.innerHTML = S.dur && S.sync ? s.lyrics.map(l => `<i style="left:${(l.s / S.dur) * 100}%"></i>`).join('') : ''; }
    $('#stFps').textContent = fpsShow;
  }
  function drawHUDMeters() {
    const c = meterC, W = 220, H = 124, cx = W / 2, cy = 112, R = 92;
    c.clearRect(0, 0, W, H);
    const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92;
    const seg = [[0, 0.7, '#5fdc8c'], [0.7, 0.87, '#f2b84b'], [0.87, 1, '#ff4a5a']];
    seg.forEach(([f0, f1, col]) => { c.strokeStyle = col; c.lineWidth = 7; c.beginPath(); c.arc(cx, cy, R, a0 + (a1 - a0) * f0, a0 + (a1 - a0) * f1); c.stroke(); });
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5;
    for (let k = 0; k <= 10; k++) { const a = a0 + (a1 - a0) * k / 10; c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)); c.lineTo(cx + Math.cos(a) * (R - 4), cy + Math.sin(a) * (R - 4)); c.stroke(); }
    const db = level > 0.001 ? 20 * Math.log10(level) : -60;
    const f = clamp((db + 40) / 43, 0, 1), a = a0 + (a1 - a0) * f;
    c.strokeStyle = '#fff3d0'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8)); c.stroke();
    const pf = clamp(((levelPeak > 0.001 ? 20 * Math.log10(levelPeak) : -60) + 40) / 43, 0, 1), pa = a0 + (a1 - a0) * pf;
    c.fillStyle = '#ff4a5a'; c.beginPath(); c.arc(cx + Math.cos(pa) * (R + 6), cy + Math.sin(pa) * (R + 6), 3, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e6bd5c'; c.beginPath(); c.arc(cx, cy, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.font = '800 20px "Noto Sans TC", sans-serif'; c.textAlign = 'center';
    c.fillText(db > -59 ? db.toFixed(1) + ' dB' : '-∞ dB', cx, cy - 34);
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '600 11px sans-serif'; c.fillText(t('hudLevel'), cx, cy - 58);
    const s2 = specC; s2.clearRect(0, 0, 220, 54);
    const bw = 220 / BANDS;
    for (let i = 0; i < BANDS; i++) { const h = bands[i] * 50; s2.fillStyle = `hsl(${290 - i * 7},75%,${55 + bands[i] * 15}%)`; s2.fillRect(i * bw + 1, 54 - h, bw - 2, h); }
  }

  /* ---------- 狀態列 ---------- */
  const LIGHT_MODES = ['show', 'house', 'party'];
  let lightMode = 'show', houseBoost = false;
  function refreshStatus() {
    $('#stLights').textContent = t({ show: 'lightShow', house: 'lightHouse', party: 'lightParty' }[lightMode]);
    $('#stCurtain').textContent = t(curtainOpen ? 'stateOpen' : 'stateClosed');
    $('#stLift').textContent = t(liftUp ? 'stateUp' : 'stateDown');
    $('#stMetro').textContent = t(metroOn ? 'stateOn' : 'stateOff');
    const pr = Y ? Y.progress() : {}; $('#stStamps').textContent = `${Object.keys(pr).length} / ${Y ? Y.stampsTotal : 6}`;
  }
  function toggleHouse() { houseBoost = !houseBoost; if (soundOK() && Y) Y.SFX.play('toggle'); }
  function cycleLights() { lightMode = LIGHT_MODES[(LIGHT_MODES.indexOf(lightMode) + 1) % LIGHT_MODES.length]; houseBoost = false; refreshStatus(); if (soundOK() && Y) Y.SFX.play('toggle'); }

  /* =========================================================
     鏡頭預設與巡航
     ========================================================= */
  const PRESETS = {
    overview: { pos: [0, 12, 29], tgt: [0, 4.5, -12] },
    stage: { pos: [0, 5.2, 3.5], tgt: [0, 4, -14] },
    choir: { pos: [3.2, 4.4, -11.2], tgt: [0, 3.4, -16.6] },
    conductor: { pos: [0.55, 3.6, -8.9], tgt: [0, 3.0, -16.5] },
    piano: { pos: [-4.4, 3.6, -8.6], tgt: [-8.4, 2.1, -12.4] },
    console: { pos: [1.6, FOH_Y + 3.4, 15.4], tgt: [0, FOH_Y + 1.6, 8] },
    balcony: { pos: [-15.3, 7.4, 5.6], tgt: [0, 4, -12] }
  };
  let flying = false, tourOn = false, tourTimer = null, tourIdx = 0;
  function fly(name, dur = 1.9) {
    const p = PRESETS[name]; if (!p) return;
    const portrait = camera.aspect < 0.9;
    const pos = p.pos.slice();
    if (name === 'overview' && portrait) { pos[1] = 13.5; pos[2] = 32; }
    const d = reduce.matches ? 0.01 : dur;
    killTweens(camera.position); killTweens(controls.target);
    flying = true;
    tween(camera.position, { x: pos[0], y: pos[1], z: pos[2], duration: d, ease: 'power2.inOut' });
    tween(controls.target, { x: p.tgt[0], y: p.tgt[1], z: p.tgt[2], duration: d, ease: 'power2.inOut', onComplete: () => { flying = false; } });
    $$('[data-cam]').forEach(b => b.classList.toggle('is-on', b.dataset.cam === name));
  }
  function setTour(on) {
    tourOn = on; $('#btnTour').setAttribute('aria-pressed', on);
    clearInterval(tourTimer);
    if (on) { const names = Object.keys(PRESETS); const go = () => { tourIdx = (tourIdx + 1) % names.length; fly(names[tourIdx], 3.2); }; go(); tourTimer = setInterval(go, 6500); }
  }

  /* =========================================================
     控制列與事件
     ========================================================= */
  const dockVer = $('#dockVer');
  function refreshDock() {
    const s = songObj(), L = lang();
    const snap = Y && Y.snapshot(S.songId);
    const cur = snap ? snap.ver : s.versions[0].id;
    const html = s.versions.map(v => `<option value="${v.id}"${v.id === cur ? ' selected' : ''}>${(v.label[L] || v.label.zh)}</option>`).join('');
    if (dockVer.dataset.k !== S.songId + L + cur) { dockVer.innerHTML = html; dockVer.dataset.k = S.songId + L + cur; }
    $$('.song-btn').forEach(b => {
      const on = Y && Y.current && Y.current.song.id === b.dataset.song && !Y.current.audio.paused;
      b.classList.toggle('is-on', b.dataset.song === S.songId);
      b.querySelector('.sb-ico').textContent = on ? '❚❚' : '▶';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  $$('.song-btn').forEach(b => b.addEventListener('click', () => {
    if (!Y) return;
    gesture();
    const id = b.dataset.song, cur = Y.current;
    if (cur && cur.song.id === id && !cur.audio.paused) Y.pause(); else { S.songId = id; Y.play(id); }
    if (!curtainOpen) toggleCurtain(true);
    refreshDock();
  }));
  dockVer.addEventListener('change', () => { Y && Y.setVersion(S.songId, dockVer.value); });
  $$('[data-cam]').forEach(b => b.addEventListener('click', () => { setTour(false); fly(b.dataset.cam); if (Y) Y.SFX.play('tab'); }));
  $('#btnTour').addEventListener('click', () => setTour(!tourOn));
  $('#btnLights').addEventListener('click', cycleLights);
  $('#btnCurtain').addEventListener('click', () => toggleCurtain());
  $('#btnLift').addEventListener('click', () => toggleLift());
  $('#btnMetro').addEventListener('click', () => { gesture(); TNget(); toggleMetro(); });
  $('#btnPitch').addEventListener('click', () => playPitch());
  $('#btnBlossom').addEventListener('click', () => blossomRain());
  $('#btnApplause').addEventListener('click', () => applause(4));
  const hudToggle = $('#hudToggle');
  hudToggle.addEventListener('click', () => { const on = hudToggle.getAttribute('aria-pressed') !== 'true'; hudToggle.setAttribute('aria-pressed', on); frame.classList.toggle('show-gauge', on); });
  // 3D 全螢幕（以固定定位覆蓋，手機也適用）
  const btnMax = $('#btnMax');
  let maxed = false;
  function setMax(on) {
    maxed = on;
    // .app-shell 使用 container query（含 layout containment），fixed 定位會被侷限，因此全螢幕時移到 body 下
    if (on) document.body.appendChild(frame); else host.appendChild(frame);
    frame.classList.toggle('is-max', on); host.classList.toggle('is-max', on); document.body.classList.toggle('no-scroll', on);
    btnMax.setAttribute('aria-pressed', on);
    setTimeout(resize, 60);
  }
  btnMax.addEventListener('click', () => setMax(!maxed));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && maxed) setMax(false); });

  window.addEventListener('ymhs:state', e => {
    const d = e.detail || {};
    if (d.id) S.songId = d.id;
    if (d.playing && !curtainOpen) toggleCurtain(true);
    if (!d.playing && d.ended) { applause(4.5); standTimer = 5; Y && Y.toast(t('toastBravo')); blossomRain(7); bow(conductor); }
    refreshDock();
  });
  window.addEventListener('ymhs:line', () => { ledKey = ''; });
  window.addEventListener('ymhs:award', () => refreshStatus());
  window.addEventListener('ymhs:quiz', e => { const d = e.detail || {}; if (d.score === d.total) { applause(4); blossomRain(8); standTimer = 4; } });
  window.addEventListener('ymhs:settings', () => { ledKey = ''; refreshDock(); refreshStatus(); setHint(); });

  /* ---------- 提示 ---------- */
  const hint = $('#hallHint');
  function setHint() {
    hint.textContent = t(coarse ? 'hallHintTouch' : 'hallHintDesk');
    hint.classList.add('is-show'); clearTimeout(setHint.tm); setHint.tm = setTimeout(() => hint.classList.remove('is-show'), 7000);
  }

  /* =========================================================
     點擊與滑鼠懸停
     ========================================================= */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const tip = $('#hallTip');
  function hitAt(x, y) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hs = ray.intersectObjects(hits, false);
    for (const h of hs) { let o = h.object; while (o && !o.userData.hit) o = o.parent; if (o) return { o, point: h.point }; }
    return null;
  }
  let down = null, hoverEv = null, hoverAt = 0;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; if (tourOn) setTour(false); });
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), quick = performance.now() - down.t < 600;
    down = null;
    if (moved > 7 || !quick) return;
    const h = hitAt(e.clientX, e.clientY);
    if (!h) return;
    gesture();
    ping(h.point);
    h.o.userData.hit.act();
    if (coarse) showTip(h.o.userData.hit.tip, e.clientX, e.clientY, 1600);
  });
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') hoverEv = e; });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; canvas.style.cursor = ''; });
  canvas.addEventListener('wheel', () => { if (tourOn) setTour(false); }, { passive: true });
  function showTip(key, x, y, ms) {
    const r = frame.getBoundingClientRect();
    tip.textContent = t(key); tip.hidden = false;
    tip.style.left = clamp(x - r.left + 14, 8, r.width - 240) + 'px'; tip.style.top = clamp(y - r.top + 16, 8, r.height - 40) + 'px';
    if (ms) { clearTimeout(showTip.tm); showTip.tm = setTimeout(() => { tip.hidden = true; }, ms); }
  }
  function hoverTick(now) {
    if (!hoverEv || now - hoverAt < 90 || down) return;
    hoverAt = now;
    const e = hoverEv; hoverEv = null;
    const h = hitAt(e.clientX, e.clientY);
    if (h) { canvas.style.cursor = 'pointer'; showTip(h.o.userData.hit.tip, e.clientX, e.clientY); }
    else { canvas.style.cursor = ''; tip.hidden = true; }
  }

  /* =========================================================
     尺寸、可見度、後製（Bloom）
     ========================================================= */
  let composer = null, bloom = null;
  if (!LOW) {
    try {
      const [ec, rp, ub, op] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/OutputPass.js')
      ]);
      composer = new ec.EffectComposer(renderer);
      composer.addPass(new rp.RenderPass(scene, camera));
      bloom = new ub.UnrealBloomPass(new THREE.Vector2(512, 512), 0.6, 0.5, 1.6);
      composer.addPass(bloom);
      composer.addPass(new op.OutputPass());
    } catch (e) { composer = null; }
  }
  function resize() {
    const w = Math.max(1, wrap.clientWidth), h = Math.max(1, wrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 66 : camera.aspect < 1.25 ? 58 : 50;
    camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
  }
  new ResizeObserver(resize).observe(wrap);
  resize();
  let visible = true;
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.01 }).observe(host);

  /* =========================================================
     每一影格
     ========================================================= */
  const clock = new THREE.Clock();
  let T = 0, lastBeatInt = -1, lastHud = 0, lastSide = 0, lastCurtain = 0;
  let fpsN = 0, fpsT = 0, fpsShow = '--';
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  const PALETTE = [0x9c65b9, 0xf2b84b, 0xff4a7a, 0x5fd0ff, 0xffe9c4, 0xb48cff, 0xff8f5a, 0x7dffcf].map(h => new THREE.Color(h));
  const camMin = new THREE.Vector3(-16.4, 0.7, -21.5), camMax = new THREE.Vector3(16.4, 16.8, 33.6);
  const tgtMin = new THREE.Vector3(-15, 0, -21), tgtMax = new THREE.Vector3(15, 14, 30);

  function onBeat(bi) {
    hud.beats.forEach((b, i) => b.classList.toggle('is-on', i === ((bi % 4) + 4) % 4));
    if (metroOn && soundOK()) { const tn = TNget(); if (tn) try { tn.tick.triggerAttackRelease(bi % 4 === 0 ? 'C6' : 'G5', 0.03); } catch (e) {} }
    if (S.playing && bi % 8 === 0 && (level > 0.3 || !S.sync)) { const i = (bi / 8) % 2 ? 1 : 0; timpani[i].wob = 0.8; const arm = i ? timpanist.armR : timpanist.armL; killTweens(arm.rotation); tween(arm.rotation, { x: -1.6, duration: 0.09, onComplete: () => tween(arm.rotation, { x: -0.9, duration: 0.3 }) }); }
    if (S.playing && (S.ver === 'inst' || Math.random() < 0.7)) {
      const s = songObj(), base = s.pitch.tonic.map(midiOf);
      const scale = [0, 2, 4, 5, 7, 9, 11];
      for (let k = 0; k < (S.ver === 'inst' ? 3 : 2); k++) pressKey(base[0] - 12 + scale[(Math.random() * 7) | 0] + 12 * ((Math.random() * 2) | 0));
      pressKey(base[(Math.random() * 3) | 0] - 12);
    }
  }

  function update(dt, now) {
    readState();
    const meta = SONG_META[S.songId] || SONG_META.anthem;
    const s = songObj();
    if (S.playing) S.beat = (S.time - s.lyrics[0].s) * meta.bpm / 60 + 4;
    else if (metroOn) { metroBeat += dt * meta.bpm / 60; S.beat = metroBeat; }
    const bi = Math.floor(S.beat);
    if (bi !== lastBeatInt && (S.playing || metroOn)) { lastBeatInt = bi; onBeat(bi); }
    analyse(T, S.playing, S.beat);

    /* 合唱團 */
    let anyVoice = false;
    singers.forEach(p => {
      const on = voiceOn(p.gender) || p.sing > 0;
      if (on) anyVoice = true;
      const target = on ? 0.35 + level * 1.4 * (0.55 + 0.45 * Math.sin(T * 9 + p.ph)) + (p.sing > 0 ? 0.6 : 0) : 0.22;
      p.mouth.scale.y = lerp(p.mouth.scale.y, clamp(target, 0.2, 1.6), 0.3);
      p.head.rotation.z = on ? 0.05 * Math.sin(T * 1.6 + p.ph) : lerp(p.head.rotation.z, 0, 0.1);
      p.head.rotation.x = on ? -0.12 - level * 0.08 : lerp(p.head.rotation.x, 0, 0.1);
      p.up.rotation.y = on ? 0.04 * Math.sin(T * 1.1 + p.ph) : 0;
      if (p.jump > 0) { p.jump = Math.max(0, p.jump - dt * 2.2); p.g.position.y = p.baseY + Math.sin((1 - p.jump) * Math.PI) * 0.28; }
      if (p.sing > 0) p.sing -= dt;
    });
    // 音符粒子
    if (anyVoice && !reduce.matches) {
      noteAcc += dt * (2 + level * 8);
      while (noteAcc > 1) { noteAcc -= 1; const p = singers[(Math.random() * singers.length) | 0]; if (voiceOn(p.gender) || p.sing > 0) spawnNote(p.head.getWorldPosition(tmpV).add(tmpV2.set(rnd(-0.2, 0.2), 0.3, 0.2))); }
    }
    notes.forEach(n => {
      if (n.life <= 0) return;
      n.life -= dt * 0.45; n.sp.position.x += n.vx * dt; n.sp.position.y += n.vy * dt;
      n.sp.material.opacity = Math.min(1, n.life * 2) * 0.9; n.sp.material.rotation = Math.sin(T * 3 + n.vx * 10) * 0.3;
      if (n.life <= 0) n.sp.visible = false;
    });

    /* 指揮 */
    const ca = conductor;
    if (S.playing) {
      const b = ((S.beat % 4) + 4) % 4, i = Math.floor(b), f = b - i;
      const PAT = [[0.15, 0.05], [0.42, 0.5], [0.42, -0.55], [0.85, 0.0]];
      const A = PAT[i], B = PAT[(i + 1) % 4], sm = f * f * (3 - 2 * f);
      const liftA = A[0] + (B[0] - A[0]) * sm + 0.22 * Math.sin(Math.PI * f), lat = A[1] + (B[1] - A[1]) * sm;
      ca.armR.rotation.x = lerp(ca.armR.rotation.x, -(0.95 + liftA * 0.95), 0.35);
      ca.armR.rotation.z = lerp(ca.armR.rotation.z, 0.15 + lat * 0.75, 0.35);
      ca.armL.rotation.x = lerp(ca.armL.rotation.x, -(0.6 + level * 1.1), 0.12);
      ca.armL.rotation.z = lerp(ca.armL.rotation.z, -0.3 - lat * 0.15, 0.12);
      if (!ca.bowing) ca.up.rotation.x = lerp(ca.up.rotation.x, 0.05 + level * 0.06, 0.1);
      ca.head.rotation.y = 0.15 * Math.sin(T * 0.7);
    } else if (!ca.bowing) {
      ca.armR.rotation.x = lerp(ca.armR.rotation.x, curtainOpen ? -1.25 : -0.3, 0.06);
      ca.armR.rotation.z = lerp(ca.armR.rotation.z, 0.2, 0.06);
      ca.armL.rotation.x = lerp(ca.armL.rotation.x, curtainOpen ? -1.15 : -0.25, 0.06);
      ca.armL.rotation.z = lerp(ca.armL.rotation.z, -0.2, 0.06);
    }

    /* 鋼琴伴奏與琴鍵 */
    const pPlaying = S.playing || pianistPlay > 0;
    if (pianistPlay > 0) pianistPlay -= dt;
    pianist.armL.rotation.x = lerp(pianist.armL.rotation.x, pPlaying ? -1.12 + 0.07 * Math.sin(T * 10.5) : -1.0, 0.3);
    pianist.armR.rotation.x = lerp(pianist.armR.rotation.x, pPlaying ? -1.12 + 0.07 * Math.sin(T * 12.3 + 1) : -1.0, 0.3);
    pianist.armL.rotation.z = -0.18 + (pPlaying ? 0.05 * Math.sin(T * 3.1) : 0);
    pianist.armR.rotation.z = 0.18 + (pPlaying ? 0.05 * Math.sin(T * 2.7 + 2) : 0);
    pianist.up.rotation.z = pPlaying ? 0.05 * Math.sin(T * 1.3) : 0;
    let keysDirty = false;
    keyPress.forEach((v, n) => { const nv = v - dt * 5; if (nv <= 0) keyPress.delete(n); else keyPress.set(n, nv); keysDirty = true; });
    if (keysDirty) updateKeys();

    /* 定音鼓膜振動 */
    timpani.forEach(tp => { if (tp.wob > 0) { tp.wob = Math.max(0, tp.wob - dt * 2.5); tp.head.position.y = 0.885 + Math.sin(T * 60) * 0.012 * tp.wob; tp.head.scale.setScalar(1 + Math.sin(T * 47) * 0.01 * tp.wob); } });

    /* 管風琴燈與控制台儀表 */
    organFlash = Math.max(0, organFlash - dt * 0.5);
    if (now - lastSide > 33) {
      pipeXs.forEach((x, i) => {
        const b = bands[Math.floor((Math.abs(x) / 7.7) * (BANDS - 1))];
        const v = clamp(b * 1.6 + organFlash, 0, 2.4) * (S.playing || organFlash > 0 ? 1 : 0.25) + 0.08;
        lampI.setColorAt(i, tmpC.setRGB(v * 2.2, v * 1.5, v * 0.55));
      });
      lampI.instanceColor.needsUpdate = true;
      for (let c2 = 0; c2 < CH; c2++) {
        const v = bands[Math.floor(c2 * BANDS / CH)] * (c2 < 14 ? 1 : level * 1.4);
        for (let sg = 0; sg < SEG; sg++) { const on = sg / SEG < v; meterI.setColorAt(c2 * SEG + sg, on ? tmpC.setRGB(sg > 7 ? 2 : sg > 5 ? 2 : 0.3, sg > 7 ? 0.25 : sg > 5 ? 1.5 : 1.8, 0.3) : tmpC.setRGB(0.05, 0.05, 0.05)); }
        faders[c2].position.z = lerp(faders[c2].position.z, 0.48 - clamp(v, 0, 1) * 0.36, 0.2);
      }
      meterI.instanceColor.needsUpdate = true;
      drawSide(T);
      if (Math.floor(now / 66) % 2 === 0) drawConsole(T);
      drawHUDMeters();
      lastSide = now;
    }
    if (now - lastHud > 120) { drawLED(T); updateHUDText(); lastHud = now; }

    /* 燈光 */
    const themeLight = document.documentElement.dataset.theme === 'light' || (document.documentElement.dataset.theme === 'system' && !matchMedia('(prefers-color-scheme: dark)').matches);
    let house = lightMode === 'house' ? 1 : lightMode === 'party' ? 0.12 : (S.playing ? 0.22 : 0.55);
    if (houseBoost) house = house > 0.6 ? 0.15 : 1;
    if (themeLight) house = Math.max(house, 0.4);
    hemi.intensity = lerp(hemi.intensity, 0.1 + 0.55 * house, 0.05);
    chandeliers.forEach((c, i) => {
      c.g.rotation.y += dt * 0.05 * (i % 2 ? -1 : 1);
      c.g.rotation.z = Math.sin(T * 0.5 + c.ph) * 0.012;
      if (c.light) c.light.intensity = lerp(c.light.intensity, 15 + 110 * house, 0.05);
    });
    candleGlow.color.setRGB(1.2 + 2.2 * house, 0.9 + 1.6 * house, 0.5 + 0.9 * house);
    crystalMat.emissiveIntensity = 0.15 + 0.6 * house;
    M.lampGlow.color.setRGB(0.6 + 2.0 * house, 0.45 + 1.5 * house, 0.25 + 0.9 * house);
    key.intensity = lerp(key.intensity, lightMode === 'party' ? 0.8 : curtainOpen ? 1.9 : 1.0, 0.05);
    wash.forEach(w => { w.intensity = lerp(w.intensity, lightMode === 'party' ? 200 : 600, 0.05); });
    const lineCol = PALETTE[(Math.max(0, S.active) + (S.songId === 'meigang' ? 3 : 0)) % PALETTE.length];
    M.cyc.color.lerp(tmpC.copy(lightMode === 'party' ? PALETTE[Math.floor(T * 0.8) % PALETTE.length] : S.playing ? lineCol : PALETTE[0]).multiplyScalar(0.55), 0.03);
    movers.forEach((m, i) => {
      const active = lightMode === 'party' || (lightMode === 'show' && (S.playing || curtainOpen));
      const fast = lightMode === 'party' ? 1.8 : S.playing ? 0.6 : 0.15;
      const ax = m.x * 0.55 + Math.sin(T * fast + m.ph) * (lightMode === 'party' ? 9 : 4);
      const az = -13.5 + Math.cos(T * fast * 0.8 + m.ph * 1.7) * (lightMode === 'party' ? 6 : 2.5);
      const ay = lightMode === 'party' && i % 2 ? 10 + Math.sin(T * 1.3 + i) * 3 : STAGE_Y;
      m.aim.lerp(tmpV.set(ax, ay, lightMode === 'party' && i % 2 ? 8 : az), 0.08);
      m.tgt.position.copy(m.aim);
      m.head.getWorldPosition(tmpV2); m.spot.position.copy(tmpV2);
      m.head.lookAt(m.aim);
      const col = lightMode === 'party' ? tmpC.setHSL((T * 0.15 + i * 0.25) % 1, 0.9, 0.6) : S.playing ? lineCol : tmpC.setHex(0xfff1dc);
      m.col.lerp(col, 0.08);
      const inten = active ? (S.playing ? 260 + level * 520 : lightMode === 'party' ? 520 : 180) : 0;
      m.spot.intensity = lerp(m.spot.intensity, inten, 0.08);
      m.spot.color.copy(m.col);
      m.beam.material.color.copy(m.col);
      m.beam.material.opacity = clamp(m.spot.intensity / 800, 0, 1) * 0.2;
      m.beam.visible = m.beam.material.opacity > 0.005;
      m.lens.material.color.copy(m.col).multiplyScalar(0.5 + m.spot.intensity / 300);
    });
    // 追蹤燈
    followTarget.getWorldPosition(tmpV); tmpV.y += 1.2; followPos.lerp(tmpV, 0.06);
    followTgt.position.copy(followPos);
    const fOn = lightMode !== 'house' && (S.playing || followTarget !== conductor.g || curtainOpen);
    follow.intensity = lerp(follow.intensity, fOn ? 1600 : 0, 0.05);
    followBeam.lookAt(followPos);
    followBeam.scale.set(1, 1, followBeam.position.distanceTo(followPos));
    const fr = Math.tan(follow.angle) * 1; followBeam.scale.x = followBeam.scale.y = fr * followBeam.scale.z;
    followBeam.material.opacity = clamp(follow.intensity / 1600, 0, 1) * 0.03;
    followBeam.visible = followBeam.material.opacity > 0.004;
    // 旋轉台燈珠跑馬燈
    liftLights.forEach((l, i) => { const v = 0.5 + 0.5 * Math.sin(T * 4 - i * 0.5); l.material.color.setRGB(0.6 + 2 * v, 0.4 + 1.4 * v, 0.15 + 0.4 * v); });

    /* 布幕擺動 */
    if (now - lastCurtain > 33) {
      lastCurtain = now;
      curtains.forEach((c, ci) => {
        const pos = c.d.geo.attributes.position, b = c.d.base;
        for (let i = 0; i < pos.count; i++) {
          const x = b[i * 3], y = b[i * 3 + 1];
          const sway = 0.06 * Math.sin(T * 0.9 + x * 0.5 + ci) * (0.5 - y / 11.3);
          pos.setZ(i, c.d.amp * Math.sin(x * c.d.freq) + c.d.amp * 0.3 * Math.sin(x * c.d.freq * 2.3) + sway);
        }
        pos.needsUpdate = true; c.d.geo.computeVertexNormals();
      });
    }

    /* 節拍器 */
    const swing = S.playing || metroOn;
    pend.rotation.z = lerp(pend.rotation.z, swing ? 0.42 * Math.sin(Math.PI * S.beat) : 0, swing ? 0.5 : 0.05);

    /* 帶位員 */
    ushers.forEach(u => {
      if (u.waving) { u.legL.rotation.x = u.legR.rotation.x = 0; return; }
      u.ph += dt * 0.16;
      const k = 0.5 - 0.5 * Math.cos(u.ph), z = lerp(-2.4, 13.6, k), dir = Math.sin(u.ph) >= 0 ? 0 : Math.PI;
      u.g.position.set(u.x, floorY(z), z);
      u.g.rotation.y = lerp(u.g.rotation.y, dir, 0.08);
      const sw = Math.sin(T * 6.5 + u.x) * 0.45 * Math.min(1, Math.abs(Math.sin(u.ph)) * 4);
      u.legL.rotation.x = sw; u.legR.rotation.x = -sw; u.armL.rotation.x = -sw * 0.6;
      if (u.jump > 0) u.jump = Math.max(0, u.jump - dt * 2);
    });
    engineer.head.rotation.y = 0.3 * Math.sin(T * 0.4);
    if (engineer.jump > 0) engineer.jump = Math.max(0, engineer.jump - dt * 2);

    /* 觀眾 */
    if (standTimer > 0) { standTimer -= dt; crowdStand = lerp(crowdStand, 1, 0.06); } else crowdStand = lerp(crowdStand, 0, 0.05);
    if (crowdClap > 0) crowdClap -= dt;
    const animCrowd = S.playing || crowdClap > 0 || crowdStand > 0.002;
    if (animCrowd || crowdDirty) { updateCrowd(T, S.playing, meta.bpm / 60); crowdDirty = animCrowd; }

    /* 校徽緩慢擺動 */
    medallions.forEach((m, i) => { if (!G || !G.isTweening(m.rotation)) m.rotation.z = Math.sin(T * 0.6 + i) * 0.04; });

    /* 梅花雨 */
    if (petalTime > 0) {
      petalTime -= dt;
      petals.forEach((q, i) => {
        q.p.addScaledVector(q.v, dt); q.p.x += Math.sin(T * 1.3 + i) * dt * 0.4;
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        if (q.p.y < 0.2 && petalTime > 2) q.p.y = rnd(14, 18);
        dummy.position.copy(q.p); dummy.rotation.copy(q.r); dummy.scale.setScalar(petalTime < 1 ? Math.max(0.01, petalTime) : 1); dummy.updateMatrix(); petalI.setMatrixAt(i, dummy.matrix);
      });
      dummy.scale.set(1, 1, 1);
      petalI.instanceMatrix.needsUpdate = true;
      if (petalTime <= 0) petalI.visible = false;
    }
    pings.forEach(q => {
      if (q.life <= 0) return;
      q.life -= dt * 1.8; q.m.lookAt(camera.position); q.m.scale.setScalar(1 + (1 - q.life) * 2.5); q.m.material.opacity = Math.max(0, q.life);
      if (q.life <= 0) q.m.visible = false;
    });
  }

  function clampCam() {
    if (flying) return;
    camera.position.clamp(camMin, camMax);
    controls.target.clamp(tgtMin, tgtMax);
  }

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible && !maxed) return;
    T += dt;
    const now = performance.now();
    hoverTick(now);
    update(dt, now);
    controls.update();
    clampCam();
    if (composer) composer.render(); else renderer.render(scene, camera);
    fpsN++; fpsT += dt; if (fpsT > 1) { fpsShow = Math.round(fpsN / fpsT) + ' fps'; fpsN = 0; fpsT = 0; }
  });

  /* ---------- 開幕 ---------- */
  setLoad(100, 'Ready');
  refreshStatus(); refreshDock(); setHint();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ledKey = ''; });
  setTimeout(() => {
    loading.classList.add('is-done');
    host.classList.add('is-ready');
    fly('overview', 3.2);
    setTimeout(() => toggleCurtain(true), reduce.matches ? 0 : 1400);
  }, 250);
  window.YMHS_HALL = { fly, toggleCurtain, toggleLift, applause, blossomRain, scene, camera, renderer, state: S };
})();
