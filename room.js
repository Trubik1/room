import * as THREE from 'three';
import {
  ROOM, RUG, COLORS,
  box, cylinder, roundedBox, sphere, standard, applyShadows,
  createWallpaperTexture, createWoodTexture, createRugTexture, createSkyTexture, createArtTexture,
  createGlowTexture,
  clamp,
} from './utils.js';

/* ------------------------------------------------------------------ */
/*  Curtains with real pleated geometry (and a tiny idle sway)         */
/* ------------------------------------------------------------------ */

function createCurtain({ width, height, pleats, depth, material, renderOrder = 0 }) {
  const geometry = new THREE.PlaneGeometry(width, height, 36, 14);
  const pos = geometry.attributes.position;
  const base = new Float32Array(pos.array.length);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / width + 0.5;
    const v = y / height + 0.5; // 0 bottom, 1 top
    const fold = Math.cos(u * Math.PI * 2 * pleats);
    const fold2 = Math.sin(u * Math.PI * 2 * pleats + 0.8) * 0.25;
    const amp = depth * (0.72 + 0.28 * v);
    pos.setZ(i, (fold + fold2) * amp);
    // Very slight flare towards the hem so the fabric feels softer.
    pos.setX(i, x * (1 + (1 - v) * 0.035));
  }
  base.set(pos.array);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.curtain = { base, width, height, phase: Math.random() * 10, amp: 0.012 };
  mesh.renderOrder = renderOrder;
  return mesh;
}

