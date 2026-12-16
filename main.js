import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { createRoom } from './room.js';
import { createBed } from './bed.js';
import { createDeskAndSetup } from './deskAndSetup.js';
import { createPcTower, TOWER_INFO } from './pcTower.js';
import { createCharacters } from './characters.js';
import { createAtmosphere, MOODS } from './atmosphere.js';
import { ROOM, DESK, clamp } from './utils.js';

const query = new URLSearchParams(window.location.search);
const initialMood = MOODS.includes(query.get('mood')) ? query.get('mood') : 'day';

/* ------------------------------------------------------------------ */
/*  Renderer                                                           */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const loader = document.getElementById('loader');
const hint = document.getElementById('hint');

// Phones / tablets get a slightly lower pixel ratio and lighter shadow map so
// portrait mode stays fast and cool.
const isTouch = window.matchMedia('(pointer: coarse)').matches;
const isCompact = isTouch || Math.min(window.innerWidth, window.innerHeight) < 720;
const pixelRatioCap = isCompact ? 1.5 : 2;
const targetPixelRatio = () => Math.min(window.devicePixelRatio || 1, pixelRatioCap);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(targetPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

/* ------------------------------------------------------------------ */
/*  Scene & environment                                                */
/* ------------------------------------------------------------------ */

const scene = new THREE.Scene();

// Neutral studio environment for gentle reflections on glass, metal and screens.
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const roomEnvironment = new RoomEnvironment();
const envRT = pmrem.fromScene(roomEnvironment, 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.3;
roomEnvironment.dispose?.();
pmrem.dispose();

/* ------------------------------------------------------------------ */
/*  Lights                                                             */
/* ------------------------------------------------------------------ */

// Soft sky/ground fill.
const hemi = new THREE.HemisphereLight(0xfff0de, 0xb1978c, 0.7);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xfff0e2, 0.05);
scene.add(ambient);

// Warm window-like key light with soft shadows.
const sun = new THREE.DirectionalLight(0xffd9ad, 3.05);
sun.position.set(-5.6, 9.2, 5.8);
sun.target.position.set(0.55, 0.95, -1.25);
sun.castShadow = true;
const shadowSize = isCompact ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
sun.shadow.camera.left = -8.5;
sun.shadow.camera.right = 8.5;
sun.shadow.camera.top = 9.0;
sun.shadow.camera.bottom = -8.5;
sun.shadow.camera.near = 0.5;
sun.shadow.camera.far = 32;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3.5;
scene.add(sun);
scene.add(sun.target);

// Very soft cool bounce from the open side of the diorama.
const bounce = new THREE.DirectionalLight(0xd4e4ff, 0.3);
bounce.position.set(7, 4, 8);
bounce.target.position.set(0.2, 1.5, -1.0);
scene.add(bounce);
scene.add(bounce.target);

/* ------------------------------------------------------------------ */
/*  Room modules                                                       */
/* ------------------------------------------------------------------ */

const room = createRoom();
scene.add(room.group);

const bed = createBed();
scene.add(bed.group);

const desk = createDeskAndSetup();
scene.add(desk.group);

const tower = createPcTower();
scene.add(tower.group);

const characters = createCharacters({ mug: desk.mug });
scene.add(characters.group);

/* ------------------------------------------------------------------ */
/*  Practical glow lights (monitors, PC, window)                       */
/* ------------------------------------------------------------------ */

// Cool-blue glow spilling from the main screen onto the keyboard and the character.
const screenGlow = new THREE.PointLight(0xbcd4ff, 5.2, 4.4, 2.0);
screenGlow.position.set(1.70, 2.56, -2.24);
scene.add(screenGlow);

// Second, softer fill in front of the portrait dashboard on the left.
const sideScreenGlow = new THREE.PointLight(0xffe2c4, 2.4, 3.0, 2.0);
sideScreenGlow.position.set(0.83, 2.5, -2.14);
scene.add(sideScreenGlow);

// Soft pink spill from the glass side of the tower.
const towerNormal = new THREE.Vector3(Math.sin(TOWER_INFO.rotationY), 0, Math.cos(TOWER_INFO.rotationY));
const pcGlow = new THREE.PointLight(0xff98d2, 2.6, 3.4, 2.0);
pcGlow.position.set(
  TOWER_INFO.x + towerNormal.x * 0.72,
  DESK.topY + 0.68,
  TOWER_INFO.z + towerNormal.z * 0.72
);
scene.add(pcGlow);

// Gentle warm daylight bounce just inside the back-wall window.
const windowFill = new THREE.PointLight(0xffdfb8, 2.4, 5.5, 2.0);
windowFill.position.set(-1.05, 2.85, -2.15);
scene.add(windowFill);

// Warm glow from the fairy lights strung along the top of both walls.
const fairyGlow = new THREE.PointLight(0xffc386, 1.25, 8.5, 2.0);
fairyGlow.position.set(0.8, 4.35, -1.8);
scene.add(fairyGlow);

// Soft warm spill from the monitor light bar onto the desk and keyboard.
const barGlow = new THREE.PointLight(0xffd2a0, 0.85, 2.6, 2.0);
barGlow.position.set(1.82, DESK.topY + 1.42, -2.28);
scene.add(barGlow);

/* ------------------------------------------------------------------ */
/*  Camera & controls ("spirit observer" view)                         */
/* ------------------------------------------------------------------ */

const FOV = 36;
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 110);

