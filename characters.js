import * as THREE from 'three';
import {
  DESK, CHAIR, CAT_HOME, KEYBOARD, MUG, MUG_HOME,
  roundedBox, box, sphere, cylinder, limbMesh, setSegmentBetween,
  standard, applyShadows, smoothstep, clamp, wrapTime,
} from './utils.js';

/* ------------------------------------------------------------------ */
/*  Timing & body constants                                            */
/* ------------------------------------------------------------------ */

const PERIOD = 13.2;
const OM = (Math.PI * 2) / PERIOD; // base angular frequency for loop-safe typing motion
const T_REACH = 3.6;
const T_REACH_END = 4.45;
const T_LIFT = 4.65;
const T_SIP = 5.75;
const T_SIP_END = 6.65;
const T_HOME = 7.75;
const T_RELEASE_END = 8.35;

const CX = CHAIR.x;
const CZ = CHAIR.z;
// The torso sits a little forward of the seat centre, close enough for the
// hands to reach the keyboard on the deeper corner desk.
const TORSO_Z = CZ - 0.17;
const HIP_Z = TORSO_Z - 0.03;
const KNEE_Z = TORSO_Z - 0.445;
const ANKLE_Z = TORSO_Z - 0.53;
const SHOE_Z = TORSO_Z - 0.575;
const TORSO_BASE = new THREE.Vector3(CX, 1.3, TORSO_Z);
const SHOULDER_L = new THREE.Vector3(-0.375, 0.62, -0.02);
const SHOULDER_R = new THREE.Vector3(0.375, 0.62, -0.02);
const L1 = 0.38;
const L2 = 0.39;
const HAND_EXT = 0.062;

const BASE_POSE = { pitch: -0.12, yaw: 0, roll: 0 };
const REACH_POSE = { pitch: -0.23, yaw: -0.1, roll: -0.17 };
const SIP_POSE = { pitch: -0.045, yaw: 0.02, roll: 0.015 };
const MOUTH_LOCAL = new THREE.Vector3(0, -0.095, -0.326);

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _elbow1 = new THREE.Vector3();
const _wrist1 = new THREE.Vector3();
const _elbow2 = new THREE.Vector3();
const _wrist2 = new THREE.Vector3();
const _forearm = new THREE.Vector3();
const _hand = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3(0, 0, 1);

const IDENTITY_Q = new THREE.Quaternion();
const _sipQ = new THREE.Quaternion();
const _sipRoot = new THREE.Vector3();
const _rimWorld = new THREE.Vector3();
const _gripWorld = new THREE.Vector3();
const _mouthWorld = new THREE.Vector3();
const _typeL = new THREE.Vector3();
const _typeR = new THREE.Vector3();
const _targetR = new THREE.Vector3();
const POLE_LEFT = new THREE.Vector3(-0.55, -0.55, 0.5).normalize();
const POLE_RIGHT = new THREE.Vector3(0.55, -0.55, 0.5).normalize();
const _poleL = POLE_LEFT.clone();
const _poleRBase = POLE_RIGHT.clone();
const _poleRCoffee = new THREE.Vector3(0.62, -0.72, 0.25).normalize();
const _tmpColor = new THREE.Color();

/* ------------------------------------------------------------------ */
/*  Two-bone arm IK (two passes so the palm lands on its target)       */
/* ------------------------------------------------------------------ */

function solveTwoBone(shoulder, target, poleDir, l1, l2, outElbow, outWrist) {
  _dir.subVectors(target, shoulder);
  let d = _dir.length();
  if (d < 1e-6) {
    _dir.set(0, -1, 0);
    d = 1e-6;
  } else {
    _dir.divideScalar(d);
  }
  d = clamp(d, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004);

  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));

  _pole.copy(poleDir).addScaledVector(_dir, -poleDir.dot(_dir));
  if (_pole.lengthSq() < 1e-6) _pole.set(0, -1, 0);
  _pole.normalize();

  outElbow.copy(shoulder).addScaledVector(_dir, a).addScaledVector(_pole, h);
  outWrist.copy(shoulder).addScaledVector(_dir, d);
}