function updateCurtains(meshes, time) {
  for (const mesh of meshes) {
    const data = mesh.userData.curtain;
    const pos = mesh.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
      const u = data.base[i] / data.width + 0.5;
      const v = data.base[i + 1] / data.height + 0.5;
      const sway = Math.sin(time * 0.85 + data.phase + u * 2.6) * 0.006
        + Math.sin(time * 1.7 + data.phase * 1.7 + u * 4.2) * 0.0025;
      arr[i + 2] = data.base[i + 2] + sway * (1 - v * 0.72) * data.amp * 70;
    }
    pos.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/*  Window with sky, frame, sill, glass and layered curtains           */
/* ------------------------------------------------------------------ */

function createWindow(curtainMeshes) {
  const group = new THREE.Group();
  group.name = 'window';

  const trimMat = standard(COLORS.trim, { roughness: 0.62 });
  const brassMat = standard(0xc7a36b, { roughness: 0.34, metalness: 0.65 });

  // The window now sits on the LEFT wall (world z = W.z0 .. W.z1).
  const W = ROOM.window;
  const zc = (W.z0 + W.z1) / 2;
  const openW = W.z1 - W.z0;
  const openH = W.y1 - W.y0;
  const yc = (W.y0 + W.y1) / 2;
  const innerX = ROOM.left;
  const frameX = innerX - ROOM.wallThickness / 2;
  const frameDepth = 0.2;

  // Outer frame: top / bottom bar and two jambs (all in left-wall space).
  const topBar = roundedBox(frameDepth, 0.09, openW + 0.2, 0.018, trimMat);
  topBar.position.set(frameX, W.y1 - 0.01, zc);
  group.add(topBar);

  const bottomBar = roundedBox(frameDepth, 0.09, openW + 0.2, 0.018, trimMat);
  bottomBar.position.set(frameX, W.y0 + 0.01, zc);
  group.add(bottomBar);

  const jambH = openH - 0.12;
  for (const z of [W.z0 + 0.01, W.z1 - 0.01]) {
    const jamb = roundedBox(frameDepth, jambH, 0.09, 0.018, trimMat);
    jamb.position.set(frameX, yc, z);
    group.add(jamb);
  }

  // Clean cross mullions, slightly proud of the frame on the room side.
  const mullionX = frameX + 0.05;
  const halfH = (jambH - 0.045) / 2;
  const vTop = roundedBox(0.075, halfH, 0.046, 0.012, trimMat);
  vTop.position.set(mullionX, yc + 0.0225 + halfH / 2, zc);
  const vBottom = roundedBox(0.075, halfH, 0.046, 0.012, trimMat);
  vBottom.position.set(mullionX, yc - 0.0225 - halfH / 2, zc);
  const hBar = roundedBox(0.075, 0.046, openW - 0.1, 0.012, trimMat);
  hBar.position.set(mullionX, yc, zc);
  group.add(vTop, vBottom, hBar);

  // Projecting sill — top sits just under the opening, projecting into the room.
  const sill = roundedBox(0.24, 0.07, openW + 0.32, 0.022, standard(COLORS.trim, { roughness: 0.55 }));
  sill.position.set(innerX + 0.02, W.y0 - 0.04, zc);
  group.add(sill);
  // Small support blocks under sill.
  for (const z of [zc - 0.88, zc + 0.88]) {
    const corbel = roundedBox(0.11, 0.1, 0.07, 0.018, trimMat);
    corbel.position.set(innerX + 0.045, W.y0 - 0.125, z);
    group.add(corbel);
  }

  // Daylight sky beyond the glass.
  const skyTex = createSkyTexture();
  skyTex.wrapS = THREE.ClampToEdgeWrapping;
  skyTex.wrapT = THREE.ClampToEdgeWrapping;
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 3.25), skyMat);
  sky.rotation.y = Math.PI / 2; // plane normal faces +X, into the room
  sky.position.set(innerX - ROOM.wallThickness - 0.24, yc + 0.06, zc);
  sky.name = 'windowSky';
  group.add(sky);

  // Backing panel on the exterior side of the sky (hidden to keep the cutaway airy).
  const backing = box(0.04, 3.6, 3.6, standard(0xd8c8b8, { roughness: 1 }));
  backing.position.set(innerX - ROOM.wallThickness - 0.42, yc + 0.04, zc);
  backing.visible = false;
  group.add(backing);

  // Glass pane (single physical surface, kept away from mullions).
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe8ff,
    transparent: true,
    opacity: 0.2,
    roughness: 0.04,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(openW - 0.1, openH - 0.13), glassMat);
  glass.rotation.y = Math.PI / 2;
  glass.position.set(innerX - 0.13, yc, zc);
  glass.renderOrder = 1;
  glass.castShadow = false;
  group.add(glass);

  // Sliding curtain rod running along the left wall (cylinder axis -> Z).
  const rodX = innerX + 0.22;
  const rod = cylinder(0.028, 0.028, 3.05, brassMat, 18);
  rod.rotation.x = Math.PI / 2;
  rod.position.set(rodX, 4.24, zc);
  group.add(rod);
  for (const z of [zc - 1.525, zc + 1.525]) {
    const finial = sphere(0.058, brassMat, 18, 12);
    finial.position.set(rodX, 4.24, z);
    group.add(finial);
  }
  for (const z of [zc - 1.32, zc + 1.32]) {
    const bracket = cylinder(0.018, 0.018, 0.22, brassMat, 12);
    bracket.rotation.z = Math.PI / 2;
    bracket.position.set(innerX + 0.11, 4.24, z);
    group.add(bracket);
  }

  // Curtain panels.
  const drapeMat = new THREE.MeshStandardMaterial({
    color: 0x5f7387,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const sheerMat = new THREE.MeshStandardMaterial({
    color: 0xfff9ef,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const drapeY = 4.24 - 0.055 - 4.17 / 2;
  const leftDrape = createCurtain({ width: 0.66, height: 4.17, pleats: 4, depth: 0.036, material: drapeMat });
  leftDrape.rotation.y = Math.PI / 2;
  leftDrape.position.set(innerX + 0.2, drapeY, zc - 1.16);
  const rightDrape = createCurtain({ width: 0.66, height: 4.17, pleats: 4, depth: 0.036, material: drapeMat });
  rightDrape.rotation.y = Math.PI / 2;
  rightDrape.position.set(innerX + 0.2, drapeY, zc + 1.16);

  const sheerY = 4.24 - 0.055 - 4.14 / 2;
  const leftSheer = createCurtain({ width: 0.32, height: 4.14, pleats: 2, depth: 0.02, material: sheerMat, renderOrder: 2 });
  leftSheer.rotation.y = Math.PI / 2;
  leftSheer.position.set(innerX + 0.235, sheerY, zc - 0.73);
  const rightSheer = createCurtain({ width: 0.32, height: 4.14, pleats: 2, depth: 0.02, material: sheerMat, renderOrder: 2 });
  rightSheer.rotation.y = Math.PI / 2;
  rightSheer.position.set(innerX + 0.235, sheerY, zc + 0.73);

  group.add(leftDrape, rightDrape, leftSheer, rightSheer);
  curtainMeshes.push(leftDrape, rightDrape, leftSheer, rightSheer);

  // Curtain rings threaded onto the rod (already aligned with the Z axis).
  const ringGeo = new THREE.TorusGeometry(0.052, 0.012, 8, 18);
  const ringOffsets = [-1.43, -1.32, -1.21, -1.10, -0.99, -0.90, 0.90, 0.99, 1.10, 1.21, 1.32, 1.43];
  for (const offset of ringOffsets) {
    const ring = new THREE.Mesh(ringGeo, brassMat);
    ring.position.set(rodX, 4.24, zc + offset);
    group.add(ring);
  }

  applyShadows(group, true, true);
  glass.castShadow = false;
  glass.receiveShadow = false;
  sky.castShadow = false;
  sky.receiveShadow = false;
  leftSheer.castShadow = false;
  rightSheer.castShadow = false;
  return group;
}

/* ------------------------------------------------------------------ */
/*  Wainscoting, battens, rails, baseboards                            */
/* ------------------------------------------------------------------ */

function createWallTrim() {
  const group = new THREE.Group();
  group.name = 'wallTrim';

  const panelMat = standard(COLORS.wainscot, { roughness: 0.9 });
  const battenMat = standard(0xd6d3d6, { roughness: 0.88 });
  const railMat = standard(COLORS.trim, { roughness: 0.6 });
  const baseMat = standard(COLORS.trim, { roughness: 0.58 });

  const wainH = 1.2;
  const panelT = 0.022;
  const railH = 0.075;
  const railY = wainH + railH / 2; // 1.2375, top = 1.275
  const railT = 0.046;
  const baseH = 0.22;
  const baseT = 0.05;
  const baseCapH = 0.036;
  const baseCapT = 0.068;

  // ---------------- Back wall ----------------
  const backZ = ROOM.back; // -3
  const backPanel = box(8.8, wainH, panelT, panelMat);
  backPanel.position.set(0, wainH / 2, backZ + panelT / 2);
  group.add(backPanel);

  // Battens sit exactly on the panel front.
  const battenT = 0.03;
  const battenZ = backZ + panelT + battenT / 2;
  for (let i = 0; i < 12; i++) {
    const x = -4.04 + i * 0.72;
    const batten = roundedBox(0.052, 1.12, battenT, 0.012, battenMat);
    batten.position.set(x, 0.72, battenZ);
    group.add(batten);
  }

  const backRail = roundedBox(8.8, railH, railT, 0.018, railMat);
  backRail.position.set(0, railY, backZ + panelT + railT / 2);
  group.add(backRail);

  const backBase = roundedBox(8.8, baseH, baseT, 0.014, baseMat);
  backBase.position.set(0, baseH / 2, backZ + panelT + baseT / 2);
  group.add(backBase);
  const backCap = roundedBox(8.8, baseCapH, baseCapT, 0.016, railMat);
  backCap.position.set(0, baseH - baseCapH / 2 + 0.002, backZ + panelT + baseCapT / 2);
  group.add(backCap);

  // ---------------- Left wall ----------------
  const leftX = ROOM.left; // -4.4
  const leftStartZ = backZ + panelT; // butt against the back panel
  const leftLen = ROOM.front - leftStartZ;
  const leftCenterZ = (ROOM.front + leftStartZ) / 2;

  const leftPanel = box(panelT, wainH, leftLen, panelMat);
  leftPanel.position.set(leftX + panelT / 2, wainH / 2, leftCenterZ);
  group.add(leftPanel);

  const leftBattenX = leftX + panelT + battenT / 2;
  const leftBattenPositions = [-2.7, -1.98, -1.26, -0.54, 0.18, 0.9, 1.62, 2.34];
  for (const z of leftBattenPositions) {
    const batten = roundedBox(battenT, 1.12, 0.052, 0.012, battenMat);
    batten.position.set(leftBattenX, 0.72, z);
    group.add(batten);
  }

  const leftRail = roundedBox(railT, railH, leftLen, 0.018, railMat);
  leftRail.position.set(leftX + panelT + railT / 2, railY, leftCenterZ);
  group.add(leftRail);

  // Baseboards butt against the front plane of the back baseboard.
  const leftBaseStart = backZ + panelT + baseCapT;
  const leftBaseLen = ROOM.front - leftBaseStart;
  const leftBaseCenter = (ROOM.front + leftBaseStart) / 2;
  const leftBase = roundedBox(baseT, baseH, leftBaseLen, 0.014, baseMat);
  leftBase.position.set(leftX + panelT + baseT / 2, baseH / 2, leftBaseCenter);
  group.add(leftBase);
  const leftCap = roundedBox(baseCapT, baseCapH, leftBaseLen, 0.016, railMat);
  leftCap.position.set(leftX + panelT + baseCapT / 2, baseH - baseCapH / 2 + 0.002, leftBaseCenter);
  group.add(leftCap);

  return group;
}

/* ------------------------------------------------------------------ */
/*  Round rug                                                          */
/* ------------------------------------------------------------------ */

function createRug() {
  const topTex = createRugTexture();
  const edgeMat = standard(0x7e7d82, { roughness: 1 });
  const topMat = standard(0xffffff, { map: topTex, roughness: 1 });
  const bottomMat = standard(0x6c6b70, { roughness: 1 });

  const rug = new THREE.Mesh(
    new THREE.CylinderGeometry(RUG.radius, RUG.radius * 1.015, RUG.top - 0.002, 72, 1, false),
    [edgeMat, topMat, bottomMat]
  );
  rug.position.set(RUG.x, (RUG.top - 0.002) / 2, RUG.z);
  rug.receiveShadow = true;
  rug.castShadow = false;
  rug.name = 'rug';
  return rug;
}

/* ------------------------------------------------------------------ */
/*  Framed prints                                                      */
/* ------------------------------------------------------------------ */

function createFrame(width, height, variant, frameColor = 0xb98b62) {
  const group = new THREE.Group();
  const depth = 0.06;
  const frameMat = standard(frameColor, { roughness: 0.55 });
  const slab = roundedBox(width + 0.11, height + 0.11, depth, 0.028, frameMat);
  slab.position.z = depth / 2;
  group.add(slab);

  const artTex = createArtTexture(variant);
  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.82, metalness: 0 })
  );
  art.position.z = depth + 0.002;
  group.add(art);
  applyShadows(group, true, true);
  return group;
}

