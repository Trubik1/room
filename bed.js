import * as THREE from 'three';
import {
  BED, roundedBox, cylinder, standard, applyShadows,
} from './utils.js';

/* ------------------------------------------------------------------ */
/*  Cozy double bed (along the left side, head against back wall)      */
/* ------------------------------------------------------------------ */

export function createBed() {
  const group = new THREE.Group();
  group.name = 'bed';

  const cx = BED.x;
  const halfW = BED.width / 2;
  const length = BED.footZ - BED.headZ;
  const centerZ = (BED.headZ + BED.footZ) / 2;

  // Warm greige upholstery + light bedding with terracotta / cream accents.
  const baseMat = standard(0x6e6a6c, { roughness: 0.92 });
  const legMat = standard(0x3d3430, { roughness: 0.72 });
  const mattressMat = standard(0xf0ebe4, { roughness: 0.92 });
  const headMat = standard(0x807a7f, { roughness: 0.92 });
  const channelMat = standard(0x8f888d, { roughness: 0.92 });
  const duvetMat = standard(0xd6d0ca, { roughness: 0.95 });
  const foldMat = standard(0xe9e3dc, { roughness: 0.95 });
  const pillowMat = standard(0xf7f2ea, { roughness: 0.92 });
  const accentPillowMat = standard(0xd39a7c, { roughness: 0.9 });
  const creamPillowMat = standard(0xdfb1a3, { roughness: 0.93 });
  const throwMat = standard(0x93a48f, { roughness: 0.96 });
  const stripeMat = standard(0xf0e7d8, { roughness: 0.94 });
  const tasselMat = standard(0xe9dcc8, { roughness: 0.95 });

  /* ---- Short dark wooden feet ---- */
  const legPositions = [
    [cx - halfW + 0.18, BED.headZ + 0.24],
    [cx + halfW - 0.18, BED.headZ + 0.24],
    [cx - halfW + 0.18, BED.footZ - 0.24],
    [cx + halfW - 0.18, BED.footZ - 0.24],
  ];
  for (const [x, z] of legPositions) {
    const leg = cylinder(0.052, 0.062, 0.14, legMat, 18);
    leg.position.set(x, 0.07, z);
    group.add(leg);
  }

  /* ---- Upholstered base ---- */
  const base = roundedBox(BED.width - 0.06, 0.28, length - 0.04, 0.055, baseMat, 5);
  base.position.set(cx, 0.24, centerZ);
  group.add(base);

  /* ---- Headboard with padded vertical channels ---- */
  const headZ = BED.headZ - 0.09;
  const headboard = roundedBox(BED.width + 0.06, 1.58, 0.18, 0.09, headMat, 6);
  headboard.position.set(cx, 0.79, headZ);
  group.add(headboard);

  const channelCount = 5;
  const channelStep = 0.36;
  for (let i = 0; i < channelCount; i++) {
    const channel = roundedBox(0.31, 1.28, 0.08, 0.075, channelMat, 6);
    channel.position.set(
      cx + (i - (channelCount - 1) / 2) * channelStep,
      0.94,
      headZ + 0.1
    );
    group.add(channel);
  }

  /* ---- Mattress ---- */
  const mattressZ = centerZ + 0.01;
  const mattressLen = length - 0.24;
  const mattress = roundedBox(BED.width - 0.16, 0.26, mattressLen, 0.115, mattressMat, 6);
  mattress.position.set(cx, 0.38 + 0.13, mattressZ);
  group.add(mattress);
  const mattressTop = 0.38 + 0.26; // 0.64

  /* ---- Two plump sleeping pillows leaning on the headboard ---- */
  for (const sx of [-1, 1]) {
    const pillow = roundedBox(0.84, 0.18, 0.54, 0.085, pillowMat, 6);
    pillow.position.set(cx + sx * 0.44, mattressTop + 0.175, BED.headZ + 0.5);
    pillow.rotation.x = 0.32;
    pillow.rotation.y = sx * -0.04;
    group.add(pillow);
  }

  /* ---- Layered accent cushions ---- */
  const accent = roundedBox(0.62, 0.46, 0.17, 0.08, accentPillowMat, 6);
  accent.position.set(cx - 0.12, mattressTop + 0.26, BED.headZ + 0.84);
  accent.rotation.x = 0.36;
  accent.rotation.z = -0.06;
  group.add(accent);

  const creamCushion = roundedBox(0.46, 0.38, 0.15, 0.07, creamPillowMat, 6);
  creamCushion.position.set(cx + 0.38, mattressTop + 0.22, BED.headZ + 0.92);
  creamCushion.rotation.x = 0.42;
  creamCushion.rotation.z = 0.09;
  group.add(creamCushion);

  /* ---- Duvet: top, folded hem, side and foot drapes ---- */
  const duvetLen = 2.36;
  const duvetZ = BED.footZ - 0.1 - duvetLen / 2;
  const duvetW = BED.width - 0.08;
  const duvetH = 0.13;
  const duvetTopY = 0.765;

  const duvet = roundedBox(duvetW, duvetH, duvetLen, 0.062, duvetMat, 6);
  duvet.position.set(cx, duvetTopY - duvetH / 2, duvetZ);
  group.add(duvet);

  // Folded-back top hem, sitting slightly above the duvet surface.
  const hem = roundedBox(duvetW + 0.012, 0.08, 0.32, 0.038, foldMat, 5);
  hem.position.set(cx, duvetTopY + 0.024, duvetZ - duvetLen / 2 + 0.17);
  group.add(hem);

  // A soft second fold line gives the bedding a lived-in look.
  const softFold = roundedBox(duvetW - 0.08, 0.045, 0.09, 0.022, foldMat, 4);
  softFold.position.set(cx + 0.03, duvetTopY + 0.014, duvetZ - duvetLen / 2 + 0.42);
  softFold.rotation.y = 0.02;
  softFold.castShadow = false;
  group.add(softFold);

  // Soft drops over both sides of the mattress.
  const sideDropH = 0.52;
  for (const sx of [-1, 1]) {
    const drop = roundedBox(0.06, sideDropH, duvetLen, 0.03, duvetMat, 4);
    drop.position.set(cx + sx * (duvetW / 2 + 0.032), duvetTopY - sideDropH / 2, duvetZ);
    group.add(drop);
  }

  // Drop at the foot of the bed.
  const footDrop = roundedBox(duvetW - 0.02, 0.44, 0.06, 0.03, duvetMat, 4);
  footDrop.position.set(cx, duvetTopY - 0.22, duvetZ + duvetLen / 2 + 0.032);
  group.add(footDrop);

  /* ---- Sage knitted throw with cream stripes and tassels ---- */
  const throwLen = 0.8;
  const throwZ = duvetZ + duvetLen / 2 - 0.46;
  const throwH = 0.05;
  const throwTopY = duvetTopY + throwH;

  const throwTop = roundedBox(duvetW + 0.08, throwH, throwLen, 0.025, throwMat, 5);
  throwTop.position.set(cx, duvetTopY + throwH / 2, throwZ);
  group.add(throwTop);

  // Drapes over both sides; the camera-facing (-X) side is the hero one.
  const sideX = duvetW / 2 + 0.085;
  const sideH = 0.56;
  const sideCenterY = throwTopY - sideH / 2;
  for (const sx of [-1, 1]) {
    const throwSide = roundedBox(0.044, sideH, throwLen, 0.021, throwMat, 4);
    throwSide.position.set(cx + sx * sideX, sideCenterY, throwZ);
    group.add(throwSide);
  }
  const footWrap = roundedBox(duvetW + 0.1, 0.4, 0.046, 0.022, throwMat, 4);
  footWrap.position.set(cx, throwTopY - 0.2, throwZ + throwLen / 2 + 0.028);
  group.add(footWrap);

  for (const dz of [-0.25, 0.25]) {
    const stripeTop = roundedBox(duvetW + 0.084, 0.008, 0.055, 0.004, stripeMat, 3);
    stripeTop.position.set(cx, throwTopY + 0.004, throwZ + dz);
    stripeTop.castShadow = false;
    group.add(stripeTop);

    for (const sx of [-1, 1]) {
      const stripeSide = roundedBox(0.009, 0.055, throwLen - 0.04, 0.004, stripeMat, 3);
      stripeSide.position.set(cx + sx * (sideX + 0.023), sideCenterY, throwZ);
      stripeSide.castShadow = false;
      group.add(stripeSide);
    }
    const stripeFoot = roundedBox(duvetW + 0.1, 0.05, 0.009, 0.004, stripeMat, 3);
    stripeFoot.position.set(cx, throwTopY - 0.2, throwZ + throwLen / 2 + 0.052);
    stripeFoot.castShadow = false;
    group.add(stripeFoot);
  }

  // Chunky tassels along the bottom edge of the visible drape.
  const tasselGeo = new THREE.ConeGeometry(0.027, 0.105, 8);
  const tasselY = throwTopY - sideH - 0.045;
  for (let i = 0; i < 13; i++) {
    const t = (i / 12 - 0.5) * (throwLen - 0.08);
    for (const sx of [-1, 1]) {
      const tassel = new THREE.Mesh(tasselGeo, tasselMat);
      tassel.position.set(cx + sx * (sideX + 0.004), tasselY, throwZ + t);
      tassel.rotation.x = Math.PI;
      tassel.castShadow = false;
      group.add(tassel);
    }
  }

  applyShadows(group, true, true);
  group.userData.mattressTop = mattressTop;
  return { group };
}