const HOME_TARGET = new THREE.Vector3(-0.05, 1.85, -0.35);
const HOME_OFFSET = new THREE.Vector3(-9.4, 6.4, 12.8);
const PORTRAIT_TARGET = new THREE.Vector3(-0.1, 2.3, -0.1);

const DEG = Math.PI / 180;
const BASE_AZIMUTH = Math.atan2(HOME_OFFSET.x, HOME_OFFSET.z);
const BASE_ELEVATION = Math.atan2(HOME_OFFSET.y, Math.hypot(HOME_OFFSET.x, HOME_OFFSET.z));
// On a tall phone screen the room's long axis is turned to run down the display
// (camera swings round towards the open right side and looks a bit more from above).
const PORTRAIT_AZIMUTH = -82 * DEG;
const PORTRAIT_ELEVATION = 42 * DEG;

// Bounding box corners of the whole diorama, used to fit the home view to any aspect.
const FIT_POINTS = [];
{
  const xs = [ROOM.left - 0.02, ROOM.right + ROOM.wallThickness + 0.05];
  const ys = [-ROOM.floorThickness - 0.08, ROOM.height + 0.09];
  const zs = [ROOM.back - ROOM.wallThickness - 0.05, ROOM.front + 0.02];
  for (const x of xs) for (const y of ys) for (const z of zs) FIT_POINTS.push(new THREE.Vector3(x, y, z));
}

const _homeDir = new THREE.Vector3();
const _homeRight = new THREE.Vector3();
const _homeUp = new THREE.Vector3();
const _homeRel = new THREE.Vector3();
const _homeTarget = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

function applyHomeView() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const aspect = w / h;

  // 0 = desktop landscape framing, 1 = phone portrait framing.
  const raw = clamp((1.35 - aspect) / (1.35 - 0.55), 0, 1);
  const t = raw * raw * (3 - 2 * raw);

  const azimuth = BASE_AZIMUTH + (PORTRAIT_AZIMUTH - BASE_AZIMUTH) * t;
  const elevation = BASE_ELEVATION + (PORTRAIT_ELEVATION - BASE_ELEVATION) * t;
  _homeDir.set(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation)
  ).normalize();
  _homeRight.crossVectors(_worldUp, _homeDir).normalize();
  _homeUp.crossVectors(_homeDir, _homeRight);
  _homeTarget.lerpVectors(HOME_TARGET, PORTRAIT_TARGET, t);

  const tanV = Math.tan((FOV * DEG) / 2);
  const tanH = tanV * aspect;
  const marginX = 0.9;
  const marginY = 0.82;

  // Smallest camera distance that keeps every corner inside the frame.
  let dist = 6;
  for (const p of FIT_POINTS) {
    _homeRel.subVectors(p, _homeTarget);
    const a = _homeRel.dot(_homeDir);
    const u = Math.abs(_homeRel.dot(_homeRight));
    const v = Math.abs(_homeRel.dot(_homeUp));
    dist = Math.max(dist, a + u / (tanH * marginX), a + v / (tanV * marginY));
  }
  dist = clamp(dist, 6, 34);

  camera.fov = FOV;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.position.copy(_homeTarget).addScaledVector(_homeDir, dist);
  controls.target.copy(_homeTarget);
  controls.update();
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 0.85;
controls.enablePan = false;
controls.minDistance = 2.4;
controls.maxDistance = 34;
controls.minPolarAngle = 0.35;
// Camera can never dip below the target height (and therefore never under the floor).
controls.maxPolarAngle = Math.PI / 2 - 0.06;
controls.target.copy(HOME_TARGET);
controls.update();