function createWallArt() {
  const group = new THREE.Group();
  group.name = 'wallArt';

  // Back wall gallery, above the bed.
  const rightFrameA = createFrame(0.66, 0.84, 0, 0xb98b62);
  rightFrameA.position.set(2.72, 3.72, ROOM.back);
  group.add(rightFrameA);

  const rightFrameB = createFrame(0.5, 0.64, 2, 0xe9e0d4);
  rightFrameB.position.set(3.5, 3.56, ROOM.back);
  group.add(rightFrameB);

  // Left wall gallery, towards the open front (clear of the curtains).
  const leftFrameA = createFrame(0.7, 0.88, 1, 0xe9e0d4);
  leftFrameA.rotation.y = Math.PI / 2;
  leftFrameA.position.set(ROOM.left, 3.42, 1.62);
  group.add(leftFrameA);

  const leftFrameB = createFrame(0.54, 0.68, 0, 0xb98b62);
  leftFrameB.rotation.y = Math.PI / 2;
  leftFrameB.position.set(ROOM.left, 3.6, 2.52);
  group.add(leftFrameB);

  return group;
}

/* ------------------------------------------------------------------ */
/*  Potted plant                                                       */
/* ------------------------------------------------------------------ */

function createLeafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.24, 0.16, 0.25, 0.56, 0, 0.86);
  shape.bezierCurveTo(-0.25, 0.56, -0.24, 0.16, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, 0.09 * Math.sin(clamp(y / 0.86, 0, 1) * Math.PI) - Math.abs(x) * 0.12);
  }
  geo.computeVertexNormals();
  return geo;
}

