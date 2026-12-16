import * as THREE from 'three';
import { createSkyTexture, clamp } from './utils.js';

/* ------------------------------------------------------------------ */
/*  Time-of-day / weather scenarios                                    */
/* ------------------------------------------------------------------ */

const SCENARIOS = {
  day: {
    sky: 'day',
    sun: { color: 0xffdbaf, int: 3.05, pos: [-5.6, 9.2, 5.8] },
    hemi: { sky: 0xfff0de, ground: 0xb1978c, int: 0.7 },
    ambient: { color: 0xfff0e2, int: 0.05 },
    bounce: { color: 0xd4e4ff, int: 0.3 },
    windowFill: { color: 0xffdfb8, int: 2.4 },
    screen: 5.0,
    side: 2.4,
    pc: 2.5,
    bar: 0.55,
    fairy: 0,
    lamp: 0,
    rain: 0,
    exposure: 1.1,
    env: 0.3,
    bg: ['#fbf5ed', '#efe3d7', '#dcc9b9', '#cdb6a5'],
  },
  sunset: {
    sky: 'sunset',
    sun: { color: 0xffa268, int: 2.25, pos: [-7.6, 4.4, 4.2] },
    hemi: { sky: 0xffb38f, ground: 0x5f4e6e, int: 0.5 },
    ambient: { color: 0xffd7bd, int: 0.06 },
    bounce: { color: 0xa79fdf, int: 0.22 },
    windowFill: { color: 0xff9d6a, int: 1.7 },
    screen: 5.0,
    side: 2.4,
    pc: 2.8,
    bar: 0.8,
    fairy: 0.7,
    lamp: 0.55,
    rain: 0,
    exposure: 1.08,
    env: 0.22,
    bg: ['#fff0e0', '#f7c9b5', '#e19d9b', '#b8748c'],
  },
  night: {
    sky: 'night',
    sun: { color: 0x8fb4ff, int: 0.44, pos: [-5.0, 8.8, 5.2] },
    hemi: { sky: 0x5d76ad, ground: 0x1c2238, int: 0.32 },
    ambient: { color: 0x56679c, int: 0.1 },
    bounce: { color: 0x6e86c4, int: 0.28 },
    windowFill: { color: 0x8fb2ff, int: 0.8 },
    screen: 6.0,
    side: 3.0,
    pc: 3.4,
    bar: 1.0,
    fairy: 1,
    lamp: 1,
    rain: 0,
    exposure: 1.06,
    env: 0.12,
    bg: ['#2b3558', '#1b2444', '#111830', '#090e20'],
  },
  rain: {
    sky: 'rain',
    sun: { color: 0xc9d7e6, int: 0.95, pos: [-4.8, 9.0, 3.6] },
    hemi: { sky: 0xc2ced9, ground: 0x5a616b, int: 0.64 },
    ambient: { color: 0xccd5de, int: 0.08 },
    bounce: { color: 0x9fb5cb, int: 0.32 },
    windowFill: { color: 0xb8cfe6, int: 1.15 },
    screen: 5.4,
    side: 2.8,
    pc: 3.0,
    bar: 0.9,
    fairy: 0.6,
    lamp: 0.65,
    rain: 1,
    exposure: 1.0,
    env: 0.22,
    bg: ['#e3eaef', '#c3d0da', '#a3b4c1', '#8799a8'],
  },
};

export const MOODS = ['day', 'sunset', 'night', 'rain'];

const NUM_KEYS = [
  'sunInt', 'hemiInt', 'ambientInt', 'bounceInt', 'windowFillInt',
  'screen', 'side', 'pc', 'bar', 'fairy', 'lamp', 'rain', 'exposure', 'env',
];

function makeState(def) {
  return {
    sunColor: new THREE.Color(def.sun.color),
    sunInt: def.sun.int,
    sunPos: new THREE.Vector3(def.sun.pos[0], def.sun.pos[1], def.sun.pos[2]),
    hemiSky: new THREE.Color(def.hemi.sky),
    hemiGround: new THREE.Color(def.hemi.ground),
    hemiInt: def.hemi.int,
    ambientColor: new THREE.Color(def.ambient.color),
    ambientInt: def.ambient.int,
    bounceColor: new THREE.Color(def.bounce.color),
    bounceInt: def.bounce.int,
    windowFillColor: new THREE.Color(def.windowFill.color),
    windowFillInt: def.windowFill.int,
    screen: def.screen,
    side: def.side,
    pc: def.pc,
    bar: def.bar,
    fairy: def.fairy,
    lamp: def.lamp,
    rain: def.rain,
    exposure: def.exposure,
    env: def.env,
    bg: def.bg.map((c) => new THREE.Color(c)),
    sky: def.sky,
  };
}