function solveArmToHand(shoulder, handTarget, poleDir, outElbow, outWrist, outHand) {
  // First pass: direction the forearm would like to take to reach the palm.
  _v4.copy(handTarget);
  solveTwoBone(shoulder, _v4, poleDir, L1, L2, outElbow, outWrist);
  _forearm.subVectors(outWrist, outElbow);
  if (_forearm.lengthSq() < 1e-6) _forearm.set(0, 0, -1);
  _forearm.normalize();
  // Step the wrist back by the hand length, then solve the real arm.
  _v4.copy(handTarget).addScaledVector(_forearm, -HAND_EXT);
  solveTwoBone(shoulder, _v4, poleDir, L1, L2, outElbow, outWrist);
  _forearm.subVectors(outWrist, outElbow);
  if (_forearm.lengthSq() < 1e-6) _forearm.set(0, 0, -1);
  _forearm.normalize();
  outHand.copy(outWrist).addScaledVector(_forearm, HAND_EXT);
}

/* ------------------------------------------------------------------ */
/*  Character rig                                                      */
/* ------------------------------------------------------------------ */

function buildCharacter() {
  const root = new THREE.Group();
  root.name = 'character';

  const hoodie = standard(0xe2a84e, { roughness: 0.84 });
  const hoodieDark = standard(0xca903e, { roughness: 0.86 });
  const pantsMat = standard(0x3f4d64, { roughness: 0.86 });
  const skin = standard(0xf3c9a4, { roughness: 0.66 });
  const noseMat = standard(0xe7b08e, { roughness: 0.66 });
  const hairMat = standard(0x33231c, { roughness: 0.72 });
  const hairHi = standard(0x453026, { roughness: 0.78 });
  const browMat = standard(0x2e1f19, { roughness: 0.82 });
  const eyeMat = standard(0x4c8f66, { roughness: 0.28 });
  const pupilMat = standard(0x17231b, { roughness: 0.22 });
  const shoeMat = standard(0xf1ece4, { roughness: 0.6 });
  const soleMat = standard(0xd6cdc0, { roughness: 0.8 });
  const lensMat = standard(0x2b2c34, { roughness: 0.36, metalness: 0.3 });
  const lipMat = standard(0xb9836c, { roughness: 0.7 });
  const whiteMat = standard(0xfbf7f0, { roughness: 0.55 });

  /* ----- Torso ----- */
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'torsoPivot';
  torsoPivot.position.copy(TORSO_BASE);
  root.add(torsoPivot);

  const torso = roundedBox(0.64, 0.7, 0.44, 0.2, hoodie, 6);
  torso.position.set(0, 0.36, 0);
  torsoPivot.add(torso);

  // Kangaroo pocket on the front.
  const pocket = roundedBox(0.3, 0.15, 0.03, 0.05, hoodieDark, 4);
  pocket.position.set(0, 0.24, -0.222);
  torsoPivot.add(pocket);

  // Hoodie strings.
  for (const sx of [-1, 1]) {
    const string = cylinder(0.012, 0.012, 0.19, whiteMat, 8);
    string.position.set(sx * 0.062, 0.585, -0.213);
    string.rotation.x = 0.08;
    torsoPivot.add(string);
    const tip = sphere(0.02, whiteMat, 10, 8);
    tip.position.set(sx * 0.062, 0.487, -0.222);
    torsoPivot.add(tip);
  }

  // Hood resting on the back + rolled collar around the neck.
  const hoodBack = roundedBox(0.47, 0.23, 0.17, 0.085, hoodieDark, 5);
  hoodBack.position.set(0, 0.605, 0.165);
  torsoPivot.add(hoodBack);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.056, 12, 30), hoodieDark);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.708, 0.015);
  torsoPivot.add(collar);

  // Shoulder caps stay attached to the torso.
  for (const sx of [-1, 1]) {
    const cap = sphere(0.108, hoodie, 18, 14);
    cap.scale.set(1.02, 0.95, 0.98);
    cap.position.set(sx * 0.325, 0.605, 0.0);
    torsoPivot.add(cap);
  }

  // Neck.
  const neck = cylinder(0.092, 0.1, 0.17, skin, 20);
  neck.position.set(0, 0.745, 0);
  torsoPivot.add(neck);

  /* ----- Head ----- */
  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(0, 0.8, 0);
  torsoPivot.add(headPivot);

  const head = new THREE.Group();
  head.position.set(0, 0.205, -0.01);
  headPivot.add(head);

  const face = sphere(0.34, skin, 32, 24);
  face.scale.set(1, 0.96, 0.95);
  head.add(face);

  // Short cropped men's haircut: close at the back and sides, soft swept top.
  const hair = sphere(0.345, hairMat, 32, 24);
  hair.scale.set(1.02, 0.9, 1.0);
  hair.position.set(0, 0.095, 0.065);
  head.add(hair);

  const backHair = sphere(0.32, hairMat, 28, 20);
  backHair.scale.set(1.0, 0.9, 0.72);
  backHair.position.set(0, -0.01, 0.145);
  head.add(backHair);

  // Swept top volume.
  const quiff = sphere(0.19, hairHi, 24, 16);
  quiff.scale.set(1.18, 0.56, 0.9);
  quiff.position.set(-0.045, 0.335, -0.075);
  quiff.rotation.z = -0.16;
  quiff.rotation.x = 0.12;
  head.add(quiff);
  const sweep = sphere(0.14, hairMat, 20, 14);
  sweep.scale.set(1.0, 0.52, 0.8);
  sweep.position.set(0.115, 0.3, -0.105);
  sweep.rotation.z = 0.28;
  head.add(sweep);

  // Short sideburns and ears.
  for (const sx of [-1, 1]) {
    const sideburn = roundedBox(0.045, 0.125, 0.07, 0.02, hairMat, 4);
    sideburn.position.set(sx * 0.326, 0.008, -0.088);
    sideburn.rotation.y = sx * 0.3;
    head.add(sideburn);

    const ear = sphere(0.07, skin, 16, 12);
    ear.scale.set(0.62, 0.95, 0.85);
    ear.position.set(sx * 0.34, -0.015, -0.005);
    head.add(ear);
  }

  // Green eyes with dark pupils, highlights and glasses.
  for (const sx of [-1, 1]) {
    const eye = sphere(0.041, eyeMat, 18, 14);
    eye.scale.set(0.78, 1.12, 0.42);
    eye.position.set(sx * 0.12, 0.03, -0.303);
    head.add(eye);

    const pupil = sphere(0.022, pupilMat, 14, 10);
    pupil.scale.set(0.8, 1.2, 0.4);
    pupil.position.set(sx * 0.12, 0.03, -0.314);
    head.add(pupil);

    const glint = sphere(0.011, whiteMat, 10, 8);
    glint.position.set(sx * 0.12 - 0.012, 0.048, -0.322);
    head.add(glint);

    // Thicker, straighter brows.
    const brow = roundedBox(0.115, 0.024, 0.03, 0.011, browMat, 3);
    brow.position.set(sx * 0.12, 0.136, -0.293);
    brow.rotation.z = sx * -0.1;
    brow.rotation.y = sx * -0.08;
    head.add(brow);

    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.011, 8, 26), lensMat);
    frame.position.set(sx * 0.12, 0.03, -0.322);
    head.add(frame);

    const temple = box(0.012, 0.014, 0.235, lensMat);
    temple.position.set(sx * 0.201, 0.032, -0.195);
    head.add(temple);
  }
  const bridge = box(0.065, 0.013, 0.012, lensMat);
  bridge.position.set(0, 0.036, -0.322);
  head.add(bridge);

  // Clean-shaven face: nose and a calm, natural mouth.
  const nose = sphere(0.03, noseMat, 14, 10);
  nose.scale.set(1, 0.95, 1);
  nose.position.set(0, -0.025, -0.322);
  head.add(nose);
  const mouth = sphere(0.052, lipMat, 16, 10);
  mouth.scale.set(1, 0.28, 0.22);
  mouth.position.set(0, -0.1, -0.309);
  head.add(mouth);

  /* ----- Arms, hands, cuffs (updated in world space by IK) ----- */
  const upperL = limbMesh(0.09, hoodie);
  const lowerL = limbMesh(0.083, hoodie);
  const upperR = limbMesh(0.09, hoodie);
  const lowerR = limbMesh(0.083, hoodie);
  const cuffL = limbMesh(0.088, hoodieDark);
  const cuffR = limbMesh(0.088, hoodieDark);
  const handL = sphere(0.08, skin, 22, 16);
  const handR = sphere(0.08, skin, 22, 16);
  handL.scale.set(1, 0.86, 1.06);
  handR.scale.set(1, 0.86, 1.06);
  root.add(upperL, lowerL, upperR, lowerR, cuffL, cuffR, handL, handR);

  /* ----- Seated legs ----- */
  const pelvis = roundedBox(0.5, 0.24, 0.36, 0.11, pantsMat, 5);
  pelvis.position.set(CX, 1.3, TORSO_Z);
  root.add(pelvis);

  for (const sx of [-1, 1]) {
    const x = CX + sx * 0.165;
    const hip = new THREE.Vector3(x, 1.3, HIP_Z);
    const knee = new THREE.Vector3(x, 1.285, KNEE_Z);
    const ankle = new THREE.Vector3(x, 0.155, ANKLE_Z);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.125, Math.max(0.02, hip.distanceTo(knee) - 0.25), 6, 16),
      pantsMat
    );
    thigh.position.addVectors(hip, knee).multiplyScalar(0.5);
    thigh.quaternion.setFromUnitVectors(_up, _v1.subVectors(knee, hip).normalize());
    root.add(thigh);

    const shin = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.105, Math.max(0.02, knee.distanceTo(ankle) - 0.21), 6, 16),
      pantsMat
    );
    shin.position.addVectors(knee, ankle).multiplyScalar(0.5);
    shin.quaternion.setFromUnitVectors(_up, _v1.subVectors(ankle, knee).normalize());
    root.add(shin);

    const kneeCap = sphere(0.125, pantsMat, 18, 14);
    kneeCap.position.copy(knee);
    root.add(kneeCap);

    // Shoes stand on the wooden floor (the rug deliberately lives elsewhere).
    const sole = roundedBox(0.22, 0.035, 0.39, 0.028, soleMat, 4);
    sole.position.set(x, 0.0175, SHOE_Z);
    root.add(sole);

    const shoe = roundedBox(0.2, 0.12, 0.36, 0.06, shoeMat, 5);
    shoe.position.set(x, 0.035 + 0.06, SHOE_Z);
    root.add(shoe);
  }

  applyShadows(root, true, true);
  return {
    root, torsoPivot, headPivot, head,
    upperL, lowerL, upperR, lowerR, cuffL, cuffR, handL, handR,
  };
}

