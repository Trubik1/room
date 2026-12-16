import * as THREE from 'three';
import {
  DESK, CHAIR, MAT, KEYBOARD, MOUSE, MUG, MUG_HOME, COLORS,
  box, roundedBox, cylinder, sphere, standard, applyShadows, clamp, lerp, smoothstep,
  makeCanvasTexture, createMatTexture, createCodeEditorTexture, createDashboardTexture, createCoffeeTexture,
  createGlowTexture,
} from './utils.js';

const MAT_TOP = DESK.topY + MAT.thickness;

/* ------------------------------------------------------------------ */
/*  Desk                                                               */
/* ------------------------------------------------------------------ */

function createDesk() {
  const group = new THREE.Group();
  group.name = 'desk';

  const topMat = standard(COLORS.deskWhite, { roughness: 0.48, metalness: 0.02 });
  const whiteMat = standard(0xf7f2ea, { roughness: 0.58 });
  const drawerMat = standard(0xfbf7f1, { roughness: 0.55 });
  const blackMat = standard(0x25272c, { roughness: 0.5, metalness: 0.35 });
  const brassMat = standard(0xc7a36b, { roughness: 0.34, metalness: 0.6 });

  const legTop = DESK.topY - DESK.thickness; // 1.43 — underside of the top

  // One continuous beveled L-shaped top wrapping the back-right corner.
  const s = new THREE.Shape();
  s.moveTo(DESK.left, -DESK.back);
  s.lineTo(DESK.right, -DESK.back);
  s.lineTo(DESK.right, -DESK.frontReturn);
  s.lineTo(DESK.innerX, -DESK.frontReturn);
  s.lineTo(DESK.innerX, -DESK.front);
  s.lineTo(DESK.left, -DESK.front);
  s.closePath();
  const depth = 0.06;
  const bevel = 0.025;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 4, steps: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  const top = new THREE.Mesh(geo, topMat);
  top.position.y = DESK.topY - depth - bevel;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  // Black steel legs under the left end of the main run.
  const padH = 0.03;
  const legH = legTop - padH;
  const legPositions = [
    [DESK.left + 0.16, DESK.back + 0.16],
    [DESK.left + 0.16, DESK.front - 0.16],
  ];
  for (const [x, z] of legPositions) {
    const pad = roundedBox(0.085, padH, 0.085, 0.014, blackMat);
    pad.position.set(x, padH / 2, z);
    group.add(pad);

    const leg = box(0.07, legH, 0.07, blackMat);
    leg.position.set(x, padH + legH / 2, z);
    group.add(leg);
  }

  // Crossbar between the two left legs.
  const sideBar = box(0.062, 0.065, DESK.depth - 0.39, blackMat);
  sideBar.position.set(DESK.left + 0.16, legTop - 0.0325, (DESK.back + DESK.front) / 2);
  group.add(sideBar);

  // White drawer cabinet 1 under the right part of the main run.
  const plinthH = 0.08;
  const bodyH = legTop - plinthH;
  const mkBody = (cx, cz, w, d) => {
    const pl = roundedBox(w - 0.08, plinthH, d - 0.08, 0.02, standard(0xe9e2d8, { roughness: 0.6 }));
    pl.position.set(cx, plinthH / 2, cz);
    const b = roundedBox(w, bodyH, d, 0.03, whiteMat);
    b.position.set(cx, plinthH + bodyH / 2, cz);
    group.add(pl, b);
  };
  const cab1 = { x: 2.80, z: -2.50, w: 0.72, d: 0.66 };
  mkBody(cab1.x, cab1.z, cab1.w, cab1.d);

  // Back beam from the left legs to cabinet 1.
  const beamStart = DESK.left + 0.16 + 0.035;
  const beamEnd = cab1.x - cab1.w / 2;
  const beam = box(beamEnd - beamStart, 0.065, 0.058, blackMat);
  beam.position.set((beamStart + beamEnd) / 2, legTop - 0.0325, DESK.back + 0.12);
  group.add(beam);

  // Drawer fronts: cabinet 1 faces the room (+Z), cabinet 2 faces left (-X).
  const drawers = [{ y: 1.195, h: 0.4 }, { y: 0.56, h: 0.8 }];
  const ft = 0.028;
  const faceZ = cab1.z + cab1.d / 2 + 0.005 + ft / 2;
  for (const d of drawers) {
    const front = roundedBox(cab1.w - 0.08, d.h, ft, 0.022, drawerMat);
    front.position.set(cab1.x, d.y, faceZ);
    group.add(front);
    const knob = cylinder(0.032, 0.032, 0.042, brassMat, 20);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(cab1.x, d.y, cab1.z + cab1.d / 2 + 0.005 + ft + 0.012);
    group.add(knob);
  }

  // Drawer cabinet 2 under the return run along the right wall.
  const cab2 = { x: 3.68, z: -0.70, w: 0.80, d: 1.72 };
  mkBody(cab2.x, cab2.z, cab2.w, cab2.d);
  const faceX = cab2.x - cab2.w / 2 - 0.005 - ft / 2;
  for (const d of drawers) {
    const front = roundedBox(ft, d.h, cab2.d - 0.08, 0.022, drawerMat);
    front.position.set(faceX, d.y, cab2.z);
    group.add(front);
    const knob = cylinder(0.032, 0.032, 0.042, brassMat, 20);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(cab2.x - cab2.w / 2 - 0.005 - ft - 0.012, d.y, cab2.z);
    group.add(knob);
  }

  return group;
}