function copyState(dst, src) {
  dst.sunColor.copy(src.sunColor);
  dst.hemiSky.copy(src.hemiSky);
  dst.hemiGround.copy(src.hemiGround);
  dst.ambientColor.copy(src.ambientColor);
  dst.bounceColor.copy(src.bounceColor);
  dst.windowFillColor.copy(src.windowFillColor);
  dst.sunPos.copy(src.sunPos);
  for (let i = 0; i < dst.bg.length; i++) dst.bg[i].copy(src.bg[i]);
  for (const key of NUM_KEYS) dst[key] = src[key];
  dst.sky = src.sky;
}

const _color = new THREE.Color();
const BULB_OFF = new THREE.Color(0xcbb9a0);
const BULB_ON = new THREE.Color(0xffd08a);

export function createAtmosphere({
  scene,
  renderer,
  room,
  desk,
  lights,
  initialMood = 'day',
}) {
  const states = {};
  for (const id of MOODS) states[id] = makeState(SCENARIOS[id]);

  const cur = makeState(SCENARIOS[initialMood] || SCENARIOS.day);
  let target = states[initialMood] || states.day;
  let targetMood = MOODS.includes(initialMood) ? initialMood : 'day';
  let transitioning = false;

  // Sky crossfade layers + cached mood textures.
  const sky = room.sky;
  const skyMaps = { day: sky.matA.map };
  for (const id of ['sunset', 'night', 'rain']) skyMaps[id] = createSkyTexture(id);
  let skyFrom = cur.sky;
  let skyTo = cur.sky;
  let skyMix = 0;

  const rootStyle = document.documentElement.style;

  function applyBodyBg() {
    rootStyle.setProperty('--bg1', `#${cur.bg[0].getHexString()}`);
    rootStyle.setProperty('--bg2', `#${cur.bg[1].getHexString()}`);
    rootStyle.setProperty('--bg3', `#${cur.bg[2].getHexString()}`);
    rootStyle.setProperty('--bg4', `#${cur.bg[3].getHexString()}`);
  }

  function applyAll(time) {
    // Key, fill and ambient lights.
    lights.sun.color.copy(cur.sunColor);
    lights.sun.intensity = cur.sunInt;
    lights.sun.position.copy(cur.sunPos);
    lights.hemi.color.copy(cur.hemiSky);
    lights.hemi.groundColor.copy(cur.hemiGround);
    lights.hemi.intensity = cur.hemiInt;
    lights.ambient.color.copy(cur.ambientColor);
    lights.ambient.intensity = cur.ambientInt;
    lights.bounce.color.copy(cur.bounceColor);
    lights.bounce.intensity = cur.bounceInt;
    lights.windowFill.color.copy(cur.windowFillColor);
    lights.windowFill.intensity = cur.windowFillInt;

    // Practical lights with a gentle living flicker / breathing.
    lights.screenGlow.intensity = cur.screen + Math.sin(time * 1.1) * 0.24;
    lights.sideScreenGlow.intensity = cur.side + Math.sin(time * 0.7 + 2.0) * 0.1;
    lights.pcGlow.intensity = cur.pc + Math.sin(time * 0.9 + 1.2) * 0.28;
    lights.barGlow.intensity = 0.1 + cur.bar * 1.1 + Math.sin(time * 1.3) * 0.03;
    lights.fairyGlow.intensity = 0.08 + cur.fairy * 2.0 + Math.sin(time * 0.8) * 0.055 * cur.fairy;

    renderer.toneMappingExposure = cur.exposure;
    scene.environmentIntensity = cur.env;

    // String light bulbs: pale glass by day, glowing amber when lit.
    const sl = room.stringLights;
    _color.copy(BULB_OFF).lerp(BULB_ON, clamp(cur.fairy, 0, 1));
    sl.bulbMat.color.copy(_color);
    sl.glowMat.opacity = 0.04 + cur.fairy * 0.5;

    // Mushroom desk lamp.
    const lamp = desk.lamp;
    if (lamp) {
      lamp.light.intensity = cur.lamp * 3.1 * (1 + Math.sin(time * 1.7) * 0.015);
      lamp.shadeMat.emissiveIntensity = cur.lamp * 2.0;
      lamp.glowMat.opacity = cur.lamp * 0.42;
    }

    // Rain overlay outside the window.
    const rain = room.rain;
    rain.mat.opacity = cur.rain * 0.55;
    rain.mesh.visible = cur.rain > 0.015;

    // Sky layers.
    sky.matB.opacity = skyMix > 0 ? skyMix * skyMix * (3 - 2 * skyMix) : 0;
  }

  function setSkyTransition(mood) {
    if (mood === skyTo && skyMix === 0) return;
    // If a fade is already halfway, continue from the currently dominant texture.
    if (skyMix > 0.5 && skyTo !== skyFrom) skyFrom = skyTo;
    skyTo = mood;
    skyMix = 0;
    sky.matA.map = skyMaps[skyFrom];
    sky.matA.needsUpdate = true;
    sky.matB.map = skyMaps[mood];
    sky.matB.needsUpdate = true;
    sky.matB.opacity = 0;
  }

  function setScenario(mood, instant = false) {
    if (!MOODS.includes(mood)) return;
    targetMood = mood;
    target = states[mood];
    if (instant) {
      copyState(cur, target);
      transitioning = false;
      skyFrom = target.sky;
      skyTo = target.sky;
      skyMix = 0;
      sky.matA.map = skyMaps[skyFrom];
      sky.matA.needsUpdate = true;
      sky.matB.opacity = 0;
      applyBodyBg();
      applyAll(0);
      return;
    }
    setSkyTransition(target.sky);
    transitioning = true;
  }

  function update(dt, time) {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (transitioning) {
      const k = 1 - Math.exp(-1.85 * step);
      cur.sunColor.lerp(target.sunColor, k);
      cur.hemiSky.lerp(target.hemiSky, k);
      cur.hemiGround.lerp(target.hemiGround, k);
      cur.ambientColor.lerp(target.ambientColor, k);
      cur.bounceColor.lerp(target.bounceColor, k);
      cur.windowFillColor.lerp(target.windowFillColor, k);
      cur.sunPos.lerp(target.sunPos, k);
      for (let i = 0; i < cur.bg.length; i++) cur.bg[i].lerp(target.bg[i], k);
      for (const key of NUM_KEYS) cur[key] += (target[key] - cur[key]) * k;

      if (skyMix < 1) {
        skyMix = Math.min(1, skyMix + step / 1.55);
        if (skyMix >= 1) {
          skyFrom = skyTo;
          skyMix = 0;
          sky.matA.map = skyMaps[skyFrom];
          sky.matA.needsUpdate = true;
          sky.matB.opacity = 0;
        }
      }

      // Settle once lighting is visually indistinguishable from the target.
      let maxDiff = 0;
      for (const key of NUM_KEYS) maxDiff = Math.max(maxDiff, Math.abs(target[key] - cur[key]));
      maxDiff = Math.max(
        maxDiff,
        cur.sunColor.r - target.sunColor.r,
        target.sunColor.r - cur.sunColor.r,
        cur.sunColor.g - target.sunColor.g,
        target.sunColor.g - cur.sunColor.g,
        cur.sunColor.b - target.sunColor.b,
        target.sunColor.b - cur.sunColor.b,
        cur.bg[0].r - target.bg[0].r,
        target.bg[0].r - cur.bg[0].r,
      );
      applyBodyBg();
      if (maxDiff < 0.003 && skyMix === 0) {
        copyState(cur, target);
        transitioning = false;
        applyBodyBg();
      }
    }
    applyAll(time);
  }

  // Snap the starting mood immediately.
  setScenario(targetMood, true);

  return {
    get current() { return targetMood; },
    get transitioning() { return transitioning; },
    scenarios: SCENARIOS,
    setScenario,
    update,
  };
}
