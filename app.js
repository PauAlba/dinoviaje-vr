import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// ---------- básicos ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = new THREE.Color(0x8fd3ff);
scene.background = SKY;
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b4f3a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(3, 8, 2);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 200);
camera.position.set(0, 1.25, 0);
scene.add(camera); // para que el fundido (hijo de la cámara) se dibuje

// Cúpula de cielo: tapa el passthrough cuando ya estamos dentro del museo
const dome = new THREE.Mesh(
  new THREE.SphereGeometry(80, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; void main(){ float t=clamp(p.y*1.4+.35,0.,1.); gl_FragColor=vec4(mix(vec3(1.,.82,.6),vec3(.45,.75,1.),t),1.); }'
  }));
dome.renderOrder = -10;
scene.add(dome);

// Fundido a negro (esfera alrededor de la cabeza)
const fadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false });
const fade = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 8), fadeMat);
fade.renderOrder = 999;
fade.visible = false;
camera.add(fade);

const world = new THREE.Group(); // se mueve el mundo para "teletransportar"
scene.add(world);

// ---------- sonido (sintetizado, sin archivos) ----------
let ac;
function audio() { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; }
function noiseBuf(a, secs) { const b = a.createBuffer(1, a.sampleRate * secs, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function roar(pitch = 1) {
  const a = audio(), t = a.currentTime, dur = 1.3;
  const out = a.createGain(); env(out, t, 0.08, 0.9, dur); out.connect(a.destination);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900 * pitch, t); lp.frequency.exponentialRampToValueAtTime(250 * pitch, t + dur); lp.Q.value = 4; lp.connect(out);
  const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(130 * pitch, t); o.frequency.exponentialRampToValueAtTime(55 * pitch, t + dur);
  const lfo = a.createOscillator(); lfo.frequency.value = 28; const lg = a.createGain(); lg.gain.value = 18 * pitch; lfo.connect(lg).connect(o.frequency);
  o.connect(lp); o.start(t); o.stop(t + dur); lfo.start(t); lfo.stop(t + dur);
  const n = a.createBufferSource(); n.buffer = noiseBuf(a, dur); const ng = a.createGain(); ng.gain.value = 0.5; n.connect(ng).connect(lp); n.start(t);
}
function chime() {
  const a = audio(), t = a.currentTime;
  [523, 659, 784, 1047].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f; env(g, t + i * 0.09, 0.01, 0.25, 0.7); o.connect(g).connect(a.destination); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.8); });
}
function whoosh() {
  const a = audio(), t = a.currentTime, n = a.createBufferSource(); n.buffer = noiseBuf(a, 1);
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.5; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(3000, t + 0.6);
  const g = a.createGain(); env(g, t, 0.15, 0.6, 0.9); n.connect(bp).connect(g).connect(a.destination); n.start(t);
}
function brushSfx() {
  const a = audio(), t = a.currentTime, n = a.createBufferSource(); n.buffer = noiseBuf(a, 0.25);
  const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
  const g = a.createGain(); env(g, t, 0.02, 0.25, 0.22); n.connect(hp).connect(g).connect(a.destination); n.start(t);
}
function say(text) {
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'es-MX'; u.rate = 0.95; u.pitch = 1.15; speechSynthesis.speak(u); } catch (e) { }
}

// ---------- estaciones ----------
const STATIONS = {
  entrada: { pad: 'PISO_Entrada', text: '¡Hola, explorador! Toca el portal mágico para viajar al pasado.' },
  oeste: { pad: 'PISO_Oeste', text: 'Llegaste al Triásico y al Jurásico. A tu derecha hay un fósil: ¡límpialo con tu pincel! Y toca a los dinosaurios. Si tocas un cartel, se acerca para que lo leas.' },
  este: { pad: 'PISO_Este', text: '¡Bienvenido al Cretácico! Toca al Tiranosaurio, si te atreves. Toca un cartel para verlo de cerca.' },
  final: { pad: 'PISO_Final', text: 'Los dinosaurios no desaparecieron del todo: ¡las aves son sus descendientes! Toca la pantalla para jugar otra vez.' },
};
const ORDER = ['entrada', 'oeste', 'este', 'final'];
let current = 'entrada', busy = false;
const YAW = Math.PI / 2; // el pasillo (+X) queda hacia adelante (-Z)

