import * as THREE from 'three';
import {
  DESK, roundedBox, box, cylinder, sphere, standard, applyShadows, createGlowTexture, clamp,
} from './utils.js';

/** Where the tower sits on the desktop and which way its glass faces. */
export const TOWER_INFO = {
  x: 3.60,
  y: DESK.topY,
  z: -2.35,
  rotationY: -0.55,
  scale: 0.92,
};

const SHROUD_TOP = 0.315;

/* ------------------------------------------------------------------ */
/*  RGB fan (local +Z is the visible fan face)                         */
/* ------------------------------------------------------------------ */

function createFan({
  radius,
  depth = 0.03,
  blades = 7,
  spin = 1.8,
  phase = 0,
  glowTex,
  housingMat,
  hubMat,
  bladeMat,
  ringMat,
  haloMat,
}) {
  const group = new THREE.Group();
  group.userData.spin = spin;
  group.userData.phase = phase;

  // Housing cylinder with its axis along Z.
  const housing = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, depth, 36),
    housingMat
  );
  housing.rotation.x = Math.PI / 2;
  group.add(housing);

  // RGB halo ring on the business side.
  const ringZ = depth / 2 + 0.0035;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.86, Math.max(0.009, radius * 0.08), 10, 44),
    ringMat
  );
  ring.position.z = ringZ;
  ring.castShadow = false;
  group.add(ring);

  // Inner dark ring for a crisp contrast against the RGB ring.
  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.71, 0.006, 8, 36),
    hubMat
  );
  innerRing.position.z = ringZ;
  group.add(innerRing);

  // Hub.
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.27, radius * 0.3, depth + 0.018, 22),
    hubMat
  );
  hub.rotation.x = Math.PI / 2;
  hub.position.z = 0.002;
  group.add(hub);

  // Hub cap accent.
  const cap = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.2, 22),
    ringMat
  );
  cap.position.z = depth / 2 + 0.0125;
  cap.castShadow = false;
  group.add(cap);

  // Spinning blades.
  const bladeGroup = new THREE.Group();
  bladeGroup.position.z = depth / 2 + 0.006;
  const bladeGeo = roundedBoxGeometry(radius * 0.2, radius * 0.64, 0.007, 0.004);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(Math.cos(a) * radius * 0.47, Math.sin(a) * radius * 0.47, 0);
    blade.rotation.z = a - Math.PI / 2;
    blade.rotation.y = 0.42;
    blade.castShadow = false;
    bladeGroup.add(blade);
  }
  group.add(bladeGroup);
  group.userData.bladeGroup = bladeGroup;

  // Soft additive glow sprite in front of the ring.
  const halo = new THREE.Sprite(haloMat.clone());
  halo.scale.setScalar(radius * 4.1);
  halo.position.z = depth / 2 + 0.055;
  halo.renderOrder = 4;
  group.add(halo);
  group.userData.halo = halo;

  // Register materials so the animation can update their colours.
  const ringMaterials = [ringMat, cap.material];
  group.userData.ringMaterials = ringMaterials;
  group.userData.haloMaterial = halo.material;

  housing.castShadow = false;
  group.traverse((o) => {
    if (o.isMesh && o !== halo) o.castShadow = false;
  });
  return group;
}