function createPlant() {
  const group = new THREE.Group();
  group.name = 'plant';
  // Tall corner plant beside the desk return at the right wall.
  group.position.set(3.62, 0, 1.62);
  group.scale.setScalar(1.12);

  // Ceramic pot (lathed silhouette, bottom exactly at y = 0).
  const potProfile = [
    new THREE.Vector2(0.23, 0.0),
    new THREE.Vector2(0.265, 0.035),
    new THREE.Vector2(0.34, 0.42),
    new THREE.Vector2(0.378, 0.5),
    new THREE.Vector2(0.385, 0.57),
    new THREE.Vector2(0.345, 0.57),
    new THREE.Vector2(0.325, 0.47),
    new THREE.Vector2(0.0, 0.47),
  ];
  const potMat = standard(0xdca083, { roughness: 0.72, side: THREE.DoubleSide });
  const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 36), potMat);
  group.add(pot);

  // Subtle cream band.
  const band = cylinder(0.382, 0.386, 0.06, standard(0xf5ece1, { roughness: 0.7 }), 36);
  band.position.y = 0.53;
  group.add(band);

  // Soil.
  const soil = cylinder(0.325, 0.325, 0.035, standard(0x4d382b, { roughness: 1 }), 32);
  soil.position.y = 0.478;
  group.add(soil);

  const leafMats = [
    standard(0x6f927c, { roughness: 0.72, side: THREE.DoubleSide }),
    standard(0x86a88f, { roughness: 0.76, side: THREE.DoubleSide }),
    standard(0x5d806d, { roughness: 0.74, side: THREE.DoubleSide }),
  ];
  const stemMat = standard(0x58745d, { roughness: 0.85 });
  const leafGeo = createLeafGeometry();

  const leaves = [
    { az: 0.25, tilt: 0.72, len: 0.72, h: 2.32, r: 0.36, mat: 0 },
    { az: 1.35, tilt: 0.9, len: 0.66, h: 1.94, r: 0.32, mat: 1 },
    { az: 2.5, tilt: 0.62, len: 0.7, h: 2.18, r: 0.34, mat: 2 },
    { az: 3.55, tilt: 0.95, len: 0.62, h: 1.72, r: 0.3, mat: 0 },
    { az: 4.55, tilt: 0.78, len: 0.68, h: 2.02, r: 0.33, mat: 1 },
    { az: 5.5, tilt: 1.0, len: 0.58, h: 1.55, r: 0.28, mat: 2 },
    { az: 3.0, tilt: 0.36, len: 0.54, h: 1.3, r: 0.2, mat: 1 },
    { az: 0.8, tilt: 0.42, len: 0.48, h: 1.12, r: 0.2, mat: 2 },
  ];

  leaves.forEach((leaf, i) => {
    const base = new THREE.Vector3(0.02 * Math.cos(i * 1.7), 0.49, 0.02 * Math.sin(i * 1.7));
    const end = new THREE.Vector3(
      Math.cos(leaf.az) * leaf.r,
      leaf.h,
      Math.sin(leaf.az) * leaf.r
    );
    const mid = new THREE.Vector3(
      Math.cos(leaf.az) * leaf.r * 0.35,
      lerpSimple(0.5, leaf.h, 0.55),
      Math.sin(leaf.az) * leaf.r * 0.35
    );
    const curve = new THREE.CatmullRomCurve3([base, mid, end]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.017, 7, false), stemMat);
    group.add(stem);

    const leafGroup = new THREE.Group();
    leafGroup.position.copy(end);
    leafGroup.rotation.y = -leaf.az + Math.PI / 2;
    leafGroup.rotation.x = leaf.tilt;
    leafGroup.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.1;
    const blade = new THREE.Mesh(leafGeo, leafMats[leaf.mat]);
    blade.scale.setScalar(leaf.len);
    leafGroup.add(blade);
    // Midrib.
    const rib = cylinder(0.007, 0.009, leaf.len * 0.68, standard(0x9ab8a0, { roughness: 0.8 }), 6);
    rib.position.set(0, leaf.len * 0.36, 0.022);
    leafGroup.add(rib);
    group.add(leafGroup);
  });

  /* ---- Soft cream and blush blossoms among the leaves ---- */
  const petalCream = standard(0xf7efe4, { roughness: 0.62 });
  const petalBlush = standard(0xe9b7ae, { roughness: 0.64 });
  const pollenMat = standard(0xf0c15a, { roughness: 0.48 });
  const flowerStemMat = standard(0x64806a, { roughness: 0.8 });
  const blooms = [
    { az: 0.55, r: 0.20, h: 2.56, size: 0.105, mat: petalCream },
    { az: 2.05, r: 0.17, h: 2.34, size: 0.092, mat: petalBlush },
    { az: 3.55, r: 0.16, h: 2.2, size: 0.088, mat: petalCream },
    { az: 4.9, r: 0.19, h: 2.44, size: 0.098, mat: petalBlush },
    { az: 1.3, r: 0.14, h: 1.98, size: 0.08, mat: petalCream },
  ];

  blooms.forEach((bloom, i) => {
    const end = new THREE.Vector3(
      Math.cos(bloom.az) * bloom.r,
      bloom.h,
      Math.sin(bloom.az) * bloom.r
    );
    const base = new THREE.Vector3(0, 0.49, 0);
    const mid = new THREE.Vector3(
      Math.cos(bloom.az) * bloom.r * 0.4,
      0.49 + (bloom.h - 0.49) * 0.55,
      Math.sin(bloom.az) * bloom.r * 0.4
    );
    const stem = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([base, mid, end]), 16, 0.011, 6, false),
      flowerStemMat
    );
    group.add(stem);

    const flower = new THREE.Group();
    flower.position.copy(end);
    flower.rotation.y = -0.55;
    flower.rotation.x = -0.3;
    flower.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.12;

    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const petal = sphere(bloom.size, bloom.mat, 12, 8);
      petal.scale.set(1.0, 0.58, 0.26);
      petal.position.set(Math.cos(a) * bloom.size * 0.85, Math.sin(a) * bloom.size * 0.85, 0);
      petal.rotation.z = a;
      petal.castShadow = false;
      flower.add(petal);
    }
    const pollen = sphere(bloom.size * 0.3, pollenMat, 10, 8);
    pollen.position.z = bloom.size * 0.22;
    pollen.castShadow = false;
    flower.add(pollen);
    group.add(flower);
  });

  applyShadows(group, true, true);
  return group;
}

function lerpSimple(a, b, t) {
  return a + (b - a) * t;
}

/* ------------------------------------------------------------------ */
/*  Room factory                                                       */
/* ------------------------------------------------------------------ */

function createLegacyRoom() {
  const group = new THREE.Group();
  group.name = 'room';
  const curtainMeshes = [];

  /* ---- Floor slab (top surface is y = 0) ---- */
  const floorW = ROOM.right - (ROOM.left - ROOM.wallThickness);
  const floorD = ROOM.front - (ROOM.back - ROOM.wallThickness);
  const floorCX = (ROOM.right + ROOM.left - ROOM.wallThickness) / 2;
  const floorCZ = (ROOM.front + ROOM.back - ROOM.wallThickness) / 2;

  const woodTex = createWoodTexture();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.72,
    metalness: 0,
  });
  const edgeMat = standard(COLORS.floorEdge, { roughness: 0.82 });
  const floorGeo = new THREE.BoxGeometry(floorW, ROOM.floorThickness, floorD);
  const floor = new THREE.Mesh(floorGeo, [edgeMat, edgeMat, woodMat, edgeMat, edgeMat, edgeMat]);
  floor.position.set(floorCX, -ROOM.floorThickness / 2, floorCZ);
  floor.receiveShadow = true;
  floor.castShadow = true;
  floor.name = 'floor';
  group.add(floor);

  // Thin darker plinth line under the slab for a crisp diorama edge.
  const plinth = box(floorW + 0.04, 0.06, floorD + 0.04, standard(0x4f382b, { roughness: 0.85 }));
  plinth.position.set(floorCX, -ROOM.floorThickness - 0.03, floorCZ);
  plinth.receiveShadow = true;
  group.add(plinth);

  /* ---- Walls (gray wallpaper) ---- */
  const wallTex = createWallpaperTexture();
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0,
  });
  const wallH = ROOM.height;
  const T = ROOM.wallThickness;
  const wallZ = ROOM.back - T / 2;
  const W = ROOM.window;
  const xOuterLeft = ROOM.left - T;
  const xOuterRight = ROOM.right;

  // Back wall is a full, unbroken sheet of wallpaper above the desk and bed.
  const backWall = box(xOuterRight - xOuterLeft, wallH, T, wallMat);
  backWall.position.set((xOuterRight + xOuterLeft) / 2, wallH / 2, wallZ);
  group.add(backWall);

  // Left wall pieces framing the real window opening (world z = W.z0 .. W.z1).
  const leftBackLen = W.z0 - ROOM.back;
  const leftBack = box(T, wallH, leftBackLen, wallMat);
  leftBack.position.set(ROOM.left - T / 2, wallH / 2, ROOM.back + leftBackLen / 2);

  const leftFrontLen = ROOM.front - W.z1;
  const leftFront = box(T, wallH, leftFrontLen, wallMat);
  leftFront.position.set(ROOM.left - T / 2, wallH / 2, W.z1 + leftFrontLen / 2);

  const leftUnder = box(T, W.y0, W.z1 - W.z0, wallMat);
  leftUnder.position.set(ROOM.left - T / 2, W.y0 / 2, (W.z0 + W.z1) / 2);

  const leftOver = box(T, wallH - W.y1, W.z1 - W.z0, wallMat);
  leftOver.position.set(ROOM.left - T / 2, (wallH + W.y1) / 2, (W.z0 + W.z1) / 2);
  group.add(leftBack, leftFront, leftUnder, leftOver);

  // Soft cutaway caps on top of the walls.
  const capMat = standard(COLORS.trim, { roughness: 0.7 });
  const backCap = box(xOuterRight - xOuterLeft + 0.04, 0.055, T + 0.04, capMat);
  backCap.position.set((xOuterRight + xOuterLeft) / 2, wallH + 0.0275, wallZ);
  // Left cap butts against the back cap at z = ROOM.back + 0.02 (no overlapping boxes).
  const leftCapStart = ROOM.back + 0.02;
  const leftCapEnd = ROOM.front + 0.02;
  const leftCap = box(T + 0.04, 0.055, leftCapEnd - leftCapStart, capMat);
  leftCap.position.set(ROOM.left - T / 2, wallH + 0.0275, (leftCapStart + leftCapEnd) / 2);
  group.add(backCap, leftCap);

  /* ---- Window ---- */
  const windowGroup = createWindow(curtainMeshes);
  group.add(windowGroup);

  /* ---- Wainscot, rails, baseboards ---- */
  group.add(createWallTrim());

  /* ---- Rug ---- */
  group.add(createRug());

  /* ---- Wall art & plant ---- */
  group.add(createWallArt());
  group.add(createPlant());

  // Walls/floor shadows.
  applyShadows(group, true, true);
  floor.castShadow = false;
  backCap.castShadow = false;
  leftCap.castShadow = false;

  return {
    group,
    floor,
    window: windowGroup,
    update(time) {
      updateCurtains(curtainMeshes, time);
    },
  };
}