// ---------- estado ----------
let museo, mixer, isAR = false;
const nodes = {};
const dinos = {};   // nombre -> {root, idle, jump, ficha, pitch}
const proxies = []; // cajas invisibles para tocar cosas
let fosil = { progress: 0, done: false };
const fichas = [];
const pulsing = [];
const msg = document.getElementById('msg');

function placeStation(name) {
  const pad = nodes[STATIONS[name].pad];
  const padPos = STATIONS[name].pos;
  world.rotation.set(0, YAW, 0);
  const v = padPos.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), YAW);
  world.position.set(-v.x, -padPos.y, -v.z);
}

function setMuseumVisible(on) {
  // En passthrough (AR) la entrada muestra solo el portal y la bienvenida sobre tu cuarto real
  const keep = new Set(['PORTAL', 'PANTALLA_Bienvenida']);
  for (const c of museo.children) c.visible = on || keep.has(c.name);
  for (const f of fichas) if (!f.userData.shown) f.visible = false;
  dome.visible = on || !isAR;
}

function goTo(name, instant = false) {
  if (busy) return;
  const doIt = () => {
    current = name; yaw = 0; pitch = -0.1; closeViewer(false);
    placeStation(name);
    setMuseumVisible(!(isAR && name === 'entrada'));
    msg.textContent = { entrada: 'Entrada: toca el portal', oeste: 'Triásico y Jurásico', este: 'Cretácico', final: '¡Fin del viaje!' }[name] + '  ·  flechas ← → cambian de estación';
    say(STATIONS[name].text);
  };
  if (instant) return doIt();
  busy = true; whoosh(); fade.visible = true;
  let t0 = performance.now();
  const step = () => {
    const k = (performance.now() - t0) / 350;
    if (k < 1) { fadeMat.opacity = k; requestAnimationFrame(step); return; }
    fadeMat.opacity = 1; doIt(); t0 = performance.now();
    const back = () => { const k2 = (performance.now() - t0) / 450; fadeMat.opacity = Math.max(0, 1 - k2); if (k2 < 1) requestAnimationFrame(back); else { fade.visible = false; busy = false; } };
    back();
  };
  // requestAnimationFrame no corre en XR inmersivo: usamos un temporizador simple
  if (renderer.xr.isPresenting) {
    fadeMat.opacity = 1; setTimeout(() => { doIt(); setTimeout(() => { fadeMat.opacity = 0.5; setTimeout(() => { fadeMat.opacity = 0; fade.visible = false; busy = false; }, 150); }, 150); }, 250);
  } else step();
}

function restart() {
  for (const f of fichas) { f.userData.shown = false; f.visible = false; }
  fosil.progress = 0; fosil.done = false;
  nodes.FOSIL_tierra.visible = true; fosilHidden.forEach(o => o.visible = false); nodes.FOSIL_tierra.scale.copy(nodes.FOSIL_tierra.userData.s0);
  goTo('entrada');
}

function showFicha(f) {
  if (!f) return;
  f.userData.shown = true; f.visible = true;
  f.userData.pop = 0; // animación de aparecer
}

function dinoTap(d) {
  const D = dinos[d];
  roar(D.pitch);
  if (D.jump) {
    D.jump.reset().setEffectiveWeight(1).fadeIn(0.15).play();
    D.idle.fadeOut(0.15);
  }
  showFicha(D.ficha);
}

function brushFossil(amount) {
  if (fosil.done) return;
  fosil.progress = Math.min(1, fosil.progress + amount);
  const t = nodes.FOSIL_tierra, s0 = t.userData.s0;
  t.scale.set(s0.x, s0.y * (1 - fosil.progress * 0.95), s0.z);
  brushSfx();
  if (fosil.progress >= 1) {
    fosil.done = true; t.visible = false; fosilHidden.forEach(o => o.visible = true); chime();
    showFicha(nodes.PANTALLA_Ficha_Eoraptor);
    say('¡Encontraste la huella de un Eoraptor, uno de los primeros dinosaurios!');
  }
}