/* ------------------------------------------------------------------ */
/*  Timeline helpers                                                   */
/* ------------------------------------------------------------------ */

function timeline(t) {
  let wReach = 0;
  let wSip = 0;
  let mugU = 0;

  if (t < T_REACH) {
    // typing
  } else if (t < T_REACH_END) {
    wReach = smoothstep(T_REACH, T_REACH_END, t);
  } else if (t < T_LIFT) {
    wReach = 1;
  } else if (t < T_SIP) {
    const s = smoothstep(T_LIFT, T_SIP, t);
    wReach = 1 - s;
    wSip = s;
    mugU = s;
  } else if (t < T_SIP_END) {
    wSip = 1;
    mugU = 1;
  } else if (t < T_HOME) {
    const s = smoothstep(T_SIP_END, T_HOME, t);
    wSip = 1 - s;
    wReach = s;
    mugU = 1 - s;
  } else if (t < T_RELEASE_END) {
    wReach = 1 - smoothstep(T_HOME, T_RELEASE_END, t);
  }

  return { wReach, wSip, mugU, hold: clamp(wReach + wSip, 0, 1) };
}

/* ------------------------------------------------------------------ */
/*  Typing motion                                                      */
/* ------------------------------------------------------------------ */

function typingTargets(time, hold, outL, outR) {
  // All frequencies are integer multiples of OM, so the loop wraps seamlessly.
  const energyL = 1 - 0.72 * hold;
  const energyR = 1 - hold;

  const tapLa = Math.pow(0.5 + 0.5 * Math.sin(time * OM * 27 + 0.9 * Math.sin(time * OM * 4)), 5);
  const tapLb = Math.pow(0.5 + 0.5 * Math.sin(time * OM * 21 + 2.1 + 0.7 * Math.sin(time * OM * 3)), 5);
  const tapRa = Math.pow(0.5 + 0.5 * Math.sin(time * OM * 29 + 1.4 + 0.8 * Math.sin(time * OM * 4)), 5);
  const tapRb = Math.pow(0.5 + 0.5 * Math.sin(time * OM * 23 + 0.4 + 0.9 * Math.sin(time * OM * 3)), 5);

  const tapL = (tapLa * 0.62 + tapLb * 0.38) * 0.03 * energyL;
  const tapR = (tapRa * 0.6 + tapRb * 0.4) * 0.03 * energyR;

  const idleLift = hold * 0.035 * (0.5 + 0.5 * Math.sin(time * 1.1));

  outL.set(
    KEYBOARD.x - 0.24 + Math.sin(time * OM * 4) * 0.02 * energyL + Math.sin(time * 0.6) * 0.01 * hold,
    1.7 + tapL + idleLift,
    KEYBOARD.z + 0.006 + Math.sin(time * OM * 5 + 0.5) * 0.011 * energyL
  );

  outR.set(
    KEYBOARD.x + 0.20 + Math.sin(time * OM * 3 + 1.1) * 0.018 * energyR,
    1.7 + tapR,
    KEYBOARD.z + 0.026 + Math.cos(time * OM * 4 + 0.2) * 0.011 * energyR
  );
}