/* ------------------------------------------------------------------ */
/*  New layout: back + right cutaway walls, back window, gallery, bed  */
/* ------------------------------------------------------------------ */

function createGallery() {
  const g = new THREE.Group();
  g.name = 'gallery';
  const add = (w, h, v, col, x, y, z, ry = 0) => {
    const f = createFrame(w, h, v, col);
    f.position.set(x, y, z);
    f.rotation.y = ry;
    g.add(f);
  };
  // Back wall gallery above the desk.
  add(0.58, 0.76, 1, 0xe9e0d4, 1.42, 4.08, ROOM.back);
  add(0.92, 0.66, 0, 0xb98b62, 2.34, 4.02, ROOM.back);
  add(0.52, 0.68, 2, 0xe9e0d4, 3.18, 4.06, ROOM.back);
  // Above the bed, a softer pair of prints.
  add(0.76, 0.94, 2, 0xe9e0d4, -3.55, 3.36, ROOM.back);
  add(0.46, 0.62, 0, 0xb98b62, -2.72, 3.74, ROOM.back);
  // Right wall gallery above the desk return.
  add(0.80, 1.00, 0, 0xb98b62, ROOM.right, 3.72, -1.52, -Math.PI / 2);
  add(0.58, 0.74, 2, 0xe9e0d4, ROOM.right, 3.56, -0.62, -Math.PI / 2);
  add(0.62, 0.80, 1, 0xe9e0d4, ROOM.right, 3.80, 0.42, -Math.PI / 2);
  add(0.46, 0.58, 0, 0xb98b62, ROOM.right, 3.46, 1.28, -Math.PI / 2);
  return g;
}

function createStringLights() {
  const g = new THREE.Group();
  g.name = 'stringLights';
  const wireMat = standard(0x3c332d, { roughness: 0.7 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  const bulbGeo = new THREE.SphereGeometry(0.042, 10, 8);
  const capGeo = new THREE.CylinderGeometry(0.014, 0.017, 0.028, 8);
  const capMat = standard(0x5a4a3e, { roughness: 0.65 });
  const bulbPositions = [];

  const addRun = (points) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.007, 5, false), wireMat);
    tube.castShadow = false;
    g.add(tube);
    const count = Math.max(10, Math.round(curve.getLength() / 0.36));
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const p = curve.getPointAt(t);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(p.x, p.y - 0.022, p.z);
      cap.castShadow = false;
      g.add(cap);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(p.x, p.y - 0.065, p.z);
      bulb.castShadow = false;
      g.add(bulb);
      bulbPositions.push(p.x, p.y - 0.065, p.z);
    }
  };

  // Three soft swags along the back wall, then two down the right wall.
  addRun([
    [-4.12, 4.86, ROOM.back + 0.1],
    [-2.35, 4.64, ROOM.back + 0.12],
    [-0.25, 4.68, ROOM.back + 0.12],
    [1.95, 4.62, ROOM.back + 0.12],
    [4.16, 4.86, ROOM.back + 0.1],
  ]);
  addRun([
    [ROOM.right - 0.1, 4.86, ROOM.back + 0.1],
    [ROOM.right - 0.12, 4.66, -1.35],
    [ROOM.right - 0.12, 4.7, 0.45],
    [ROOM.right - 0.1, 4.86, 2.45],
  ]);

  // One cheap additive glow layer for all bulbs.
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(bulbPositions, 3));
  const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({
    map: createGlowTexture(),
    color: 0xffc98e,
    size: 0.42,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    toneMapped: false,
  }));
  glow.renderOrder = 3;
  g.add(glow);
  g.userData.handle = { bulbMat, glowMat: glow.material, capMat };
  return g;
}

function createWallClock() {
  const g = new THREE.Group();
  g.name = 'wallClock';
  const oak = standard(0xb98b62, { roughness: 0.55 });
  const faceMat = standard(0xf4ede2, { roughness: 0.7 });
  const handMat = standard(0x33302f, { roughness: 0.5 });

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 48), oak);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);

  const face = new THREE.Mesh(new THREE.CircleGeometry(0.295, 48), faceMat);
  face.rotation.y = -Math.PI / 2;
  face.position.x = -0.027;
  g.add(face);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.03, 0.012), handMat);
    tick.position.set(-0.031, Math.cos(a) * 0.245, Math.sin(a) * 0.245);
    tick.rotation.x = a;
    g.add(tick);
  }

  const hourPivot = new THREE.Group();
  hourPivot.position.x = -0.032;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.15, 0.018), handMat);
  hourHand.position.y = 0.065;
  hourPivot.add(hourHand);
  hourPivot.rotation.x = -0.9;
  g.add(hourPivot);

  const minutePivot = new THREE.Group();
  minutePivot.position.x = -0.036;
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.23, 0.014), handMat);
  minuteHand.position.y = 0.105;
  minutePivot.add(minuteHand);
  minutePivot.rotation.x = 1.4;
  g.add(minutePivot);

  const pin = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), standard(0xc68467, { roughness: 0.5 }));
  pin.rotation.y = -Math.PI / 2;
  pin.position.x = -0.04;
  g.add(pin);

  g.position.set(ROOM.right - 0.02, 3.78, 1.92);
  return g;
}