// ---------- ver un cartel de cerca ----------
// Al tocar un cartel se acerca frente a la cara; al tocar de nuevo regresa.
// En Bienvenida y Final, tocar el cartel ya cercano hace su acción (portal / otra vez).
const VIEW_ACTION = { PANTALLA_Bienvenida: 'portal', PANTALLA_Final: 'final' };
const viewer = new THREE.Group(); viewer.visible = false; scene.add(viewer);
const viewerMat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const cardGeo = new THREE.PlaneGeometry(0.88, 0.55);
{ const uv = cardGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); } // texturas glTF van sin flipY
const viewerCard = new THREE.Mesh(cardGeo, viewerMat);
const viewerBack = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false }));
viewerBack.position.z = -0.05; viewerBack.renderOrder = 50; viewerCard.renderOrder = 51;
viewerCard.userData = { id: 'viewer' }; viewerBack.userData = { id: 'cerrar' };
viewer.add(viewerBack, viewerCard);
let viewerAction = null;
function blip(up = true) {
  const a = audio(), t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(up ? 520 : 780, t); o.frequency.exponentialRampToValueAtTime(up ? 780 : 520, t + 0.12);
  env(g, t, 0.01, 0.18, 0.18); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.2);
}
function openViewer(name) {
  let map = null; nodes[name]?.traverse(o => { if (!map && o.isMesh && o.material.map) map = o.material.map; });
  if (!map) return;
  viewerMat.map = map; viewerMat.needsUpdate = true; viewerAction = VIEW_ACTION[name] || null;
  const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
  const head = new THREE.Vector3(), fwd = new THREE.Vector3();
  cam.getWorldPosition(head); cam.getWorldDirection(fwd); fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
  viewer.position.copy(head).addScaledVector(fwd, 0.85); viewer.position.y = head.y - 0.05;
  viewer.lookAt(head.x, viewer.position.y, head.z);
  if (!renderer.xr.isPresenting) pitch = -0.05;
  viewer.userData.pop = 0; viewer.scale.setScalar(0.3); viewer.visible = true;
  blip(true);
}
function closeViewer(sound = true) { if (!viewer.visible) return; viewer.visible = false; viewerAction = null; if (sound) blip(false); }

function onActivate(id) {
  if (id === 'viewer') { const a = viewerAction; closeViewer(!a); if (a) onActivate(a); return; }
  if (id === 'cerrar') { closeViewer(); return; }
  if (id.startsWith('ver:')) { openViewer(id.slice(4)); return; }
  if (id === 'portal') { chime(); goTo('oeste'); }
  else if (id === 'sig_oeste') goTo('este');
  else if (id === 'sig_este') goTo('final');
  else if (id === 'final') restart();
  else if (id === 'fosil') brushFossil(0.34);
  else if (id.startsWith('dino:')) dinoTap(id.slice(5));
}