/* ------------------------------------------------------------------ */
/*  Monitors                                                           */
/* ------------------------------------------------------------------ */

function createMonitor({ shellW, shellH, shellD, texW, texH, texture, ledColor = 0xa5f3b4 }) {
  const group = new THREE.Group();
  const shellMat = standard(0x22252c, { roughness: 0.42, metalness: 0.35 });
  const silverMat = standard(0x8f96a3, { roughness: 0.34, metalness: 0.62 });

  const shellCenterY = 1.07;
  const bezelX = (shellW - texW) / 2;
  const bezelY = (shellH - texH) / 2;

  // Screen shell.
  const shell = roundedBox(shellW, shellH, shellD, 0.035, shellMat, 5);
  shell.position.set(0, shellCenterY, 0);
  group.add(shell);

  // Back housing.
  const bulge = roundedBox(shellW * 0.52, shellH * 0.42, 0.045, 0.03, shellMat, 4);
  bulge.position.set(0, shellCenterY, -shellD / 2 - 0.018);
  group.add(bulge);

  // Actual display surface, placed strictly in front of the shell face.
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(texW, texH),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
  );
  screen.position.set(0, shellCenterY, shellD / 2 + 0.0018);
  screen.castShadow = false;
  screen.receiveShadow = false;
  group.add(screen);

  // Power LED.
  const led = sphere(0.009, new THREE.MeshBasicMaterial({ color: ledColor, toneMapped: false }), 10, 8);
  led.scale.z = 0.45;
  led.position.set(shellW / 2 - 0.075, shellCenterY - shellH / 2 + bezelY / 2, shellD / 2 + 0.002);
  led.castShadow = false;
  group.add(led);

  // Stand base — bottom sits exactly on the desk.
  const base = cylinder(0.255, 0.275, 0.028, silverMat, 44);
  base.scale.z = 0.68;
  base.position.set(0, 0.014, -0.025);
  group.add(base);

  // Neck runs up into the back of the shell, stopping just inside it.
  const neckBottom = 0.028;
  const shellBottom = shellCenterY - shellH / 2;
  const neckTop = shellBottom + 0.025;
  const neck = roundedBox(0.105, neckTop - neckBottom, 0.046, 0.018, silverMat, 4);
  neck.position.set(0, (neckTop + neckBottom) / 2, -shellD / 2 - 0.012);
  group.add(neck);

  applyShadows(group, true, true);
  base.castShadow = true;
  shell.castShadow = true;
  screen.castShadow = false;
  screen.receiveShadow = false;
  return { group, screen, shellCenterY };
}

