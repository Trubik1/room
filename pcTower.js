import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  DESK, roundedBox, box, cylinder, sphere, standard, applyShadows, createGlowTexture,
} from './utils.js';

/** Where the tower sits on the desktop and which way its glass faces. */
export const TOWER_INFO = {
  x: 3.60,
  y: DESK.topY,
  z: -2.35,
  rotationY: -0.55,
  scale: 0.92,
};

/**
 * The tower model is authored in Blender (blender/build_pc_tower.py) and
 * exported to assets/pc_tower.glb in the same local frame as this group:
 * +X right, +Y up, +Z towards the glass side panel.
 */
const MODEL_URL = new URL('./assets/pc_tower.glb', import.meta.url).href;

// Emissive materials in the GLB that cycle through RGB hues in JS.
const RGB_MATERIALS = [
  { name: 'rgb_rear_ring', phase: 0.15 },
  { name: 'rgb_pump_ring', phase: 0.35 },
  { name: 'rgb_rad_edge', phase: 0.55 },
  { name: 'rgb_ram_0', phase: 0.2 },
  { name: 'rgb_ram_1', phase: 0.4 },
];

// Slots modelled in Blender for the rainbow strip along the GPU top edge.
const GPU_STRIP = { x: -0.11, yFront: 0.602, zFront: 0.0238, yTop: 0.612, zTop: 0.005 };

// Hello Kitty stands on the graphics card backplate, just in front of the pump.
const KITTY_POS = { x: -0.05, y: 0.608, z: -0.085, scale: 0.78 };

/* ------------------------------------------------------------------ */
/*  Rainbow strip texture                                              */
/* ------------------------------------------------------------------ */

function createRainbowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 8;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, `hsl(${i * 60}, 92%, 62%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  Hello Kitty figurine                                               */
/* ------------------------------------------------------------------ */

function createHelloKitty() {
  const kitty = new THREE.Group();
  kitty.name = 'helloKitty';

  const white = standard(0xfbf8f4, { roughness: 0.32, metalness: 0.02 });
  const red = standard(0xd9343f, { roughness: 0.38 });
  const black = standard(0x1b1b21, { roughness: 0.3 });
  const yellow = standard(0xf2b632, { roughness: 0.38 });

  // Body and little feet.
  const body = roundedBox(0.16, 0.14, 0.1, 0.048, white, 5);
  body.position.y = 0.075;
  kitty.add(body);

  for (const sx of [-0.047, 0.047]) {
    const foot = sphere(0.036, white, 16, 12);
    foot.scale.set(1, 0.78, 1.25);
    foot.position.set(sx, 0.028, 0.022);
    kitty.add(foot);

    const arm = sphere(0.032, white, 14, 10);
    arm.scale.set(0.85, 1.25, 0.9);
    arm.position.set(sx > 0 ? 0.098 : -0.098, 0.09, 0.012);
    arm.rotation.z = sx > 0 ? -0.45 : 0.45;
    kitty.add(arm);
  }

  // Head.
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.192;
  kitty.add(headGroup);

  const head = sphere(0.097, white, 28, 20);
  head.scale.set(1.08, 0.93, 0.9);
  headGroup.add(head);

  // Ears.
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.039, 0.078, 18), white);
    ear.position.set(sx * 0.066, 0.079, -0.004);
    ear.rotation.z = -sx * 0.36;
    headGroup.add(ear);
  }

  // Red bow on her left ear (viewer's right, +X because the figure faces +Z).
  const bow = new THREE.Group();
  bow.position.set(0.07, 0.075, 0.064);
  bow.rotation.z = 0.28;
  const leftLoop = sphere(0.042, red, 18, 12);
  leftLoop.scale.set(1.05, 0.72, 0.42);
  leftLoop.position.x = -0.036;
  leftLoop.rotation.z = 0.5;
  const rightLoop = leftLoop.clone();
  rightLoop.position.x = 0.036;
  rightLoop.rotation.z = -0.5;
  const knot = sphere(0.023, red, 16, 12);
  knot.scale.set(0.9, 0.9, 0.75);
  bow.add(leftLoop, rightLoop, knot);
  headGroup.add(bow);

  // Black bead eyes.
  for (const sx of [-1, 1]) {
    const eye = sphere(0.0165, black, 16, 12);
    eye.scale.set(0.86, 1.15, 0.55);
    eye.position.set(sx * 0.039, 0.004, 0.081);
    headGroup.add(eye);
  }

  // Yellow nose.
  const nose = sphere(0.0145, yellow, 16, 12);
  nose.scale.set(1.2, 0.85, 0.72);
  nose.position.set(0, -0.02, 0.0855);
  headGroup.add(nose);

  // Whiskers (two per side, kept minimal).
  const whiskerMat = standard(0x45454f, { roughness: 0.6 });
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const whisker = box(0.05, 0.0045, 0.0045, whiskerMat);
      whisker.position.set(sx * 0.127, -0.014 + k * 0.024, 0.055);
      whisker.rotation.z = sx * (k === 0 ? -0.16 : 0.12);
      headGroup.add(whisker);
    }
  }

  applyShadows(kitty, true, true);
  return kitty;
}

/* ------------------------------------------------------------------ */
/*  Tower factory (async: loads the Blender-built GLB)                 */
/* ------------------------------------------------------------------ */

export async function createPcTower() {
  const group = new THREE.Group();
  group.name = 'pcTower';
  group.position.set(TOWER_INFO.x, TOWER_INFO.y, TOWER_INFO.z);
  group.rotation.y = TOWER_INFO.rotationY;
  group.scale.setScalar(TOWER_INFO.scale);

  const glowTex = createGlowTexture();

  // Blender model: case, AIO, GPU, RAM, fans, cables.
  const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  const model = gltf.scene;
  model.name = 'pcTowerModel';
  group.add(model);

  const matByName = new Map();
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) {
      if (m && m.name) matByName.set(m.name, m);
    }
  });

  const rgbEntries = [];
  for (const def of RGB_MATERIALS) {
    const m = matByName.get(def.name);
    if (!m) continue;
    m.toneMapped = false;
    rgbEntries.push({ mat: m, phase: def.phase });
  }

  // Glass side panel, glints and case glow live in Three.js for crisp transparency.
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.735, 1.088, 0.01),
    new THREE.MeshPhysicalMaterial({
      color: 0xd2ebff,
      transparent: true,
      opacity: 0.12,
      roughness: 0.035,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  glass.position.set(0, 0.6875, 0.312);
  glass.renderOrder = 10;
  group.add(glass);

  const glintMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.94), glintMat);
  glint.position.set(0.1, 0.7, 0.3178);
  glint.rotation.z = -0.32;
  glint.renderOrder = 11;
  group.add(glint);
  const glint2 = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.94), glintMat);
  glint2.position.set(0.155, 0.7, 0.3178);
  glint2.rotation.z = -0.32;
  glint2.renderOrder = 11;
  group.add(glint2);

  // Rainbow strip along the GPU top edge.
  const rainbowTex = createRainbowTexture();
  const stripMat = new THREE.MeshBasicMaterial({ map: rainbowTex, toneMapped: false, side: THREE.DoubleSide });
  const stripFront = new THREE.Mesh(new THREE.PlaneGeometry(0.425, 0.013), stripMat);
  stripFront.position.set(GPU_STRIP.x, GPU_STRIP.yFront, GPU_STRIP.zFront);
  stripFront.castShadow = false;
  group.add(stripFront);
  const stripTop = new THREE.Mesh(new THREE.PlaneGeometry(0.425, 0.022), stripMat);
  stripTop.rotation.x = -Math.PI / 2;
  stripTop.position.set(GPU_STRIP.x, GPU_STRIP.yTop, GPU_STRIP.zTop);
  stripTop.castShadow = false;
  group.add(stripTop);

  // Soft additive RGB spills around the rear fan and the pump.
  const haloBaseMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const haloRear = new THREE.Sprite(haloBaseMat.clone());
  haloRear.scale.setScalar(0.62);
  haloRear.position.set(-0.27, 1.095, -0.245);
  haloRear.renderOrder = 4;
  group.add(haloRear);

  const haloPump = new THREE.Sprite(haloBaseMat.clone());
  haloPump.scale.setScalar(0.42);
  haloPump.position.set(-0.03, 0.9, -0.17);
  haloPump.material.opacity = 0.26;
  haloPump.renderOrder = 4;
  group.add(haloPump);

  // Hello Kitty on the GPU backplate.
  const kitty = createHelloKitty();
  kitty.position.set(KITTY_POS.x, KITTY_POS.y, KITTY_POS.z);
  kitty.scale.setScalar(KITTY_POS.scale);
  group.add(kitty);

  // Spinning rear fan blades (separate GLB node, axis = local Z).
  const fanBlades = model.getObjectByName('fan_rear_blades');
  if (fanBlades) {
    fanBlades.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
  }

  // Internal accent lights.
  const glowLightA = new THREE.PointLight(0xff6fc7, 0.9, 1.8, 2);
  glowLightA.position.set(-0.05, 0.88, -0.12);
  group.add(glowLightA);

  const glowLightB = new THREE.PointLight(0x5fd4ff, 0.5, 1.6, 2);
  glowLightB.position.set(0.16, 0.48, -0.06);
  group.add(glowLightB);

  // Soft additive RGB spill on the desktop around the case.
  const underglowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xff79c8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.45), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.006, 0);
  underglow.renderOrder = 2;
  group.add(underglow);

  applyShadows(group, true, false);
  underglow.castShadow = false;
  underglow.receiveShadow = false;
  glass.castShadow = true;
  glass.receiveShadow = false;
  glint.castShadow = false;
  glint2.castShadow = false;
  stripFront.castShadow = false;
  stripTop.castShadow = false;
  group.traverse((o) => {
    if (o.isSprite) o.castShadow = false;
  });

  const _color = new THREE.Color();

  function update(time, dt) {
    const step = Math.min(dt, 0.05);

    // RGB rings, RAM bars and radiator edge.
    for (const entry of rgbEntries) {
      const hue = (time * 0.075 + entry.phase) % 1;
      entry.mat.color.setHSL(hue, 0.85, 0.55);
      entry.mat.emissive.setHSL(hue, 0.85, 0.58);
    }

    // Flowing rainbow strip on the GPU.
    rainbowTex.offset.x = (rainbowTex.offset.x - step * 0.18) % 1;

    // Rear fan blades.
    if (fanBlades) fanBlades.rotation.z -= 1.6 * step;

    // Soft halos follow the RGB palette.
    const rearHue = (time * 0.075 + 0.15) % 1;
    _color.setHSL(rearHue, 0.82, 0.62);
    haloRear.material.color.copy(_color);
    haloRear.material.opacity = 0.34 + Math.sin(time * 2.1 + 1.4) * 0.05;
    const pumpHue = (time * 0.075 + 0.35) % 1;
    haloPump.material.color.setHSL(pumpHue, 0.82, 0.62);
    haloPump.material.opacity = 0.22 + Math.sin(time * 1.9 + 3.1) * 0.035;

    glowLightA.color.setHSL((time * 0.075 + 0.1) % 1, 0.85, 0.62);
    glowLightB.color.setHSL((time * 0.075 + 0.55) % 1, 0.85, 0.62);
    underglowMat.color.setHSL((time * 0.075 + 0.2) % 1, 0.82, 0.62);
  }

  return { group, kitty, glass, model, update };
}