// ---------- cargar el museo ----------
const loader = new GLTFLoader();
loader.load('museo.glb', (gltf) => {
  museo = gltf.scene;
  world.add(museo);
  museo.traverse(o => { if (o.name) nodes[o.name] = nodes[o.name] || o; if (o.isMesh) o.frustumCulled = !o.isSkinnedMesh; });

  // Pantallas: material sin luz para que se lean nítidas
  museo.traverse(o => {
    if (!o.isMesh) return;
    let p = o; while (p && !(p.name || '').startsWith('PANTALLA_')) p = p.parent;
    if (!p) return;
    const map = o.material.map || o.material.emissiveMap;
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    const name = (o.material.name || '').replace(/^DV_Pant_/, '');
    const mat = o.material = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.02, side: THREE.DoubleSide, toneMapped: false });
    // Carteles finales (Figma) en pantallas/<nombre>.png; si falta alguno se queda el del modelo
    if (name) new THREE.TextureLoader().load('pantallas/' + name + '.png', t => {
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
      mat.map = t; mat.needsUpdate = true;
    }, undefined, () => {});
  });

  for (const n of Object.keys(nodes)) if (n.startsWith('PANTALLA_Ficha_')) { fichas.push(nodes[n]); nodes[n].visible = false; nodes[n].userData.s0 = nodes[n].scale.clone(); }
  for (const s of Object.values(STATIONS)) { const p = new THREE.Vector3(); nodes[s.pad].getWorldPosition(p); s.pos = new THREE.Vector3(p.x, -0.226, p.z); }
  nodes.FOSIL_tierra.userData.s0 = nodes.FOSIL_tierra.scale.clone();
  fosilHidden = nodes.FOSIL.children.filter(o => /huella|hueso/.test(o.name));
  fosilHidden.forEach(o => o.visible = false);

  // Animaciones
  mixer = new THREE.AnimationMixer(museo);
  const PITCH = { TRex: 0.7, Apatosaurus: 0.55, Stegosaurus: 0.8, Triceratops: 0.75, Parasaurolophus: 1.25, Velociraptor: 1.7 };
  for (const n of Object.keys(nodes)) if (n.startsWith('DINO_')) {
    const d = n.slice(5);
    const idleClip = gltf.animations.find(a => a.name === 'Idle_' + d);
    const jumpClip = gltf.animations.find(a => a.name === 'Jump_' + d);
    const D = dinos[d] = { root: nodes[n], pitch: PITCH[d] || 1, ficha: nodes['PANTALLA_Ficha_' + d] };
    if (idleClip) { D.idle = mixer.clipAction(idleClip); D.idle.play(); D.idle.time = Math.random() * idleClip.duration; }
    if (jumpClip) { D.jump = mixer.clipAction(jumpClip); D.jump.setLoop(THREE.LoopOnce, 1); D.jump.clampWhenFinished = true; }
  }
  mixer.addEventListener('finished', e => {
    for (const D of Object.values(dinos)) if (e.action === D.jump) { D.idle.reset().fadeIn(0.3).play(); D.jump.fadeOut(0.3); }
  });
  mixer.update(0);
  museo.updateMatrixWorld(true);

  // Cajas invisibles para tocar (más rápido que tocar mallas con esqueleto)
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const addProxy = (obj, id, grow = 0) => {
    const b = new THREE.Box3().setFromObject(obj); b.expandByScalar(grow);
    const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(size.x, 0.05), Math.max(size.y, 0.05), Math.max(size.z, 0.05)), proxyMat);
    m.position.copy(c); m.userData = { id, target: obj }; world.add(m); proxies.push(m);
  };
  addProxy(nodes.PORTAL, 'portal');
  addProxy(nodes.PANTALLA_Siguiente_Oeste, 'sig_oeste', 0.03);
  addProxy(nodes.PANTALLA_Siguiente_Este, 'sig_este', 0.03);
  for (const n of ['PANTALLA_Bienvenida', 'PANTALLA_Triasico', 'PANTALLA_Jurasico', 'PANTALLA_Cretacico', 'PANTALLA_Final'])
    if (nodes[n]) addProxy(nodes[n], 'ver:' + n);
  addProxy(nodes.FOSIL, 'fosil', 0.05);
  for (const d of Object.keys(dinos)) addProxy(dinos[d].root, 'dino:' + d);
  for (const f of fichas) { f.visible = true; addProxy(f, 'ver:' + f.name); f.visible = false; }
  pulsing.push(nodes.PANTALLA_Siguiente_Oeste, nodes.PANTALLA_Siguiente_Este, nodes.PANTALLA_Final);
  for (const p of pulsing) p.userData.s0 = p.scale.clone();
  nodes.FOSIL_tierra.userData.s0 = nodes.FOSIL_tierra.scale.clone();
  fosilBox = new THREE.Box3().setFromObject(nodes.FOSIL_tierra).expandByScalar(0.08);

  // Pincel: se guarda para ponerlo en la mano en VR
  pincel = nodes.PINCEL;
  preparePincel();

  goTo('entrada', true);
  document.getElementById('load').remove();
  setupXRButtons();
}, (e) => { if (e.total) document.getElementById('pct').textContent = Math.round(e.loaded / e.total * 100) + '%'; },
  (err) => { document.getElementById('load').textContent = 'No se pudo cargar museo.glb: ' + err.message; });

let fosilBox, fosilHidden = [];

