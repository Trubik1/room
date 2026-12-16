import * as THREE from 'three';
import {
  BED, roundedBox, cylinder, standard, applyShadows,
} from './utils.js';

/* ------------------------------------------------------------------ */
/*  Cozy double bed (head against the back wall, right side of room)   */
/* ------------------------------------------------------------------ */

export function createBed() {
  const group = new THREE.Group();
  group.name = 'bed';

  const cx = BED.x;
  const halfW = BED.width / 2;
  const length = BED.footZ - BED.headZ;
  const centerZ = (BED.headZ + BED.footZ) / 2;

  const baseMat = standard(0x6c6b72, { roughness: 0.92 });
  const legMat = standard(0x3d3430, { roughness: 0.72 });
  const mattressMat = standard(0xeeeae6, { roughness: 0.92 });
  const headMat = standard(0x7d7c84, { roughness: 0.92 });
  const channelMat = standard(0x8b8a92, { roughness: 0.92 });
  const duvetMat = standard(0xc9c7ca, { roughness: 0.95 });
  const foldMat = standard(0xdedcde, { roughness: 0.95 });
  const pillowMat = standard(0xf2efec, { roughness: 0.92 });
  const accentPillowMat = standard(0xd7a58c, { roughness: 0.9 });
  const throwMat = standard(0x828890, { roughness: 0.95 });
  const stripeMat = standard(0xe9e5df, { roughness: 0.94 });

  /* ---- Short dark wooden feet ---- */
  const legPositions = [
    [cx - halfW + 0.18, BED.headZ + 0.24],
    [cx + halfW - 0.18, BED.headZ + 0.24],
    [cx - halfW + 0.18, BED.footZ - 0.24],
    [cx + halfW - 0.18, BED.footZ - 0.24],
  ];
  for (const [x, z] of legPositions) {
    const leg = cylinder(0.05, 0.06, 0.14, legMat, 18);
    leg.position.set(x, 0.07, z);
    group.add(leg);
  }

  /* ---- Upholstered base ---- */
  const base = roundedBox(BED.width - 0.06, 0.28, length - 0.04, 0.055, baseMat, 5);
  base.position.set(cx, 0.24, centerZ);
  group.add(base);

  /* ---- Headboard with padded vertical channels ---- */
  const headZ = BED.headZ - 0.09;
  const headboard = roundedBox(BED.width + 0.06, 1.55, 0.18, 0.08, headMat, 6);
  headboard.position.set(cx, 0.775, headZ);
  group.add(headboard);

  const channelCount = 4;
  const channelStep = 0.33;
  for (let i = 0; i < channelCount; i++) {
    const channel = roundedBox(0.29, 1.26, 0.075, 0.07, channelMat, 6);
    channel.position.set(
      cx + (i - (channelCount - 1) / 2) * channelStep,
      0.92,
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
    const pillow = roundedBox(0.84, 0.17, 0.54, 0.08, pillowMat, 6);
    pillow.position.set(cx + sx * 0.48, mattressTop + 0.17, BED.headZ + 0.5);
    pillow.rotation.x = 0.3;
    pillow.rotation.y = sx * -0.035;
    group.add(pillow);
  }

  /* ---- Small terracotta accent cushion in front ---- */
  const accent = roundedBox(0.62, 0.46, 0.17, 0.08, accentPillowMat, 6);
  accent.position.set(cx, mattressTop + 0.25, BED.headZ + 0.84);
  accent.rotation.x = 0.34;
  accent.rotation.z = -0.035;
  group.add(accent);

  /* ---- Duvet: top, folded hem, side and foot drapes ---- */
  const duvetLen = 2.36;
  const duvetZ = BED.footZ - 0.1 - duvetLen / 2; // top spans z = -1.82 .. 0.54
  const duvetW = BED.width - 0.08;
  const duvetH = 0.13;
  const duvetTopY = 0.765;

  const duvet = roundedBox(duvetW, duvetH, duvetLen, 0.062, duvetMat, 6);
  duvet.position.set(cx, duvetTopY - duvetH / 2, duvetZ);
  group.add(duvet);

  // Folded-back top hem, sitting slightly above the duvet surface.
  const hem = roundedBox(duvetW + 0.012, 0.075, 0.3, 0.036, foldMat, 5);
  hem.position.set(cx, duvetTopY + 0.022, duvetZ - duvetLen / 2 + 0.16);
  group.add(hem);

  // Soft drops over both sides of the mattress.
  const sideDropH = 0.5;
  for (const sx of [-1, 1]) {
    const drop = roundedBox(0.06, sideDropH, duvetLen, 0.03, duvetMat, 4);
    drop.position.set(cx + sx * (duvetW / 2 + 0.032), duvetTopY - sideDropH / 2, duvetZ);
    group.add(drop);
  }

  // Drop at the foot of the bed.
  const footDrop = roundedBox(duvetW - 0.02, 0.42, 0.06, 0.03, duvetMat, 4);
  footDrop.position.set(cx, duvetTopY - 0.21, duvetZ + duvetLen / 2 + 0.032);
  group.add(footDrop);

  /* ---- Folded sage throw across the foot ---- */
  const throwLen = 0.7;
  const throwZ = duvetZ + duvetLen / 2 - 0.4;
  const throwH = 0.06;
  const throwTopY = duvetTopY + throwH; // 0.825

  const throwTop = roundedBox(duvetW + 0.06, throwH, throwLen, 0.03, throwMat, 5);
  throwTop.position.set(cx, duvetTopY + throwH / 2, throwZ);
  group.add(throwTop);

  const throwSide = roundedBox(0.045, 0.58, throwLen, 0.022, throwMat, 4);
  throwSide.position.set(cx + duvetW / 2 + 0.086, throwTopY - 0.29, throwZ);
  group.add(throwSide);

  for (const dz of [-0.2, 0.2]) {
    const stripe = roundedBox(duvetW + 0.064, 0.008, 0.045, 0.004, stripeMat, 3);
    stripe.position.set(cx, throwTopY + 0.004, throwZ + dz);
    stripe.castShadow = false;
    group.add(stripe);
  }

  applyShadows(group, true, true);
  group.userData.mattressTop = mattressTop;
  return { group };
}