/* ------------------------------------------------------------------ */
/*  Cat                                                                */
/* ------------------------------------------------------------------ */

function buildCat() {
  const group = new THREE.Group();
  group.name = 'cat';
  group.position.set(CAT_HOME.x, DESK.topY + 0.0015, CAT_HOME.z);
  group.rotation.y = CAT_HOME.yaw;

  const cream = standard(0xf3e2cb, { roughness: 0.92 });
  const white = standard(0xfbf3e8, { roughness: 0.9 });
  const ginger = standard(0xd99758, { roughness: 0.9 });
  const gingerDark = standard(0xc8864a, { roughness: 0.9 });
  const pink = standard(0xe9a6a3, { roughness: 0.8 });
  const dark = standard(0x2c2526, { roughness: 0.28 });
  const nosePink = standard(0xe58f96, { roughness: 0.5 });
  const whiskerMat = standard(0x7b6758, { roughness: 0.75 });

  // Haunches and chest.
  const haunch = sphere(0.195, cream, 26, 18);
  haunch.scale.set(1.0, 0.92, 1.12);
  haunch.position.set(0, 0.186, -0.02);
  group.add(haunch);

  const chest = sphere(0.155, cream, 24, 18);
  chest.scale.set(0.9, 1.15, 0.86);
  chest.position.set(0, 0.3, 0.085);
  group.add(chest);

  const bib = sphere(0.115, white, 20, 16);
  bib.scale.set(0.9, 1.12, 0.6);
  bib.position.set(0, 0.285, 0.175);
  group.add(bib);

  // Ginger calico saddle patch on the back, kept inside the body silhouette.
  const patch = sphere(0.16, ginger, 22, 16);
  patch.scale.set(1.0, 0.58, 0.95);
  patch.position.set(-0.025, 0.315, -0.045);
  group.add(patch);

  // Front legs and paws.
  for (const sx of [-1, 1]) {
    const x = sx * 0.07;
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.043, 0.18, 5, 12), cream);
    leg.position.set(x, 0.155, 0.16);
    leg.rotation.x = -0.12;
    group.add(leg);

    const paw = sphere(0.056, white, 18, 12);
    paw.scale.set(1.0, 0.72, 1.25);
    paw.position.set(x, 0.04, 0.19);
    group.add(paw);
  }

  // Head pivot (so the whole head can tilt gently).
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.44, 0.11);
  group.add(headPivot);

  const head = new THREE.Group();
  head.position.set(0, 0.06, 0.03);
  headPivot.add(head);

  const skull = sphere(0.19, cream, 28, 20);
  skull.scale.set(1.05, 0.95, 0.95);
  head.add(skull);

  // Ears: left one ginger (calico), right one cream, both with pink inner ears.
  const earGeo = new THREE.ConeGeometry(0.068, 0.135, 18);
  const innerEarGeo = new THREE.ConeGeometry(0.04, 0.085, 14);

  const earLeft = new THREE.Mesh(earGeo, ginger);
  earLeft.position.set(-0.11, 0.185, -0.01);
  earLeft.rotation.z = 0.22;
  head.add(earLeft);
  const innerLeft = new THREE.Mesh(innerEarGeo, pink);
  innerLeft.position.set(-0.109, 0.185, 0.026);
  innerLeft.rotation.z = 0.22;
  head.add(innerLeft);

  const earRight = new THREE.Mesh(earGeo, cream);
  earRight.position.set(0.11, 0.185, -0.01);
  earRight.rotation.z = -0.22;
  head.add(earRight);
  const innerRight = new THREE.Mesh(innerEarGeo, pink);
  innerRight.position.set(0.109, 0.185, 0.026);
  innerRight.rotation.z = -0.22;
  head.add(innerRight);

  // Ginger spot around the left ear base.
  const headPatch = sphere(0.07, ginger, 16, 12);
  headPatch.scale.set(1.0, 0.58, 0.9);
  headPatch.position.set(-0.08, 0.145, 0.052);
  head.add(headPatch);

  // Muzzle lobes, nose, eyes.
  for (const sx of [-1, 1]) {
    const muzzle = sphere(0.052, white, 18, 14);
    muzzle.scale.set(1.0, 0.72, 0.62);
    muzzle.position.set(sx * 0.042, -0.03, 0.166);
    head.add(muzzle);

    const eye = sphere(0.03, dark, 18, 14);
    eye.scale.set(1.0, 1.18, 0.5);
    eye.position.set(sx * 0.076, 0.028, 0.166);
    head.add(eye);

    const glint = sphere(0.0095, white, 10, 8);
    glint.position.set(sx * 0.076 - 0.009, 0.041, 0.181);
    head.add(glint);

    // Whiskers.
    for (let k = 0; k < 2; k++) {
      const whisker = box(0.105, 0.005, 0.005, whiskerMat);
      whisker.position.set(sx * 0.155, -0.026 - k * 0.022, 0.135);
      whisker.rotation.z = -sx * (k === 0 ? 0.1 : -0.06);
      head.add(whisker);
    }
  }

  const nose = sphere(0.022, nosePink, 16, 12);
  nose.scale.set(1.25, 0.8, 0.72);
  nose.position.set(0, 0.0, 0.2);
  head.add(nose);

  // Collar (small terracotta band with a golden bell).
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 8, 24), standard(0xd97757, { roughness: 0.6 }));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.01, 0.04);
  collar.scale.set(1.0, 0.9, 1.0);
  headPivot.add(collar);
  const bell = sphere(0.03, standard(0xe0b45a, { roughness: 0.24, metalness: 0.75 }), 16, 12);
  bell.position.set(0, -0.055, 0.165);
  headPivot.add(bell);

  // Tail: curls up on the cat's +X side so it stays readable from the default
  // view, and is rebuilt every frame from an animated curve.
  const tailMat = ginger;
  const tailPoints = [
    new THREE.Vector3(0.03, 0.1, -0.16),
    new THREE.Vector3(0.16, 0.09, -0.28),
    new THREE.Vector3(0.34, 0.14, -0.32),
    new THREE.Vector3(0.48, 0.28, -0.25),
    new THREE.Vector3(0.5, 0.44, -0.11),
  ];
  const tailCurve = new THREE.CatmullRomCurve3(tailPoints, false, 'centripetal', 0.5);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 22, 0.038, 8, false), tailMat);
  group.add(tailMesh);

  const tailTip = sphere(0.043, white, 16, 12);
  tailTip.position.copy(tailPoints[4]);
  group.add(tailTip);

  applyShadows(group, true, true);
  tailMesh.receiveShadow = false;
  return { group, headPivot, earLeft, earRight, tailMesh, tailTip, tailPoints, tailCurve };
}