function createSlippers() {
  const g = new THREE.Group();
  g.name = 'slippers';
  const soleMat = standard(0xe7ddcd, { roughness: 0.9 });
  const upperMat = standard(0xd39a7c, { roughness: 0.92 });
  const pair = [
    { x: -2.86, z: 0.92, rot: -0.22 },
    { x: -2.62, z: 1.2, rot: 0.14 },
  ];
  for (const s of pair) {
    const slipper = new THREE.Group();
    const sole = roundedBox(0.16, 0.035, 0.3, 0.04, soleMat, 4);
    sole.position.set(0, 0.0175, 0);
    const upper = roundedBox(0.15, 0.075, 0.17, 0.05, upperMat, 4);
    upper.position.set(0, 0.07, 0.06);
    upper.rotation.x = -0.12;
    slipper.add(sole, upper);
    slipper.position.set(s.x, 0, s.z);
    slipper.rotation.y = s.rot;
    g.add(slipper);
  }
  applyShadows(g, true, true);
  return g;
}

function createBaseboards() {
  const g = new THREE.Group();
  const m = standard(COLORS.trim, { roughness: 0.58 });
  const back = roundedBox(ROOM.right - ROOM.left, 0.2, 0.045, 0.012, m);
  back.position.set((ROOM.left + ROOM.right) / 2, 0.1, ROOM.back + 0.0225);
  const right = roundedBox(0.045, 0.2, ROOM.front - ROOM.back, 0.012, m);
  right.position.set(ROOM.right - 0.0225, 0.1, (ROOM.front + ROOM.back) / 2);
  g.add(back, right);
  return g;
}

