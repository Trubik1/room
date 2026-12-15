import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { createRoom } from './room.js';
import { createBed } from './bed.js';
import { createDeskAndSetup } from './deskAndSetup.js';
import { createPcTower, TOWER_INFO } from './pcTower.js';
import { createCharacters } from './characters.js';
import { DESK, clamp } from './utils.js';

/* ------------------------------------------------------------------ */
/*  Renderer                                                           */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('scene');
const loader = document.getElementById('loader');
const hint = document.getElementById('hint');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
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
const hemi = new THREE.HemisphereLight(0xfff2e2, 0xb1978c, 0.78);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0xfff0e2, 0.07);
scene.add(ambient);

// Warm window-like key light with soft shadows.
const sun = new THREE.DirectionalLight(0xffdfb6, 2.85);
sun.position.set(-5.6, 9.2, 5.8);
sun.target.position.set(0.55, 0.95, -1.25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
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
const bounce = new THREE.DirectionalLight(0xd4e4ff, 0.24);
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
screenGlow.position.set(-1.35, 2.56, -2.02);
scene.add(screenGlow);

// Second, softer fill in front of the portrait dashboard on the left.
const sideScreenGlow = new THREE.PointLight(0xffe2c4, 2.4, 3.0, 2.0);
sideScreenGlow.position.set(-2.36, 2.5, -1.92);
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

// Gentle warm daylight bounce just inside the left-wall window.
const windowFill = new THREE.PointLight(0xffdfb8, 2.4, 5.5, 2.0);
windowFill.position.set(-3.7, 2.85, -0.45);
scene.add(windowFill);

/* ------------------------------------------------------------------ */
/*  Camera & controls ("spirit observer" view)                         */
/* ------------------------------------------------------------------ */

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 90);

const HOME_TARGET = new THREE.Vector3(-0.05, 1.8, -0.3);
const HOME_OFFSET = new THREE.Vector3(9.4, 6.4, 12.8);

function applyHomeView() {
  // Pull back a little on narrow/portrait screens so the whole room stays in frame.
  const aspect = window.innerWidth / window.innerHeight;
  const pullBack = aspect < 1.3 ? clamp(1.3 / aspect, 1, 2.0) : 1;
  camera.position.copy(HOME_TARGET).addScaledVector(HOME_OFFSET, pullBack);
  controls.target.copy(HOME_TARGET);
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

applyHomeView();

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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

/* ------------------------------------------------------------------ */
/*  Animation loop                                                     */
/* ------------------------------------------------------------------ */

// Optional ?t=6.0 starts the clock at a given moment, ?freeze=1 holds it there
// (both are handy for checking the coffee sip frame by frame).
const params = new URLSearchParams(window.location.search);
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
  room.update(elapsed, dt);

  // Subtle breathing of the practical screen glow.
  screenGlow.intensity = 5.0 + Math.sin(elapsed * 1.1) * 0.3;
  pcGlow.intensity = 2.5 + Math.sin(elapsed * 0.9 + 1.2) * 0.3;

  renderer.render(scene, camera);

  renderedFrames++;
  if (renderedFrames === 2) {
    document.body.classList.add('ready');
    loader?.setAttribute('aria-hidden', 'true');
  }
}

animate();

// Small debugging handle for tinkering in the browser console.
window.cozyRoom = { scene, camera, controls, renderer, room, bed, desk, tower, characters, lights: { hemi, ambient, sun, bounce, screenGlow, sideScreenGlow, pcGlow, windowFill } };