function updateCat(cat, time) {
  const sway = Math.sin(time * 2.05);
  const sway2 = Math.sin(time * 2.05 - 0.9);
  const pts = cat.tailPoints;
  pts[0].set(0.03, 0.1, -0.16);
  pts[1].set(0.16 + sway * 0.02, 0.09, -0.28);
  pts[2].set(0.34 + sway * 0.07, 0.14 + sway2 * 0.02, -0.32);
  pts[3].set(0.48 + sway * 0.14, 0.28 + sway2 * 0.04, -0.25 + sway2 * 0.03);
  pts[4].set(0.5 + sway * 0.19, 0.44 + Math.sin(time * 1.7) * 0.03, -0.11 + sway2 * 0.065);

  cat.tailMesh.geometry.dispose();
  cat.tailMesh.geometry = new THREE.TubeGeometry(cat.tailCurve, 22, 0.038, 8, false);
  cat.tailTip.position.copy(pts[4]);

  // Gentle curious head tilt and an occasional ear twitch.
  cat.headPivot.rotation.y = Math.sin(time * 0.55) * 0.07;
  cat.headPivot.rotation.z = -0.07 + Math.sin(time * 0.8 + 1.0) * 0.045;
  cat.headPivot.rotation.x = 0.03 + Math.sin(time * 0.9 + 0.4) * 0.025;

  const twitchL = Math.max(0, Math.sin(time * 1.35 + 0.6) - 0.9) * 2.4;
  const twitchR = Math.max(0, Math.sin(time * 1.15 + 2.4) - 0.92) * 2.4;
  cat.earLeft.rotation.z = 0.22 + twitchL;
  cat.earRight.rotation.z = -0.22 - twitchR;
}