// ---------- pincel en la mano ----------
let pincel, pincelTip = new THREE.Vector3(), pincelHolder = new THREE.Group();
function preparePincel() {
  // Calcula el eje largo del pincel y pone las cerdas hacia adelante (-Z) en la mano
  const inv = new THREE.Matrix4().copy(pincel.matrixWorld).invert();
  const box = new THREE.Box3();
  const cer = new THREE.Box3();
  pincel.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    box.union(bb); if (o.name.includes('cerdas')) cer.union(bb);
  });
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const dir = new THREE.Vector3(); dir[axis] = Math.sign(cer.getCenter(new THREE.Vector3())[axis] - center[axis]) || 1;
  // pieza interior con la escala del mundo (0.1) y orientada
  const inner = new THREE.Group();
  const s = pincel.getWorldScale(new THREE.Vector3());
  pincel.parent.remove(pincel);
  pincel.position.set(0, 0, 0); pincel.quaternion.identity(); pincel.scale.copy(s);
  inner.add(pincel);
  pincel.position.copy(center).multiply(s).negate();
  const q = new THREE.Quaternion().setFromUnitVectors(dir, new THREE.Vector3(0, 0, -1));
  inner.quaternion.copy(q);
  // la mano agarra el mango: corremos el pincel hacia adelante
  const half = size[axis] * s[axis] / 2;
  inner.position.set(0, 0, -half * 0.6);
  pincelHolder.add(inner);
  pincelHolder.rotation.x = -0.5; // un poco inclinado como se sostiene un pincel
  pincelHolder.userData.tipLocal = new THREE.Vector3(0, 0, -half * 0.6 - half);
  pincelHolder.visible = false;
  scene.add(pincelHolder);
}

// ---------- controles VR ----------
const raycaster = new THREE.Raycaster();
const controllers = [];
const factory = new XRControllerModelFactory();
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  line.scale.z = 4; c.add(line);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.015), new THREE.MeshBasicMaterial({ color: 0xffe066 }));
  dot.visible = false; scene.add(dot);
  c.userData = { line, dot, hover: null, i };
  c.addEventListener('connected', e => {
    c.userData.source = e.data;
    if (e.data.handedness === 'right' || (e.data.handedness !== 'left' && !pincelHolder.parent?.isXRGrip)) {
      grip.add(pincelHolder); pincelHolder.visible = true; pincelHolder.parent.isXRGrip = true;
    }
  });
  c.addEventListener('disconnected', () => { c.userData.source = null; });
  c.addEventListener('selectstart', () => {
    audio();
    const h = c.userData.hover;
    if (h) { onActivate(h.userData.id); pulse(c, 0.6, 60); }
    else closeViewer();
  });
  scene.add(c);
  const grip = renderer.xr.getControllerGrip(i);
  grip.add(factory.createControllerModel(grip));
  scene.add(grip);
  controllers.push(c);
}

function pulse(c, v, ms) { try { c.userData.source?.gamepad?.hapticActuators?.[0]?.pulse(v, ms); } catch (e) { } }

function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function pick() {
  if (viewer.visible) return raycaster.intersectObjects([viewerCard, viewerBack], false)[0] || null;
  const hits = raycaster.intersectObjects(proxies, false);
  for (const h of hits) if (visibleChain(h.object.userData.target) && visibleChain(world)) return h;
  return null;
}

const tmpM = new THREE.Matrix4();
function updateControllers() {
  for (const c of controllers) {
    if (!c.userData.source) { c.userData.dot.visible = false; continue; }
    tmpM.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpM);
    const h = pick();
    c.userData.hover = h ? h.object : null;
    c.userData.line.scale.z = h ? h.distance : 4;
    c.userData.line.material.color.set(h ? 0xffe066 : 0xffffff);
    c.userData.dot.visible = !!h; if (h) c.userData.dot.position.copy(h.point);
  }
}

// Girar con el joystick (30°), rotando el mundo alrededor de la cabeza
let turnReady = true;
function snapTurn() {
  const s = renderer.xr.getSession(); if (!s) return;
  let x = 0;
  for (const src of s.inputSources) if (src.gamepad && src.gamepad.axes.length >= 4) { const v = src.gamepad.axes[2]; if (Math.abs(v) > Math.abs(x)) x = v; }
  if (Math.abs(x) < 0.3) { turnReady = true; return; }
  if (!turnReady || Math.abs(x) < 0.75) return;
  turnReady = false;
  const d = Math.sign(x) * Math.PI / 6;
  const head = new THREE.Vector3(); renderer.xr.getCamera().getWorldPosition(head);
  const p = world.position.clone().sub(head).applyAxisAngle(new THREE.Vector3(0, 1, 0), d).add(head);
  world.position.set(p.x, world.position.y, p.z);
  world.rotation.y += d;
}