function createMonitors() {
  const group = new THREE.Group();
  group.name = 'monitors';

  // Main 16:9 editing display.
  const mainTex = createCodeEditorTexture();
  mainTex.wrapS = mainTex.wrapT = THREE.ClampToEdgeWrapping;
  const main = createMonitor({
    shellW: 1.78, shellH: 1.06, shellD: 0.062,
    texW: 1.66, texH: 0.93375,
    texture: mainTex,
  });
  // Main 16:9 display in front of the chair, nudged slightly to the right.
  main.group.position.set(1.82, DESK.topY, -2.64);
  main.group.rotation.y = 0.035;
  group.add(main.group);

  // Slim monitor light bar resting on top of the main display.
  const barMat = standard(0x24272e, { roughness: 0.4, metalness: 0.5 });
  const lightBar = cylinder(0.03, 0.03, 0.98, barMat, 22);
  lightBar.rotation.z = Math.PI / 2;
  lightBar.position.set(0, 1.632, 0.072);
  main.group.add(lightBar);
  const barClip = roundedBox(0.09, 0.055, 0.09, 0.016, barMat, 3);
  barClip.position.set(0, 1.612, 0.012);
  main.group.add(barClip);
  const barGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd9a8, toneMapped: false });
  const barGlow = box(0.86, 0.016, 0.026, barGlowMat);
  barGlow.position.set(0, 1.605, 0.095);
  barGlow.castShadow = false;
  main.group.add(barGlow);

  // Soft bias-lighting halo on the wall behind each screen.
  const haloMat = (color, opacity) => new THREE.SpriteMaterial({
    map: createGlowTexture(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const mainHalo = new THREE.Sprite(haloMat(0xffa27c, 0.34));
  mainHalo.scale.set(2.7, 1.75, 1);
  mainHalo.position.set(0, 1.02, -0.14);
  mainHalo.renderOrder = 1;
  main.group.add(mainHalo);

  // Portrait secondary dashboard on the left, angled inwards towards the chair.
  const sideTex = createDashboardTexture();
  sideTex.wrapS = sideTex.wrapT = THREE.ClampToEdgeWrapping;
  const side = createMonitor({
    shellW: 0.84, shellH: 1.36, shellD: 0.058,
    texW: 0.69, texH: 1.2267,
    texture: sideTex,
    ledColor: 0xffd38a,
  });
  side.group.position.set(0.62, DESK.topY, -2.52);
  side.group.rotation.y = 0.30;
  group.add(side.group);

  const sideHalo = new THREE.Sprite(haloMat(0xffc79e, 0.24));
  sideHalo.scale.set(1.45, 1.8, 1);
  sideHalo.position.set(0, 1.05, -0.12);
  sideHalo.renderOrder = 1;
  side.group.add(sideHalo);

  // World positions used for the soft screen glow lights in main.js.
  const mainCenter = new THREE.Vector3(1.82, DESK.topY + 1.07, -2.64 + 0.26);
  const sideCenter = new THREE.Vector3(0.62 + Math.sin(0.30) * 0.24, DESK.topY + 1.07, -2.52 + Math.cos(0.30) * 0.24);

  return { group, main, side, mainCenter, sideCenter };
}

/* ------------------------------------------------------------------ */
/*  Desk mat, keyboard, mouse                                          */
/* ------------------------------------------------------------------ */

function createMatAndPeripherals() {
  const group = new THREE.Group();
  group.name = 'peripherals';

  // Desk mat.
  const matTopMat = new THREE.MeshStandardMaterial({
    map: createMatTexture(),
    roughness: 0.92,
    metalness: 0,
  });
  const matSideMat = standard(0x3f4d61, { roughness: 0.95 });
  const matGeo = roundedBox(MAT.width, MAT.thickness, MAT.depth, MAT.thickness * 0.48, matTopMat, 3).geometry;
  // RoundedBox has one material group per face; wrap in a single material mesh and add a thin border later.
  const mat = new THREE.Mesh(matGeo, matTopMat);
  mat.position.set(MAT.x, DESK.topY + MAT.thickness / 2, MAT.z);
  mat.castShadow = true;
  mat.receiveShadow = true;
  group.add(mat);

  // Thin rubber edge underneath (keeps the mat visually grounded, no coplanar faces).
  const matEdge = roundedBox(MAT.width + 0.012, 0.004, MAT.depth + 0.012, 0.002, matSideMat, 2);
  matEdge.position.set(MAT.x, DESK.topY + 0.002, MAT.z);
  matEdge.receiveShadow = true;
  group.add(matEdge);

  // Keyboard.
  const kb = new THREE.Group();
  const kbBaseMat = standard(0xf4f0e8, { roughness: 0.5 });
  const kbBase = roundedBox(0.78, 0.045, 0.27, 0.024, kbBaseMat, 4);
  kbBase.position.set(KEYBOARD.x, MAT_TOP + 0.0225, KEYBOARD.z);
  kb.add(kbBase);

  const keyNormal = standard(0xfbf7f0, { roughness: 0.55 });
  const keyAlt = standard(0xe9e1d6, { roughness: 0.6 });
  const keyAccent = standard(COLORS.terracotta, { roughness: 0.55 });
  const keySage = standard(0x8fae97, { roughness: 0.55 });

  const keyGeom = roundedBoxGeometryCached(0.046, 0.021, 0.05, 0.009);
  const spaceGeom = roundedBoxGeometryCached(0.372, 0.021, 0.05, 0.009);

  const keyTopY = MAT_TOP + 0.045 + 0.0105;
  const startX = KEYBOARD.x - 6 * 0.054;
  const rowZ = [KEYBOARD.z - 0.084, KEYBOARD.z - 0.028, KEYBOARD.z + 0.028, KEYBOARD.z + 0.084];

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 13; col++) {
      // The bottom row has a single wide spacebar spanning columns 3..9.
      const inSpaceSlot = row === 3 && col >= 3 && col <= 9;
      if (inSpaceSlot && col !== 3) continue;

      let mat = keyNormal;
      let geo = keyGeom;
      let x = startX + col * 0.054;
      if (row === 0 && col === 0) mat = keyAccent;
      else if (row === 0 && col === 12) mat = keySage;
      else if (row === 2 && col === 0) mat = keyAlt;
      else if (row === 2 && col === 12) mat = keyAccent;
      else if (row === 3 && (col === 0 || col === 12)) mat = keyAlt;
      if (inSpaceSlot) {
        geo = spaceGeom;
        mat = keyAlt;
        x = startX + 6 * 0.054;
      }
      const key = new THREE.Mesh(geo, mat);
      key.position.set(x, keyTopY, rowZ[row]);
      kb.add(key);
    }
  }
  applyShadows(kb, true, true);
  group.add(kb);

  // Mouse.
  const mouse = new THREE.Group();
  const mouseMat = standard(0xf7f3ec, { roughness: 0.42 });
  const body = sphere(0.08, mouseMat, 28, 18);
  body.scale.set(0.95, 0.56, 1.55);
  body.position.set(0, 0.0448, 0);
  mouse.add(body);

  // Subtle button seam + wheel.
  const wheel = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.012, 0.034, 4, 10),
    standard(COLORS.terracotta, { roughness: 0.5 })
  );
  wheel.rotation.z = Math.PI / 2;
  wheel.scale.set(1, 1, 0.65);
  wheel.position.set(0, 0.086, -0.032);
  mouse.add(wheel);

  // Mouse sits on the mat, its lowest point at MAT_TOP.
  mouse.position.set(MOUSE.x, MAT_TOP, MOUSE.z);
  mouse.rotation.y = -0.14;
  applyShadows(mouse, true, true);
  group.add(mouse);

  return group;
}