let viewTouched = false;
controls.addEventListener('start', () => { viewTouched = true; });

applyHomeView();

/* ------------------------------------------------------------------ */
/*  Atmosphere / time-of-day scenarios                                 */
/* ------------------------------------------------------------------ */

const atmosphere = createAtmosphere({
  scene,
  renderer,
  room,
  desk,
  initialMood,
  lights: {
    hemi, ambient, sun, bounce, screenGlow, sideScreenGlow, pcGlow, windowFill, fairyGlow, barGlow,
  },
});

const MOOD_THEME = {
  day: '#eadccf',
  sunset: '#d9a79b',
  night: '#111830',
  rain: '#93a5b4',
};
const themeMeta = document.querySelector('meta[name="theme-color"]');
const moodButtons = [...document.querySelectorAll('.mood-btn')];

function applyMoodUI(mood) {
  document.body.dataset.mood = mood;
  for (const btn of moodButtons) {
    btn.setAttribute('aria-pressed', btn.dataset.mood === mood ? 'true' : 'false');
  }
  themeMeta?.setAttribute('content', MOOD_THEME[mood] || MOOD_THEME.day);
}

function chooseMood(mood) {
  if (!MOODS.includes(mood)) return;
  atmosphere.setScenario(mood);
  applyMoodUI(mood);
}

for (const btn of moodButtons) {
  btn.addEventListener('click', () => chooseMood(btn.dataset.mood));
}
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const idx = ['1', '2', '3', '4'].indexOf(e.key);
  if (idx !== -1) chooseMood(MOODS[idx]);
});
applyMoodUI(initialMood);

/* ------------------------------------------------------------------ */
/*  UI niceties                                                        */
/* ------------------------------------------------------------------ */

const dismissHint = () => hint?.classList.add('is-hidden');
renderer.domElement.addEventListener('pointerdown', dismissHint, { once: true });
renderer.domElement.addEventListener('wheel', dismissHint, { once: true, passive: true });

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(targetPixelRatio());
  renderer.setSize(w, h);
  // Rotating a phone before the user has grabbed the camera refits the room.
  if (!viewTouched) applyHomeView();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

/* ------------------------------------------------------------------ */
/*  Animation loop                                                     */
/* ------------------------------------------------------------------ */

// Optional ?t=6.0 starts the clock at a given moment, ?freeze=1 holds it there
// (both are handy for checking the coffee sip frame by frame).
const params = query;
const timeParam = Number.parseFloat(params.get('t'));
const freezeTime = params.get('freeze') === '1';
let elapsed = Number.isFinite(timeParam) ? Math.max(0, timeParam) : 0;

const clock = new THREE.Clock();
let renderedFrames = 0;

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  if (!freezeTime) elapsed += dt;

  controls.update();

  characters.update(elapsed, dt);
  desk.update(elapsed, dt);
  tower.update(elapsed, dt);
  atmosphere.update(dt, elapsed);
  room.update(elapsed, dt);

  renderer.render(scene, camera);

  renderedFrames++;
  if (renderedFrames === 2) {
    document.body.classList.add('ready');
    loader?.setAttribute('aria-hidden', 'true');
  }
}

animate();

// Small debugging handle for tinkering in the browser console.
window.cozyRoom = { scene, camera, controls, renderer, room, bed, desk, tower, characters, atmosphere, lights: { hemi, ambient, sun, bounce, screenGlow, sideScreenGlow, pcGlow, windowFill, fairyGlow, barGlow } };