function createBackWindow(curtainMeshes) {
  const g = new THREE.Group();
  const trimMat = standard(COLORS.trim, { roughness: 0.62 });
  const brassMat = standard(0xc7a36b, { roughness: 0.34, metalness: 0.65 });
  const W = ROOM.window;
  const xc = (W.x0 + W.x1) / 2;
  const openW = W.x1 - W.x0;
  const openH = W.y1 - W.y0;
  const yc = (W.y0 + W.y1) / 2;
  const innerZ = ROOM.back;
  const frameZ = innerZ - ROOM.wallThickness / 2;
  const frameD = 0.2;
  const top = roundedBox(openW + 0.2, 0.09, frameD, 0.018, trimMat);
  top.position.set(xc, W.y1 - 0.01, frameZ);
  const bottom = roundedBox(openW + 0.2, 0.09, frameD, 0.018, trimMat);
  bottom.position.set(xc, W.y0 + 0.01, frameZ);
  g.add(top, bottom);
  const jambH = openH - 0.12;
  for (const x of [W.x0 + 0.01, W.x1 - 0.01]) {
    const j = roundedBox(0.09, jambH, frameD, 0.018, trimMat);
    j.position.set(x, yc, frameZ);
    g.add(j);
  }
  const mulZ = frameZ + 0.05;
  const halfH = (jambH - 0.045) / 2;
  const vTop = roundedBox(0.046, halfH, 0.075, 0.012, trimMat);
  vTop.position.set(xc, yc + 0.0225 + halfH / 2, mulZ);
  const vBot = roundedBox(0.046, halfH, 0.075, 0.012, trimMat);
  vBot.position.set(xc, yc - 0.0225 - halfH / 2, mulZ);
  const hBar = roundedBox(openW - 0.1, 0.046, 0.075, 0.012, trimMat);
  hBar.position.set(xc, yc, mulZ);
  g.add(vTop, vBot, hBar);
  const sill = roundedBox(openW + 0.18, 0.065, 0.17, 0.02, standard(COLORS.trim, { roughness: 0.55 }));
  sill.position.set(xc, W.y0 - 0.038, innerZ + 0.05);
  g.add(sill);
  // Two stacked sky planes let the atmosphere crossfade between moods.
  const skyGeo = new THREE.PlaneGeometry(3.2, 3.25);
  const skyMatA = new THREE.MeshBasicMaterial({ map: createSkyTexture('day'), toneMapped: false, depthWrite: false });
  const skyMatB = new THREE.MeshBasicMaterial({ map: skyMatA.map, toneMapped: false, transparent: true, opacity: 0, depthWrite: false });
  const skyA = new THREE.Mesh(skyGeo, skyMatA);
  skyA.position.set(xc, yc + 0.06, innerZ - ROOM.wallThickness - 0.24);
  const skyB = new THREE.Mesh(skyGeo, skyMatB);
  skyB.position.set(xc, yc + 0.06, innerZ - ROOM.wallThickness - 0.232);
  skyB.renderOrder = 0;
  skyA.name = 'windowSky';
  skyB.name = 'windowSky';
  g.add(skyA, skyB);

  // Animated rain streaks between the glass and the sky (only shown in rain).
  const dropCount = 88;
  const drops = [];
  const rainPositions = new Float32Array(dropCount * 6);
  for (let i = 0; i < dropCount; i++) {
    drops.push({
      x: W.x0 + 0.06 + Math.random() * (openW - 0.12),
      z: innerZ - ROOM.wallThickness - 0.05 - Math.random() * 0.1,
      phase: Math.random() * (openH + 0.4),
      speed: 1.65 + Math.random() * 1.35,
      len: 0.11 + Math.random() * 0.11,
    });
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3).setUsage(THREE.DynamicDrawUsage));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xd2e4f6, transparent: true, opacity: 0, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  rain.renderOrder = 0;
  rain.name = 'windowRain';
  g.add(rain);
  const rainTop = W.y1 + 0.05;
  const rainSpan = openH + 0.5;
  const updateRain = (time) => {
    if (!rain.visible) return;
    const arr = rainGeo.attributes.position.array;
    for (let i = 0; i < dropCount; i++) {
      const d = drops[i];
      const y = rainTop - ((time * d.speed + d.phase) % rainSpan);
      const o = i * 6;
      arr[o] = d.x; arr[o + 1] = y; arr[o + 2] = d.z;
      arr[o + 3] = d.x + 0.018; arr[o + 4] = y - d.len; arr[o + 5] = d.z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  };

  const glass = new THREE.Mesh(new THREE.PlaneGeometry(openW - 0.1, openH - 0.13), new THREE.MeshPhysicalMaterial({
    color: 0xcfe8ff, transparent: true, opacity: 0.18, roughness: 0.04, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide,
  }));
  glass.position.set(xc, yc, innerZ - 0.13);
  glass.renderOrder = 1;
  glass.name = 'windowGlass';
  g.add(glass);
  // White double curtain rods: sheer on the inner rod, drapes on the outer one.
  // Both sit well in front of the sill so the fabric never touches it.
  const whiteMat = standard(0xf7f4ef, { roughness: 0.45 });
  const outerRod = { y: 4.34, z: innerZ + 0.35 };
  const innerRod = { y: 4.21, z: innerZ + 0.24 };
  const rodSpan = 3.34;
  const bracketXs = [xc - 1.38, xc, xc + 1.38];
  for (const rodDef of [outerRod, innerRod]) {
    const radius = rodDef === outerRod ? 0.024 : 0.02;
    const rod = cylinder(radius, radius, rodSpan, whiteMat, 18);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(xc, rodDef.y, rodDef.z);
    g.add(rod);
    for (const sx of [-1, 1]) {
      const finial = sphere(0.05, whiteMat, 18, 12);
      finial.position.set(xc + sx * (rodSpan / 2 + 0.01), rodDef.y, rodDef.z);
      g.add(finial);
    }
    for (const bx of bracketXs) {
      const armLen = rodDef.z - innerZ + 0.03;
      const arm = cylinder(0.016, 0.016, armLen, whiteMat, 12);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(bx, rodDef.y, innerZ + armLen / 2 - 0.015);
      g.add(arm);
    }
  }
  for (const bx of bracketXs) {
    const plate = roundedBox(0.075, 0.22, 0.028, 0.012, whiteMat, 4);
    plate.position.set(bx, (outerRod.y + innerRod.y) / 2, innerZ + 0.014);
    g.add(plate);
  }

  const drapeMat = new THREE.MeshStandardMaterial({ color: 0x767a82, roughness: 1, side: THREE.DoubleSide });
  const sheerMat = new THREE.MeshStandardMaterial({ color: 0xf8f6f1, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  // Short curtains: they end just below the sill instead of running to the floor.
  const drapeTop = outerRod.y - 0.045;
  const drapeH = drapeTop - 1.22;
  const drapeY = drapeTop - drapeH / 2;
  const sheerTop = innerRod.y - 0.035;
  const sheerH = sheerTop - 1.30;
  const sheerY = sheerTop - sheerH / 2;
  const curtains = [];
  const ringGeo = new THREE.TorusGeometry(0.05, 0.011, 8, 18);
  for (const sx of [-1, 1]) {
    const dCenterX = xc + sx * 1.03;
    const d = createCurtain({ width: 0.56, height: drapeH, pleats: 4, depth: 0.034, material: drapeMat });
    d.position.set(dCenterX, drapeY, outerRod.z);
    const shCenterX = xc + sx * 0.78;
    const sh = createCurtain({ width: 0.28, height: sheerH, pleats: 2, depth: 0.018, material: sheerMat, renderOrder: 2 });
    sh.position.set(shCenterX, sheerY, innerRod.z);
    sh.castShadow = false;
    g.add(d, sh);
    curtains.push(d, sh);
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(ringGeo, whiteMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(dCenterX + (i - 2) * (0.56 / 4.6), outerRod.y - 0.028, outerRod.z);
      g.add(ring);
    }
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(ringGeo, whiteMat);
      ring.rotation.y = Math.PI / 2;
      ring.scale.setScalar(0.82);
      ring.position.set(shCenterX + (i - 1) * (0.28 / 2.8), innerRod.y - 0.026, innerRod.z);
      g.add(ring);
    }
  }
  curtainMeshes.push(...curtains);
  applyShadows(g, true, true);
  for (const m of curtains) {
    if (m.material === sheerMat) { m.castShadow = false; m.receiveShadow = false; }
  }
  skyA.castShadow = false; skyA.receiveShadow = false;
  skyB.castShadow = false; skyB.receiveShadow = false;
  glass.castShadow = false; glass.receiveShadow = false;
  rain.castShadow = false; rain.receiveShadow = false;
  g.userData.sky = { a: skyA, b: skyB, matA: skyMatA, matB: skyMatB };
  g.userData.rain = { mesh: rain, mat: rainMat, update: updateRain };
  return g;
}

function createShelfBook({ w, h, d, color, accent = null }) {
  const g = new THREE.Group();
  const cover = roundedBox(w, h, d, Math.min(0.016, w * 0.3), standard(color, { roughness: 0.74 }), 3);
  cover.position.y = h / 2;
  g.add(cover);
  if (h > 0.08) {
    const pages = box(Math.max(0.014, w - 0.014), 0.012, d - 0.022, standard(0xf1eadf, { roughness: 0.9 }));
    pages.position.set(0, h - 0.001, 0.004);
    pages.castShadow = false;
    g.add(pages);
  }
  if (accent) {
    const band = box(w * 0.2, h > 0.08 ? 0.032 : 0.012, 0.005, standard(accent, { roughness: 0.6 }));
    band.position.set(w * 0.16, h * (h > 0.08 ? 0.72 : 0.5), d / 2 + 0.001);
    band.castShadow = false;
    g.add(band);
  }
  return g;
}

function createWallShelf() {
  const g = new THREE.Group();
  g.name = 'wallShelf';
  const cx = 3.38;
  const shelfY = 3.06;
  const boardW = 1.22;
  const boardD = 0.25;
  const boardT = 0.055;
  const woodMat = standard(0xc9a37f, { roughness: 0.6 });
  const edgeMat = standard(0xb68d68, { roughness: 0.66 });
  const whiteMat = standard(0xf7f4ef, { roughness: 0.5 });
  const zBack = ROOM.back;
  const zCenter = zBack + boardD / 2;

  const board = roundedBox(boardW, boardT, boardD, 0.018, woodMat, 4);
  board.position.set(cx, shelfY, zCenter);
  g.add(board);
  const lip = roundedBox(boardW, 0.045, 0.02, 0.008, edgeMat, 3);
  lip.position.set(cx, shelfY + 0.046, zBack + 0.012);
  g.add(lip);
  for (const bx of [cx - 0.42, cx + 0.42]) {
    const plate = roundedBox(0.045, 0.17, 0.022, 0.01, whiteMat, 3);
    plate.position.set(bx, shelfY - 0.105, zBack + 0.012);
    g.add(plate);
    const arm = roundedBox(0.045, 0.032, boardD - 0.05, 0.01, whiteMat, 3);
    arm.position.set(bx, shelfY - boardT / 2 - 0.016, zCenter - 0.008);
    g.add(arm);
  }

  const topY = shelfY + boardT / 2;
  const bookZ = zBack + 0.125;
  const specs = [
    { w: 0.052, h: 0.34, d: 0.17, color: 0x5c6f82, accent: 0xe6d7bd },
    { w: 0.040, h: 0.29, d: 0.16, color: 0xd6c8b4, accent: 0x9b6b58 },
    { w: 0.060, h: 0.36, d: 0.17, color: 0x9b6b58, accent: 0xf0e4d1 },
    { w: 0.044, h: 0.31, d: 0.16, color: 0x6e8478, accent: 0xe6d7bd },
    { w: 0.050, h: 0.33, d: 0.17, color: 0x8c7b6b, accent: null },
    { w: 0.038, h: 0.27, d: 0.15, color: 0xe3d8c8, accent: 0x4c5a6c },
    { w: 0.056, h: 0.35, d: 0.17, color: 0x4c5a6c, accent: 0xd9c59f },
    { w: 0.045, h: 0.30, d: 0.16, color: 0xb07d5f, accent: 0xf0e4d1 },
    { w: 0.048, h: 0.32, d: 0.16, color: 0x7c8a95, accent: 0xe6d7bd },
  ];
  let x = cx - boardW / 2 + 0.085;
  for (const b of specs) {
    const book = createShelfBook(b);
    book.position.set(x + b.w / 2, topY, bookZ);
    g.add(book);
    x += b.w + 0.009;
  }

  // A small horizontal stack beside the row.
  const flatSpecs = [
    { w: 0.31, h: 0.05, d: 0.18, color: 0x6e8478, accent: 0xe9dfcd },
    { w: 0.26, h: 0.044, d: 0.16, color: 0xd4c4ad, accent: 0x9b6b58 },
  ];
  let flatY = topY;
  flatSpecs.forEach((b, i) => {
    const book = createShelfBook(b);
    book.position.set(cx + 0.28, flatY, bookZ + 0.006);
    book.rotation.y = i === 0 ? 0.06 : -0.08;
    g.add(book);
    flatY += b.h + 0.002;
  });
  return g;
}

export function createRoom() {
  const group = new THREE.Group();
  group.name = 'room';
  const curtainMeshes = [];
  const T = ROOM.wallThickness;
  const H = ROOM.height;
  const W = ROOM.window;
  const wallZ = ROOM.back - T / 2;
  const fw = ROOM.right + T - ROOM.left;
  const fd = ROOM.front - (ROOM.back - T);
  const fcx = (ROOM.right + T + ROOM.left) / 2;
  const fcz = (ROOM.front + ROOM.back - T) / 2;
  const woodMat = new THREE.MeshStandardMaterial({ map: createWoodTexture(), roughness: 0.72 });
  const edgeMat = standard(COLORS.floorEdge, { roughness: 0.82 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(fw, ROOM.floorThickness, fd), [edgeMat, edgeMat, woodMat, edgeMat, edgeMat, edgeMat]);
  floor.position.set(fcx, -ROOM.floorThickness / 2, fcz);
  floor.receiveShadow = true;
  group.add(floor);
  const plinth = box(fw + 0.04, 0.06, fd + 0.04, standard(0x4f382b, { roughness: 0.85 }));
  plinth.position.set(fcx, -ROOM.floorThickness - 0.03, fcz);
  group.add(plinth);

  // Walls: gray wallpaper back wall (right end runs behind the right wall)
  // and right wall, left side open to the camera for a cutaway read.
  const wallTex = createWallpaperTexture();
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, color: 0xffffff, roughness: 0.96, metalness: 0 });
  const backStart = ROOM.left;
  const backEnd = ROOM.right + T;
  const backLen = backEnd - backStart;
  const backCX = (backStart + backEnd) / 2;
  const xc = (W.x0 + W.x1) / 2;
  const winW = W.x1 - W.x0;

  const backLeftLen = W.x0 - backStart;
  const backLeft = box(backLeftLen, H, T, wallMat);
  backLeft.position.set(backStart + backLeftLen / 2, H / 2, wallZ);

  const backRightLen = backEnd - W.x1;
  const backRight = box(backRightLen, H, T, wallMat);
  backRight.position.set(W.x1 + backRightLen / 2, H / 2, wallZ);

  const backUnder = box(winW, W.y0, T, wallMat);
  backUnder.position.set(xc, W.y0 / 2, wallZ);

  const backOver = box(winW, H - W.y1, T, wallMat);
  backOver.position.set(xc, (H + W.y1) / 2, wallZ);
  group.add(backLeft, backRight, backUnder, backOver);

  const rightLen = ROOM.front - ROOM.back;
  const rightCX = ROOM.right + T / 2;
  const rightCZ = (ROOM.front + ROOM.back) / 2;
  const rightWall = box(T, H, rightLen, wallMat);
  rightWall.position.set(rightCX, H / 2, rightCZ);
  group.add(rightWall);

  // Soft cutaway caps along the top of both walls.
  const capMat = standard(COLORS.trim, { roughness: 0.7 });
  const backCap = box(backLen + 0.04, 0.055, T + 0.04, capMat);
  backCap.position.set(backCX, H + 0.0275, wallZ);
  const rightCapStart = ROOM.back + 0.02;
  const rightCapEnd = ROOM.front + 0.02;
  const rightCap = box(T + 0.04, 0.055, rightCapEnd - rightCapStart, capMat);
  rightCap.position.set(rightCX, H + 0.0275, (rightCapStart + rightCapEnd) / 2);
  group.add(backCap, rightCap);

  // Window, curtains, baseboards, gallery, rug and the wall shelf above the PC.
  const windowGroup = createBackWindow(curtainMeshes);
  group.add(windowGroup);
  group.add(createBaseboards());
  const gallery = createGallery();
  group.add(gallery);
  const rug = createRug();
  group.add(rug);
  group.add(createWallShelf());

  applyShadows(group, true, true);
  floor.castShadow = false;
  plinth.castShadow = false;
  backCap.castShadow = false;
  rightCap.castShadow = false;
  floor.name = 'floor';
  windowGroup.traverse((o) => {
    if (o.name === 'windowSky' || o.name === 'windowGlass' || o.name === 'windowRain') {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  const skyHandle = windowGroup.userData.sky;
  const rainHandle = windowGroup.userData.rain;

  return {
    group,
    floor,
    window: windowGroup,
    sky: skyHandle,
    rain: rainHandle,
    update(time) {
      updateCurtains(curtainMeshes, time);
      rainHandle.update(time);
    },
  };
}