const _geoCache = new Map();
function roundedBoxGeometryCached(w, h, d, r) {
  const key = `${w}|${h}|${d}|${r}`;
  if (!_geoCache.has(key)) {
    const m = roundedBox(w, h, d, r, null, 3);
    _geoCache.set(key, m.geometry);
  }
  return _geoCache.get(key);
}

/* ------------------------------------------------------------------ */
/*  Coffee mug                                                         */
/* ------------------------------------------------------------------ */

function createSteamTexture() {
  return makeCanvasTexture(128, 160, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);

    // A soft, S-shaped ribbon built from overlapping radial puffs.
    for (let i = 0; i < 28; i++) {
      const t = i / 27;
      const y = H - 16 - t * (H - 32);
      const x = W / 2 + Math.sin(t * Math.PI * 2.2) * 17 * (0.25 + 0.75 * t);
      const r = 9 + Math.sin(t * Math.PI) * 10;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.34)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { anisotropy: 2, mipmaps: false });
}

function createMug() {
  const mug = new THREE.Group();
  mug.name = 'coffeeMug';

  const outerMat = standard(COLORS.terracotta, { roughness: 0.5, metalness: 0.02 });
  const innerMat = standard(0xf6ead8, { roughness: 0.35 });
  const coffeeSideMat = standard(0x5b3722, { roughness: 0.28 });
  const coffeeTopMat = new THREE.MeshStandardMaterial({
    map: createCoffeeTexture(),
    roughness: 0.24,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const coffeeBottomMat = standard(0x4a2c1b, { roughness: 0.4 });

  // Outer wall: open-ended cylinder, radius tapers slightly towards the base.
  const outer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.102, 0.094, 0.21, 40, 1, true),
    outerMat
  );
  outer.position.y = 0.105;
  mug.add(outer);

  // Bottom cap, touching the outer wall along its edge.
  const bottomCap = cylinder(0.094, 0.094, 0.016, outerMat, 40);
  bottomCap.position.y = 0.008;
  mug.add(bottomCap);

  // Inner ceramic floor.
  const innerFloor = cylinder(0.081, 0.081, 0.034, innerMat, 40);
  innerFloor.position.y = 0.035; // occupies y = 0.018 .. 0.052
  mug.add(innerFloor);

  // Inner wall (BackSide): from y = 0.05 up to the rim at 0.20.
  const innerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.086, 0.08, 0.15, 40, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xf6ead8,
      roughness: 0.35,
      side: THREE.BackSide,
    })
  );
  innerWall.position.y = 0.125;
  mug.add(innerWall);

  // Rolled rim.
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.008, 10, 40), outerMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = MUG.rimY;
  mug.add(rim);

  // Coffee: sits comfortably below the rim and is slightly narrower than the inner wall.
  const coffee = new THREE.Mesh(
    new THREE.CylinderGeometry(0.079, 0.076, 0.016, 40),
    [coffeeSideMat, coffeeTopMat, coffeeBottomMat]
  );
  coffee.position.y = MUG.liquidY - 0.008;
  coffee.name = 'coffeeSurface';
  mug.add(coffee);

  // Handle on the -X side (towards the character's right hand).
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.017, 10, 28, Math.PI), outerMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(-0.094, 0.112, 0);
  mug.add(handle);

  mug.position.copy(MUG_HOME);
  mug.userData.home = MUG_HOME.clone();
  mug.userData.gripLocal = MUG.grip.clone();
  mug.userData.steamAmount = 1;
  mug.userData.wasSipped = false;

  applyShadows(mug, true, true);
  return mug;
}