const _rbCache = new Map();
function roundedBoxGeometry(w, h, d, r) {
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${r.toFixed(4)}`;
  if (!_rbCache.has(key)) {
    _rbCache.set(key, roundedBox(w, h, d, r, null, 2).geometry);
  }
  return _rbCache.get(key);
}

/* ------------------------------------------------------------------ */
/*  Hello Kitty figurine standing on the PSU shroud                    */
/* ------------------------------------------------------------------ */

function createHelloKitty() {
  const kitty = new THREE.Group();
  kitty.name = 'helloKitty';
  kitty.position.set(0.2, SHROUD_TOP, 0.13);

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
/*  GPU fans (show their business side on top of the card)             */
/* ------------------------------------------------------------------ */

function buildGpuFan(x, z, y, shared) {
  const fan = createFan({
    radius: 0.082,
    depth: 0.02,
    blades: 9,
    spin: 3.4,
    phase: 0.25,
    housingMat: shared.gpuFanHousing,
    hubMat: shared.hubMat,
    bladeMat: shared.bladeMat,
    ringMat: shared.fanRingMats[2].clone(),
    haloMat: shared.haloMat,
    glowTex: shared.glowTex,
  });
  fan.rotation.x = -Math.PI / 2; // local +Z -> world +Y
  fan.rotation.z = 0.2;
  fan.position.set(x, y, z);
  // Slightly smaller halos on the GPU so they do not wash out the kitty.
  fan.userData.halo.scale.setScalar(0.26);
  return fan;
}

/* ------------------------------------------------------------------ */
/*  Tower factory                                                      */
/* ------------------------------------------------------------------ */

export function createPcTower() {
  const group = new THREE.Group();
  group.name = 'pcTower';
  group.position.set(TOWER_INFO.x, TOWER_INFO.y, TOWER_INFO.z);
  group.rotation.y = TOWER_INFO.rotationY;
  group.scale.setScalar(TOWER_INFO.scale);

  const glowTex = createGlowTexture();

  const frameMat = standard(0x22262e, { roughness: 0.4, metalness: 0.55 });
  const panelMat = standard(0x2a2f39, { roughness: 0.54, metalness: 0.35 });
  const interiorDark = standard(0x1d2027, { roughness: 0.62, metalness: 0.25 });
  const pcbMat = standard(0x1f2b2d, { roughness: 0.7, metalness: 0.15 });
  const silverMat = standard(0xbfc4cb, { roughness: 0.34, metalness: 0.72 });
  const pearlMat = standard(0xe7e1d8, { roughness: 0.38, metalness: 0.25 });
  const iceMat = standard(0xdfe8ef, { roughness: 0.34, metalness: 0.32 });
  const gpuMat = standard(0x2a2e37, { roughness: 0.42, metalness: 0.45 });
  const gpuAccent = standard(0xc7cbd3, { roughness: 0.32, metalness: 0.62 });
  const rubberMat = standard(0x14151a, { roughness: 0.85 });
  const pinkAccent = standard(0xe6a1b4, { roughness: 0.42, metalness: 0.25 });

  /* ---------------- Case shell ---------------- */

  // Rubber feet — their bottoms are exactly at y = 0.
  const feet = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = cylinder(0.04, 0.044, 0.06, rubberMat, 22);
      foot.position.set(sx * 0.34, 0.03, sz * 0.24);
      group.add(foot);
      feet.push(foot);
    }
  }

  // Base plate (top at y = 0.10).
  const basePlate = roundedBox(0.88, 0.04, 0.68, 0.018, panelMat, 4);
  basePlate.position.y = 0.08;
  group.add(basePlate);

  // Top plate (y = 1.28 .. 1.34).
  const topPlate = roundedBox(0.9, 0.06, 0.7, 0.024, panelMat, 4);
  topPlate.position.y = 1.31;
  group.add(topPlate);

  // Top mesh vent slots.
  for (let i = 0; i < 7; i++) {
    const slot = roundedBox(0.03, 0.004, 0.22, 0.002, rubberMat, 2);
    slot.position.set(-0.21 + i * 0.07, 1.3415, -0.06);
    slot.castShadow = false;
    group.add(slot);
  }

  // Back panel, left and right side panels.
  const backPanel = box(0.82, 1.18, 0.025, panelMat);
  backPanel.position.set(0, 0.69, -0.3175);
  group.add(backPanel);

  for (const sx of [-1, 1]) {
    // Runs from the back panel (z = -0.33) to the front pillar (z = 0.27) without overlaps.
    const side = roundedBox(0.028, 1.18, 0.6, 0.008, panelMat, 2);
    side.position.set(sx * 0.416, 0.69, -0.03);
    group.add(side);
  }

  // Right side vent slits (outside face, x slightly beyond the panel).
  for (let i = 0; i < 6; i++) {
    const slit = roundedBox(0.006, 0.022, 0.24, 0.002, rubberMat, 2);
    slit.position.set(0.4325, 0.34 + i * 0.055, -0.06);
    slit.castShadow = false;
    group.add(slit);
  }

  // Front glass frame: two pillars, bottom rail and top rail.
  for (const sx of [-1, 1]) {
    const pillar = roundedBox(0.06, 1.18, 0.06, 0.016, frameMat, 3);
    pillar.position.set(sx * 0.4, 0.69, 0.3);
    group.add(pillar);
  }
  const bottomRail = roundedBox(0.74, 0.04, 0.06, 0.014, frameMat, 3);
  bottomRail.position.set(0, 0.12, 0.3);
  group.add(bottomRail);
  const topRail = roundedBox(0.74, 0.045, 0.06, 0.014, frameMat, 3);
  topRail.position.set(0, 1.2575, 0.3);
  group.add(topRail);

  // Thin light-catcher strips on the pillars.
  for (const sx of [-1, 1]) {
    const strip = box(0.005, 1.04, 0.006, standard(0x3c4250, { roughness: 0.3, metalness: 0.6 }));
    strip.position.set(sx * 0.43 + sx * 0.001, 0.69, 0.33);
    strip.castShadow = false;
    group.add(strip);
  }

  // Power button with a tiny LED on the top-right pillar.
  const powerBtn = cylinder(0.02, 0.02, 0.012, standard(0x2c3039, { roughness: 0.4, metalness: 0.4 }), 20);
  powerBtn.rotation.x = Math.PI / 2;
  powerBtn.position.set(0.4, 1.17, 0.332);
  group.add(powerBtn);
  const powerLed = new THREE.Mesh(
    new THREE.CircleGeometry(0.007, 16),
    new THREE.MeshBasicMaterial({ color: 0xa8e6ff, toneMapped: false })
  );
  powerLed.position.set(0.4, 1.17, 0.3385);
  powerLed.castShadow = false;
  group.add(powerLed);

  // Front I/O on the top plate, near the front edge.
  const button = cylinder(0.021, 0.021, 0.012, standard(0x2a2e37, { roughness: 0.4, metalness: 0.4 }), 20);
  button.position.set(0.32, 1.344, 0.27);
  group.add(button);
  for (const dx of [-0.03, -0.065]) {
    const port = roundedBox(0.026, 0.004, 0.011, 0.003, rubberMat, 2);
    port.position.set(0.32 + dx, 1.341, 0.275);
    group.add(port);
  }

  // Glass side panel, visible face directed at the viewer.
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
  // The glass shades the interior from the room's key light, so the case keeps its moody glow.
  glass.castShadow = true;
  glass.receiveShadow = false;
  group.add(glass);

  // Very subtle reflection highlight on the glass.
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

  /* ---------------- Interior ---------------- */

  // PSU shroud (top = SHROUD_TOP).
  const shroud = roundedBox(0.77, 0.215, 0.55, 0.022, interiorDark, 4);
  shroud.position.set(0, 0.1 + 0.215 / 2, -0.025);
  group.add(shroud);

  // Front RGB strip channel + diffuser strip.
  const stripChannel = roundedBox(0.56, 0.028, 0.018, 0.008, frameMat, 2);
  stripChannel.position.set(0, 0.292, 0.251);
  group.add(stripChannel);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xff7fca, toneMapped: false });
  const strip = box(0.51, 0.012, 0.008, stripMat);
  strip.position.set(0, 0.292, 0.263);
  strip.castShadow = false;
  group.add(strip);

  // Small pearl accent plate on the shroud front.
  const shroudPlate = roundedBox(0.14, 0.045, 0.008, 0.01, pearlMat, 3);
  shroudPlate.position.set(-0.26, 0.185, 0.251);
  group.add(shroudPlate);
  const shroudPlateDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.009, 16),
    new THREE.MeshBasicMaterial({ color: 0x9be7ff, toneMapped: false })
  );
  shroudPlateDot.position.set(-0.31, 0.185, 0.256);
  group.add(shroudPlateDot);

  // Motherboard.
  const motherboard = roundedBox(0.64, 0.88, 0.025, 0.008, pcbMat, 2);
  motherboard.position.set(-0.05, 0.76, -0.2925);
  group.add(motherboard);

  // Heatsinks (kept clear of the rear fan so it stays fully readable).
  const vrmTop = roundedBox(0.2, 0.052, 0.036, 0.012, iceMat, 3);
  vrmTop.position.set(-0.05, 1.13, -0.26);
  group.add(vrmTop);
  const chipset = roundedBox(0.1, 0.1, 0.026, 0.016, pearlMat, 3);
  chipset.position.set(0.16, 0.43, -0.265);
  group.add(chipset);

  /* ---------------- CPU tower cooler ---------------- */

  const coolerX = -0.115;
  const coolerY = 0.86;
  const coolerCore = roundedBox(0.19, 0.27, 0.16, 0.02, interiorDark, 3);
  coolerCore.position.set(coolerX, coolerY, -0.158);
  group.add(coolerCore);
  for (let i = 0; i < 7; i++) {
    const fin = roundedBox(0.25, 0.3, 0.011, 0.004, silverMat, 2);
    fin.position.set(coolerX, coolerY, -0.232 + i * 0.022);
    group.add(fin);
  }

  /* ---------------- RAM sticks ---------------- */

  const ramBodies = [];
  const ramGlowMats = [];
  const ramX = [0.035, 0.092];
  ramX.forEach((x, i) => {
    const ramBody = roundedBox(0.048, 0.31, 0.03, 0.01, interiorDark, 2);
    // Sticks stand in the X/Y plane, visible edge facing +Z; height along Y is the stick length.
    ramBody.scale.set(0.52, 1, 2.4);
    ramBody.position.set(x, 0.84, -0.26);
    group.add(ramBody);
    ramBodies.push(ramBody);

    const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? 0x7be0ff : 0xff8bd0, toneMapped: false });
    const bar = box(0.03, 0.055, 0.074, mat);
    bar.position.set(x, 0.998, -0.26);
    bar.castShadow = false;
    group.add(bar);
    ramGlowMats.push(mat);
  });

  /* ---------------- Graphics card ---------------- */

  const gpuX = -0.11;
  const gpuY = 0.54;
  const gpuZ = -0.125;
  const gpuBody = roundedBox(0.48, 0.11, 0.29, 0.026, gpuMat, 5);
  gpuBody.position.set(gpuX, gpuY, gpuZ);
  group.add(gpuBody);

  // Top shroud layer (so fans sit on something solid).
  const gpuTop = roundedBox(0.45, 0.018, 0.26, 0.008, standard(0x353a45, { roughness: 0.4, metalness: 0.5 }), 3);
  gpuTop.position.set(gpuX, gpuY + 0.058, gpuZ);
  group.add(gpuTop);

  // Front accent bar (facing the glass).
  const gpuFrontAccent = roundedBox(0.14, 0.024, 0.01, 0.008, gpuAccent, 2);
  gpuFrontAccent.position.set(gpuX - 0.1, gpuY, gpuZ + 0.148);
  group.add(gpuFrontAccent);
  const gpuFrontLed = box(0.05, 0.009, 0.006, new THREE.MeshBasicMaterial({ color: 0xf4fbff, toneMapped: false }));
  gpuFrontLed.position.set(gpuX + 0.15, gpuY + 0.012, gpuZ + 0.150);
  gpuFrontLed.castShadow = false;
  group.add(gpuFrontLed);

  /* ---------------- RGB fans ---------------- */

  const fans = [];
  const fanRingMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0xff7fca, toneMapped: false }));
  const haloBaseMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const hubMat = standard(0x1b1e25, { roughness: 0.5, metalness: 0.35 });
  const bladeMat = standard(0x2e333d, { roughness: 0.5, metalness: 0.2 });

  // Rear exhaust fan, mounted on the back panel.
  const rearFan = createFan({
    radius: 0.108,
    depth: 0.024,
    blades: 7,
    spin: 1.6,
    phase: 0.15,
    housingMat: interiorDark,
    hubMat,
    bladeMat,
    ringMat: fanRingMats[0],
    haloMat: haloBaseMat,
    glowTex,
  });
  rearFan.position.set(-0.27, 1.095, -0.291);
  group.add(rearFan);
  fans.push(rearFan);

  // CPU cooler fan on the front of the fin stack.
  const cpuFan = createFan({
    radius: 0.112,
    depth: 0.026,
    blades: 7,
    spin: 2.2,
    phase: 0.45,
    housingMat: interiorDark,
    hubMat,
    bladeMat,
    ringMat: fanRingMats[1],
    haloMat: haloBaseMat,
    glowTex,
  });
  cpuFan.position.set(coolerX, coolerY, -0.063);
  group.add(cpuFan);
  fans.push(cpuFan);

  // Two GPU fans on top of the card.
  const sharedGpu = {
    gpuFanHousing: interiorDark,
    hubMat,
    bladeMat,
    fanRingMats,
    haloMat: haloBaseMat,
    glowTex,
  };
  const gpuFanA = buildGpuFan(gpuX - 0.125, gpuZ, gpuY + 0.074, sharedGpu);
  const gpuFanB = buildGpuFan(gpuX + 0.125, gpuZ, gpuY + 0.074, sharedGpu);
  gpuFanA.userData.phase = 0.2;
  gpuFanB.userData.phase = 0.5;
  group.add(gpuFanA, gpuFanB);
  fans.push(gpuFanA, gpuFanB);

  /* ---------------- Hello Kitty ---------------- */

  const kitty = createHelloKitty();
  group.add(kitty);

  /* ---------------- Internal accent lights ---------------- */

  const glowLightA = new THREE.PointLight(0xff6fc7, 0.9, 1.8, 2);
  glowLightA.position.set(-0.12, 0.8, 0.2);
  group.add(glowLightA);

  const glowLightB = new THREE.PointLight(0x5fd4ff, 0.5, 1.6, 2);
  glowLightB.position.set(0.18, 0.42, 0.2);
  group.add(glowLightB);

  /* ---------------- Shadows & animation ---------------- */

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

  applyShadows(group, true, true);
  underglow.castShadow = false;
  underglow.receiveShadow = false;
  glass.castShadow = true;
  glass.receiveShadow = false;
  glint.castShadow = false;
  glint2.castShadow = false;
  strip.castShadow = false;
  powerLed.castShadow = false;
  group.traverse((o) => {
    if (o.isSprite) o.castShadow = false;
  });
  for (const fan of fans) {
    fan.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  }

  const _color = new THREE.Color();

  function update(time, dt) {
    const step = Math.min(dt, 0.05);
    for (const fan of fans) {
      const phase = fan.userData.phase;
      const hue = (time * 0.075 + phase) % 1;
      _color.setHSL(hue, 0.82, 0.62);
      for (const mat of fan.userData.ringMaterials) mat.color.copy(_color);
      fan.userData.haloMaterial.color.copy(_color);
      fan.userData.haloMaterial.opacity = 0.32 + Math.sin(time * 2.1 + phase * 9) * 0.055;
      fan.userData.bladeGroup.rotation.z += fan.userData.spin * step;
    }

    // Shroud light bar cycles in sync with the coolest fan phase.
    stripMat.color.setHSL((time * 0.075 + 0.3) % 1, 0.85, 0.64);
    ramGlowMats[0].color.setHSL((time * 0.075 + 0.2) % 1, 0.8, 0.65);
    ramGlowMats[1].color.setHSL((time * 0.075 + 0.4) % 1, 0.8, 0.65);

    glowLightA.color.setHSL((time * 0.075 + 0.1) % 1, 0.85, 0.62);
    glowLightB.color.setHSL((time * 0.075 + 0.55) % 1, 0.85, 0.62);
    underglowMat.color.setHSL((time * 0.075 + 0.2) % 1, 0.82, 0.62);
  }

  return { group, kitty, fans, glass, update };
}