// Cepillar el fósil con la punta del pincel
const tipW = new THREE.Vector3(), lastTip = new THREE.Vector3(), tipInMuseo = new THREE.Vector3();
let brushAcc = 0, lastTipValid = false;
function updateBrush() {
  if (!pincelHolder.visible || !fosilBox || fosil.done || current !== 'oeste') { lastTipValid = false; return; }
  tipW.copy(pincelHolder.userData.tipLocal); pincelHolder.localToWorld(tipW);
  tipInMuseo.copy(tipW); world.worldToLocal(tipInMuseo);
  if (fosilBox.containsPoint(tipInMuseo)) {
    if (lastTipValid) {
      brushAcc += tipW.distanceTo(lastTip);
      if (brushAcc > 0.12) { brushAcc = 0; brushFossil(0.1); for (const c of controllers) pulse(c, 0.3, 40); }
    }
    lastTip.copy(tipW); lastTipValid = true;
  } else lastTipValid = false;
}

// ---------- ratón (computadora) ----------
let yaw = 0, pitch = -0.1, dragging = false, moved = 0, lx = 0, ly = 0;
const ndc = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', e => { dragging = true; moved = 0; lx = e.clientX; ly = e.clientY; audio(); });
addEventListener('pointerup', e => {
  if (dragging && moved < 6 && !renderer.xr.isPresenting && museo) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const h = pick(); if (h) onActivate(h.object.userData.id); else closeViewer();
  }
  dragging = false;
});
addEventListener('pointermove', e => {
  if (!museo) return;
  if (dragging) {
    const dx = e.clientX - lx, dy = e.clientY - ly; moved += Math.abs(dx) + Math.abs(dy); lx = e.clientX; ly = e.clientY;
    yaw += dx * 0.005; pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, -1.2, 1.2);
  } else if (!renderer.xr.isPresenting) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    renderer.domElement.style.cursor = pick() ? 'pointer' : 'grab';
  }
});
addEventListener('keydown', e => {
  if (e.key === 'Escape') closeViewer();
  const i = ORDER.indexOf(current);
  if (e.key === 'ArrowRight' && i < ORDER.length - 1) goTo(ORDER[i + 1]);
  if (e.key === 'ArrowLeft' && i > 0) goTo(ORDER[i - 1]);
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- entrar a VR / passthrough ----------
async function setupXRButtons() {
  const bAR = document.getElementById('bAR'), bVR = document.getElementById('bVR');
  if (!navigator.xr) { msg.textContent = 'En la computadora: arrastra para mirar, clic para tocar, ← → para cambiar de estación. Abre esta página en el Quest para la versión VR.'; return; }
  const ar = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
  const vr = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
  bAR.disabled = !ar; bVR.disabled = !vr;
  bAR.onclick = () => start('immersive-ar');
  bVR.onclick = () => start('immersive-vr');
}
async function start(mode) {
  audio();
  const session = await navigator.xr.requestSession(mode, { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
  isAR = mode === 'immersive-ar';
  scene.background = isAR ? null : SKY;
  await renderer.xr.setSession(session);
  current = 'entrada'; busy = false; fade.visible = false;
  goTo('entrada', true);
  session.addEventListener('end', () => {
    isAR = false; scene.background = SKY; pincelHolder.visible = false;
    camera.position.set(0, 1.25, 0); goTo('entrada', true);
  });
}

// ---------- bucle ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  if (mixer) mixer.update(dt);
  if (!renderer.xr.isPresenting) camera.rotation.set(pitch, yaw, 0, 'YXZ');
  else { updateControllers(); snapTurn(); updateBrush(); }
  for (const p of pulsing) { const k = 1 + Math.sin(t * 3) * 0.04; p.scale.copy(p.userData.s0).multiplyScalar(k); }
  if (viewer.visible && viewer.userData.pop < 1) { viewer.userData.pop = Math.min(1, viewer.userData.pop + dt * 5); viewer.scale.setScalar(0.3 + 0.7 * (1 - Math.pow(1 - viewer.userData.pop, 3))); }
  for (const f of fichas) if (f.visible && f.userData.pop < 1) { f.userData.pop = Math.min(1, f.userData.pop + dt * 4); const k = 0.3 + 0.7 * (1 - Math.pow(1 - f.userData.pop, 3)); f.scale.copy(f.userData.s0).multiplyScalar(k); }
  renderer.render(scene, camera);
});