function createSteam(mug) {
  const group = new THREE.Group();
  group.name = 'steam';
  const tex = createSteamTexture();
  const sprites = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0xfff6ea,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 5;
    sprite.userData.phase = i / 3;
    sprite.userData.side = i - 1;
    group.add(sprite);
    sprites.push(sprite);
  }
  group.userData.sprites = sprites;
  group.userData.mugHome = new THREE.Vector3(MUG_HOME.x, MUG_HOME.y + MUG.liquidY, MUG_HOME.z);
  return group;
}

function updateSteam(steam, time, amount) {
  const sprites = steam.userData.sprites;
  const home = steam.userData.mugHome;
  steam.visible = amount > 0.01;
  for (const sprite of sprites) {
    const phase = (time * 0.26 + sprite.userData.phase) % 1;
    const rise = phase * 0.5;
    const side = sprite.userData.side;
    const sway = Math.sin(time * 1.7 + phase * 5.2 + side * 1.9) * (0.022 + phase * 0.055);
    sprite.position.set(
      home.x + side * 0.04 + sway,
      home.y + 0.03 + rise,
      home.z + Math.cos(time * 1.3 + phase * 4.5 + side) * 0.025
    );
    const wispW = 0.1 + phase * 0.17;
    sprite.scale.set(wispW, wispW * 1.9, 1);
    sprite.material.opacity = Math.sin(Math.PI * clamp(phase, 0, 1)) * 0.62 * amount;
    // Side wisps are slightly smaller and fainter.
    if (side !== 0) sprite.material.opacity *= 0.78;
  }
}

/* ------------------------------------------------------------------ */
/*  Gaming chair                                                       */
/* ------------------------------------------------------------------ */