/* ------------------------------------------------------------------ */
/*  Factory                                                            */
/* ------------------------------------------------------------------ */

export function createCharacters({ mug }) {
  const group = new THREE.Group();
  group.name = 'characters';

  const rig = buildCharacter();
  group.add(rig.root);

  const cat = buildCat();
  group.add(cat.group);

  const home = mug.userData.home || MUG_HOME;

  function applyArm(shoulderWorld, target, pole, upper, lower, cuff, hand) {
    solveArmToHand(shoulderWorld, target, pole, _elbow1, _wrist2, _hand);
    setSegmentBetween(upper, shoulderWorld, _elbow1);
    setSegmentBetween(lower, _elbow1, _wrist2);

    _forearm.subVectors(_wrist2, _elbow1);
    if (_forearm.lengthSq() < 1e-6) _forearm.set(0, 0, -1);
    _forearm.normalize();

    // Ribbed cuff around the wrist.
    _v1.copy(_wrist2).addScaledVector(_forearm, -0.07);
    _v2.copy(_wrist2).addScaledVector(_forearm, 0.012);
    setSegmentBetween(cuff, _v1, _v2);

    // Palm continues along the forearm.
    hand.position.copy(_hand);
    hand.quaternion.setFromUnitVectors(_forward, _forearm);
  }

  function update(time, dt) {
    const t = wrapTime(time, PERIOD);
    const { wReach, wSip, mugU, hold } = timeline(t);

    /* ---- Torso posture ---- */
    const typingBob = Math.sin(time * OM * 3) * 0.006 + Math.sin(time * OM * 5) * 0.0025;
    const sipBob = Math.sin((t - T_SIP) * 2.2) * 0.006;
    const pitch = BASE_POSE.pitch
      + wReach * (REACH_POSE.pitch - BASE_POSE.pitch)
      + wSip * (SIP_POSE.pitch - BASE_POSE.pitch)
      + typingBob * (1 - hold)
      + sipBob * wSip;
    const yaw = BASE_POSE.yaw
      + wReach * (REACH_POSE.yaw - BASE_POSE.yaw)
      + wSip * (SIP_POSE.yaw - BASE_POSE.yaw);
    const roll = BASE_POSE.roll
      + wReach * (REACH_POSE.roll - BASE_POSE.roll)
      + wSip * (SIP_POSE.roll - BASE_POSE.roll)
      + Math.sin(time * 0.7) * 0.006 * (1 - hold);

    rig.torsoPivot.rotation.set(pitch, yaw, roll);
    rig.torsoPivot.position.y = TORSO_BASE.y + Math.sin(time * OM * 3) * 0.004 * (1 - hold);

    /* ---- Head: typing nods, a glance at the cat, then a sip tilt ---- */
    const glanceWindow = clamp((t - 9.25) / 1.3, 0, 1);
    const glance = Math.pow(Math.sin(Math.PI * glanceWindow), 2) * (1 - hold);
    const sipTilt = wSip * (0.145 + 0.018 * Math.sin((t - T_SIP) * 2.6));
    const sipExtra = wSip * Math.sin((t - T_SIP) * 2.1) * 0.035;

    // The cat now sits on the left return, so the glance turns to the left.
    rig.headPivot.rotation.set(
      0.012 + Math.sin(time * OM * 2) * 0.018 * (1 - hold) + sipTilt,
      -0.44 * glance + Math.sin(time * OM) * 0.022 * (1 - hold) * (1 - glance) - 0.025 * wReach,
      0.055 * glance + 0.03 * Math.sin(time * OM + 0.4) * (1 - hold)
    );

    // Matrices are needed for shoulders and the mouth position.
    rig.torsoPivot.updateMatrixWorld(true);
    rig.headPivot.updateMatrixWorld(true);

    /* ---- Where the mouth currently is ---- */
    _mouthWorld.copy(MOUTH_LOCAL).applyMatrix4(rig.head.matrixWorld);

    /* ---- Sip target for the mug ---- */
    const tilt = MUG.sipTilt + sipExtra;
    _sipQ.setFromEuler(new THREE.Euler(tilt, 0, 0.055));
    _rimWorld.copy(_mouthWorld);
    _rimWorld.z -= 0.032;
    _rimWorld.y += 0.002;
    _v1.set(0, MUG.rimY, 0).applyQuaternion(_sipQ);
    _sipRoot.copy(_rimWorld).sub(_v1);

    /* ---- Mug transform ---- */
    if (mugU <= 0) {
      mug.position.copy(home);
      mug.quaternion.identity();
    } else if (mugU >= 1) {
      mug.position.copy(_sipRoot);
      mug.quaternion.copy(_sipQ);
    } else {
      mug.position.lerpVectors(home, _sipRoot, mugU);
      mug.quaternion.slerpQuaternions(IDENTITY_Q, _sipQ, mugU);
    }
    _gripWorld.copy(MUG.grip).applyQuaternion(mug.quaternion).add(mug.position);

    // Steam only while the mug is near its coaster spot.
    mug.userData.steamAmount = 1 - smoothstep(0.03, 0.28, mugU);

    /* ---- Arm targets ---- */
    typingTargets(time, hold, _typeL, _typeR);

    // Right hand blends from typing to the mug handle and travels with it.
    _targetR.lerpVectors(_typeR, _gripWorld, hold);
    _poleRBase.copy(POLE_RIGHT).lerp(_poleRCoffee, smoothstep(0, 1, hold)).normalize();

    // Shoulder positions follow the leaning torso.
    _v1.copy(SHOULDER_L).applyMatrix4(rig.torsoPivot.matrixWorld);
    applyArm(_v1, _typeL, _poleL, rig.upperL, rig.lowerL, rig.cuffL, rig.handL);

    _v1.copy(SHOULDER_R).applyMatrix4(rig.torsoPivot.matrixWorld);
    applyArm(_v1, _targetR, _poleRBase, rig.upperR, rig.lowerR, rig.cuffR, rig.handR);

    /* ---- Cat ---- */
    updateCat(cat, time);
  }

  return { group, update, rig, cat, mug };
}