function createChair() {
  const group = new THREE.Group();
  group.name = 'chair';

  const fabric = standard(COLORS.chair, { roughness: 0.9 });
  const fabricDark = standard(0x252830, { roughness: 0.92 });
  const plastic = standard(0x1d1f25, { roughness: 0.45, metalness: 0.25 });
  const metal = standard(0x7f8792, { roughness: 0.32, metalness: 0.7 });
  const pillowMat = standard(0xc9846b, { roughness: 0.9 });
  const seamMat = standard(0x3d414c, { roughness: 0.88 });

  const cx = CHAIR.x;
  const cz = CHAIR.z;
  const baseY = CHAIR.baseY;

  // Five-star base with casters.
  const hub = cylinder(0.07, 0.08, 0.07, plastic, 24);
  hub.position.set(cx, baseY + 0.14, cz);
  group.add(hub);

  const legGeo = roundedBox(0.072, 0.05, 0.37, 0.022, plastic, 3).geometry;
  const casterGeo = new THREE.SphereGeometry(0.056, 18, 12);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + Math.PI / 5;
    const leg = new THREE.Mesh(legGeo, plastic);
    const r = 0.24;
    leg.position.set(cx + Math.sin(angle) * r, baseY + 0.13, cz + Math.cos(angle) * r);
    leg.rotation.y = angle;
    group.add(leg);

    const cast = new THREE.Mesh(casterGeo, plastic);
    cast.scale.set(0.72, 1, 1);
    cast.position.set(cx + Math.sin(angle) * 0.42, baseY + 0.056, cz + Math.cos(angle) * 0.42);
    group.add(cast);
  }

  // Gas lift.
  const shroud = cylinder(0.075, 0.085, 0.36, plastic, 24);
  shroud.position.set(cx, baseY + 0.34, cz);
  const piston = cylinder(0.04, 0.04, 0.52, metal, 20);
  piston.position.set(cx, baseY + 0.74, cz);
  const underSeat = roundedBox(0.36, 0.07, 0.36, 0.03, plastic, 3);
  underSeat.position.set(cx, CHAIR.seatTopY - 0.17 - 0.035, cz);
  group.add(shroud, piston, underSeat);

  // Seat cushion.
  const seat = roundedBox(0.68, 0.17, 0.66, 0.095, fabric, 6);
  seat.position.set(cx, CHAIR.seatTopY - 0.085, cz);
  group.add(seat);

  // Seat front piping.
  const seatPipe = roundedBox(0.6, 0.035, 0.045, 0.017, seamMat, 3);
  seatPipe.position.set(cx, CHAIR.seatTopY - 0.11, cz - 0.32);
  group.add(seatPipe);

  // Backrest, slightly reclined.
  const backGroup = new THREE.Group();
  backGroup.position.set(cx, CHAIR.seatTopY - 0.02, cz + 0.31);
  backGroup.rotation.x = 0.075;
  const back = roundedBox(0.70, 1.3, 0.17, 0.085, fabric, 6);
  back.position.set(0, 0.69, 0.02);
  backGroup.add(back);

  // Side bolsters.
  for (const sx of [-0.305, 0.305]) {
    const bolster = roundedBox(0.12, 0.95, 0.2, 0.058, fabricDark, 4);
    bolster.position.set(sx, 0.56, -0.025);
    backGroup.add(bolster);
  }

  // Headrest cushion.
  const headrest = roundedBox(0.42, 0.22, 0.105, 0.052, fabricDark, 4);
  headrest.position.set(0, 1.14, -0.085);
  backGroup.add(headrest);

  // Lower-back pillow.
  const pillow = roundedBox(0.44, 0.23, 0.11, 0.055, pillowMat, 4);
  pillow.position.set(0, 0.4, -0.115);
  backGroup.add(pillow);

  group.add(backGroup);

  // Spine bracket connecting the backrest to the seat underframe.
  const spine = roundedBox(0.15, 0.3, 0.09, 0.035, plastic, 3);
  spine.position.set(cx, CHAIR.seatTopY - 0.02, cz + 0.33);
  spine.rotation.x = 0.1;
  group.add(spine);

  // Armrests.
  for (const side of [-1, 1]) {
    const x = cx + side * 0.43;
    const post = roundedBox(0.055, 0.38, 0.075, 0.02, plastic, 3);
    post.position.set(x, 1.33, cz + 0.02);
    group.add(post);

    const brace = roundedBox(0.15, 0.045, 0.07, 0.02, plastic, 3);
    brace.position.set(cx + side * 0.37, 1.15, cz + 0.02);
    group.add(brace);

    const pad = roundedBox(0.1, 0.055, 0.38, 0.027, fabricDark, 4);
    pad.position.set(x, 1.545, cz - 0.045);
    group.add(pad);
  }

  applyShadows(group, true, true);
  return group;
}

/* ------------------------------------------------------------------ */
/*  Small mushroom desk lamp (glows in the evening / at night)         */
/* ------------------------------------------------------------------ */

function createMushroomLamp() {
  const group = new THREE.Group();
  group.name = 'deskLamp';
  group.position.set(3.42, DESK.topY, -1.54);

  const ceramic = standard(0xf1e6d6, { roughness: 0.5 });
  const brass = standard(0xc7a36b, { roughness: 0.34, metalness: 0.65 });
  const base = new THREE.Mesh(
    new THREE.LatheGeometry([
      new THREE.Vector2(0.105, 0),
      new THREE.Vector2(0.125, 0.02),
      new THREE.Vector2(0.12, 0.07),
      new THREE.Vector2(0.085, 0.125),
      new THREE.Vector2(0.055, 0.16),
      new THREE.Vector2(0.05, 0.23),
      new THREE.Vector2(0, 0.23),
    ], 28),
    ceramic
  );
  group.add(base);
  const collar = cylinder(0.052, 0.056, 0.03, brass, 20);
  collar.position.y = 0.24;
  group.add(collar);

  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xfff2df,
    roughness: 0.82,
    metalness: 0,
    emissive: 0xffb45e,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.97,
  });
  const shade = new THREE.Mesh(
    new THREE.SphereGeometry(0.185, 30, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
    shadeMat
  );
  shade.position.y = 0.36;
  shade.castShadow = false;
  group.add(shade);
  const rimY = 0.36 + Math.cos(Math.PI * 0.58) * 0.185;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.012, 8, 36), brass);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = rimY;
  group.add(rim);

  const glowMat = new THREE.SpriteMaterial({
    map: createGlowTexture(),
    color: 0xffbf76,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(1.05, 1.05, 1);
  glow.position.y = 0.35;
  glow.renderOrder = 3;
  group.add(glow);

  const light = new THREE.PointLight(0xffbf76, 0, 4.2, 2.0);
  light.position.set(0, 0.33, 0);
  group.add(light);

  applyShadows(group, true, true);
  shade.castShadow = false;
  rim.castShadow = false;

  return { group, shadeMat, glowMat, light };
}

/* ------------------------------------------------------------------ */
/*  Cozy desk styling: headphones, books, succulent                   */
/* ------------------------------------------------------------------ */

function createDeskDecor() {
  const group = new THREE.Group();
  group.name = 'deskDecor';
  const topY = DESK.topY;

  /* ---- Headphones on a stand on the return wing ---- */
  const stand = new THREE.Group();
  stand.position.set(3.86, topY, -1.16);
  const darkMat = standard(0x2c2f37, { roughness: 0.55, metalness: 0.25 });
  const metalMat = standard(0x9aa0ab, { roughness: 0.34, metalness: 0.65 });
  const cushionMat = standard(0xc9a184, { roughness: 0.82 });

  const standBase = cylinder(0.115, 0.13, 0.026, darkMat, 28);
  standBase.position.y = 0.013;
  stand.add(standBase);
  const standPole = cylinder(0.024, 0.03, 0.44, metalMat, 18);
  standPole.position.y = 0.25;
  stand.add(standPole);
  const standHook = roundedBox(0.3, 0.045, 0.07, 0.02, darkMat, 3);
  standHook.position.y = 0.475;
  stand.add(standHook);

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.032, 10, 28, Math.PI), darkMat);
  band.position.set(0, 0.33, 0.045);
  stand.add(band);
  for (const sx of [-1, 1]) {
    const arm = roundedBox(0.05, 0.12, 0.06, 0.022, darkMat, 3);
    arm.position.set(sx * 0.178, 0.255, 0.045);
    stand.add(arm);
    const cup = roundedBox(0.105, 0.19, 0.135, 0.048, darkMat, 4);
    cup.position.set(sx * 0.2, 0.16, 0.045);
    cup.rotation.z = sx * -0.08;
    stand.add(cup);
    const cushion = roundedBox(0.055, 0.15, 0.105, 0.026, cushionMat, 3);
    cushion.position.set(sx * 0.142, 0.16, 0.045);
    cushion.rotation.z = sx * -0.08;
    stand.add(cushion);
  }
  applyShadows(stand, true, true);
  group.add(stand);

  /* ---- Small stack of books ---- */
  const bookSpecs = [
    { w: 0.46, h: 0.06, d: 0.32, color: 0x8fae97, rot: 0.1, dx: 0, dz: 0 },
    { w: 0.42, h: 0.05, d: 0.29, color: 0xd39a7c, rot: -0.08, dx: 0.02, dz: -0.01 },
    { w: 0.38, h: 0.045, d: 0.26, color: 0xeadfce, rot: 0.16, dx: -0.015, dz: 0.01 },
  ];
  const pageMat = standard(0xf7f2e8, { roughness: 0.86 });
  const stack = new THREE.Group();
  stack.position.set(3.6, topY, -0.52);
  stack.rotation.y = 0.12;
  let bookY = 0;
  for (const b of bookSpecs) {
    const book = new THREE.Group();
    const cover = roundedBox(b.w, b.h, b.d, 0.014, standard(b.color, { roughness: 0.72 }), 3);
    cover.position.y = b.h / 2;
    const pages = box(b.w - 0.05, b.h * 0.56, b.d + 0.012, pageMat);
    pages.position.y = b.h / 2;
    pages.castShadow = false;
    book.add(cover, pages);
    book.position.set(b.dx, bookY, b.dz);
    book.rotation.y = b.rot;
    stack.add(book);
    bookY += b.h + 0.002;
  }
  applyShadows(stack, true, true);
  group.add(stack);

  /* ---- Little ceramic succulent pot near the front of the return ---- */
  const succulent = new THREE.Group();
  succulent.position.set(3.5, topY, 0.0);
  const potMat = standard(0xf0e4d4, { roughness: 0.68 });
  const pot = new THREE.Mesh(
    new THREE.LatheGeometry([
      new THREE.Vector2(0.075, 0),
      new THREE.Vector2(0.09, 0.03),
      new THREE.Vector2(0.108, 0.15),
      new THREE.Vector2(0.116, 0.17),
      new THREE.Vector2(0.1, 0.17),
      new THREE.Vector2(0.092, 0.14),
      new THREE.Vector2(0, 0.14),
    ], 28),
    potMat
  );
  succulent.add(pot);
  const soil = cylinder(0.094, 0.094, 0.022, standard(0x4d382b, { roughness: 1 }), 24);
  soil.position.y = 0.142;
  succulent.add(soil);

  const leafSage = standard(0x7fa38b, { roughness: 0.62 });
  const leafLight = standard(0x9bbba1, { roughness: 0.64 });
  const leafGeo = sphere(1, leafSage, 12, 9).geometry;
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 8 : 5;
    const len = ring === 0 ? 0.105 : 0.075;
    const rad = ring === 0 ? 0.062 : 0.03;
    const y = ring === 0 ? 0.195 : 0.225;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.4;
      const leaf = new THREE.Mesh(leafGeo, ring === 0 ? leafSage : leafLight);
      leaf.scale.set(0.036, len, 0.022);
      leaf.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      leaf.rotation.set(0, -a, ring === 0 ? -0.85 : -0.4);
      succulent.add(leaf);
    }
  }
  const bud = sphere(0.034, leafLight, 12, 9);
  bud.scale.set(1, 1.35, 1);
  bud.position.y = 0.25;
  succulent.add(bud);
  applyShadows(succulent, true, true);
  group.add(succulent);

  return group;
}

/* ------------------------------------------------------------------ */
/*  Factory                                                            */
/* ------------------------------------------------------------------ */

export function createDeskAndSetup() {
  const group = new THREE.Group();
  group.name = 'deskAndSetup';

  const desk = createDesk();
  group.add(desk);

  const monitors = createMonitors();
  group.add(monitors.group);

  const peripherals = createMatAndPeripherals();
  group.add(peripherals);

  const decor = createDeskDecor();
  group.add(decor);

  const lamp = createMushroomLamp();
  group.add(lamp.group);

  const mug = createMug();
  group.add(mug);

  const steam = createSteam(mug);
  group.add(steam);

  const chair = createChair();
  group.add(chair);

  let steamSmooth = 1;

  return {
    group,
    chair,
    mug,
    steam,
    monitors,
    lamp,
    update(time, dt) {
      // Fade steam smoothly as the mug leaves / returns to its coaster spot.
      const target = clamp(mug.userData.steamAmount ?? 0, 0, 1);
      steamSmooth += (target - steamSmooth) * (1 - Math.exp(-6 * Math.min(dt, 0.05)));
      updateSteam(steam, time, steamSmooth);
    },
  };
}
