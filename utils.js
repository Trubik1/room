import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ------------------------------------------------------------------ */
/*  Shared layout constants (world units = metres)                     */
/* ------------------------------------------------------------------ */

export const ROOM = {
  left: -4.4,
  right: 4.4,
  back: -3.0,
  front: 3.0,
  height: 5.2,
  wallThickness: 0.22,
  floorThickness: 0.28,
  // Window on the BACK wall, spanning world x = x0 .. x1.
  window: { x0: -2.02, x1: -0.12, y0: 1.40, y1: 4.02 },
};

// Gray rug in the open middle of the room, deliberately not under the chair.
export const RUG = { x: 0.86, z: 1.02, radius: 1.42, top: 0.026 };

// L-shaped corner desk at the BACK-RIGHT corner: main run along the back wall,
// return run along the right wall.
export const DESK = {
  left: 0.46,
  right: 4.16,
  front: -1.85,
  back: -2.88,
  innerX: 3.12,
  frontReturn: 0.28,
  topY: 1.54,
  thickness: 0.11,
  get width() { return this.right - this.left; },
  get depth() { return this.front - this.back; },
  get centerX() { return (this.left + this.right) / 2; },
  get centerZ() { return (this.back + this.front) / 2; },
};

export const CHAIR = {
  x: 1.86,
  z: -1.20,
  seatTopY: 1.18,
  baseY: 0.0,
};

export const MUG_HOME = new THREE.Vector3(2.86, DESK.topY + 0.002, -2.27);

/** Mug measurements shared by the setup and the character animation. */
export const MUG = {
  height: 0.212,
  rimY: 0.204,
  liquidY: 0.178,
  grip: new THREE.Vector3(-0.156, 0.112, 0),
  sipTilt: 0.5,
};

export const KEYBOARD = { x: 1.80, z: -2.20 };
export const MOUSE = { x: 2.46, z: -2.15 };
// The cat sits on the free left front corner of the L-desk, watching the room.
export const CAT_HOME = { x: 0.74, z: -2.06, yaw: 0.34 };

export const MAT = {
  x: 1.88,
  z: -2.16,
  width: 1.42,
  depth: 0.56,
  thickness: 0.012,
};

// Double bed along the left side of the room, head against the back wall.
export const BED = {
  x: -3.34,
  width: 1.88,
  headZ: -2.72,
  footZ: 0.64,
  mattressTop: 0.64,
};

export const COLORS = {
  wall: 0xa9a7ad,
  wallShade: 0xa5a2a7,
  wainscot: 0xc9c7cb,
  wainscotDark: 0xb9b7bc,
  trim: 0xfaf8f5,
  floorEdge: 0x6b4d38,
  black: 0x24262c,
  charcoal: 0x30333c,
  chair: 0x2d3039,
  cream: 0xf6f0e7,
  deskWhite: 0xf5efe6,
  terracotta: 0xd97757,
  mustard: 0xe2ae55,
  sage: 0x8fae97,
  dustyBlue: 0x6f8fa6,
};

/* ------------------------------------------------------------------ */
/*  Small math helpers                                                 */
/* ------------------------------------------------------------------ */

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const smootherstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export const easeInOut = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Frame-rate independent exponential damping. */
export const damp = (current, target, lambda, dt) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Wrap a time value into a repeating [0, period) interval. */
export const wrapTime = (t, period) => ((t % period) + period) % period;

/* ------------------------------------------------------------------ */
/*  Material / mesh helpers                                            */
/* ------------------------------------------------------------------ */

export function standard(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.78,
    metalness: 0.0,
    ...options,
  });
}

export function roundedBox(w, h, d, radius = 0.04, material, segments = 4) {
  const r = Math.min(radius, Math.min(w, h, d) * 0.49);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, r), material);
  return mesh;
}

export function box(w, h, d, material) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
}

export function cylinder(rTop, rBottom, h, material, segments = 24) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), material);
}

export function sphere(radius, material, widthSegments = 24, heightSegments = 16) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, widthSegments, heightSegments), material);
}

/** Put a shadow-friendly configuration on an object and all of its children. */
export function applyShadows(object, cast = true, receive = true) {
  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return object;
}

/** Position a capsule-like limb mesh between two world/local points. */
const _segDir = new THREE.Vector3();
const _segMid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export function setSegmentBetween(mesh, start, end) {
  _segDir.subVectors(end, start);
  const len = _segDir.length();
  if (len < 1e-6) return;
  _segDir.divideScalar(len);
  _segMid.addVectors(start, end).multiplyScalar(0.5);
  mesh.position.copy(_segMid);
  mesh.quaternion.setFromUnitVectors(_up, _segDir);
  mesh.scale.set(1, len / mesh.userData.baseLength, 1);
}

/** Capsule mesh whose base geometry is 1 unit long along +Y. */
export function limbMesh(radius, material, radialSegments = 14) {
  const total = 1;
  const capLength = Math.max(0.01, total - radius * 2);
  const geometry = new THREE.CapsuleGeometry(radius, capLength, 6, radialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.baseLength = total;
  mesh.castShadow = true;
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  Canvas texture helpers                                             */
/* ------------------------------------------------------------------ */

export function makeCanvasTexture(width, height, draw, { repeat = null, anisotropy = 8, mipmaps = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  if (!mipmaps) {
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
  }
  texture.needsUpdate = true;
  return texture;
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRound(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 1) {
  roundRect(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function circle(ctx, x, y, r, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

/* Seeded pseudo-random generator so procedural textures are stable. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/*  Gray wallpaper                                                     */
/* ------------------------------------------------------------------ */

export function createWallpaperTexture() {
  return makeCanvasTexture(512, 512, (ctx, W, H) => {
    const rand = seeded(4242);
    ctx.fillStyle = '#a9a7ad';
    ctx.fillRect(0, 0, W, H);

    // Soft cloudy variation.
    for (let i = 0; i < 70; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 40 + rand() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const light = rand() > 0.5;
      g.addColorStop(0, light ? 'rgba(255,255,255,0.04)' : 'rgba(48,46,54,0.04)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine woven wallpaper fibres.
    for (let i = 0; i < 2400; i++) {
      const x = rand() * W;
      const y = rand() * H;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(255,255,255,${0.04 + rand() * 0.055})`
        : `rgba(45,42,50,${0.04 + rand() * 0.05})`;
      ctx.fillRect(x, y, rand() > 0.7 ? 5 : 2, 1.5);
    }

    // Very subtle vertical stripe texture.
    for (let x = 0; x < W; x += 32) {
      ctx.fillStyle = 'rgba(70,66,74,0.035)';
      ctx.fillRect(x, 0, 1.5, H);
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(x + 2, 0, 1.5, H);
    }
  }, { repeat: [2.2, 2.2], anisotropy: 8 });
}

/* ------------------------------------------------------------------ */
/*  Procedural wood floor                                              */
/* ------------------------------------------------------------------ */

export function createWoodTexture() {
  return makeCanvasTexture(1024, 1024, (ctx, W, H) => {
    const rand = seeded(20241108);
    const rows = 10;
    const rowH = H / rows;
    const palette = ['#c99a68', '#c08c5b', '#d2a474', '#c59463', '#cb9c6b', '#bd8858'];

    ctx.fillStyle = '#c59463';
    ctx.fillRect(0, 0, W, H);

    for (let row = 0; row < rows; row++) {
      const y = row * rowH;
      let x = -((row * 173) % 280);
      while (x < W) {
        const plankW = 280 + rand() * 140;
        const base = palette[Math.floor(rand() * palette.length)];
        const grad = ctx.createLinearGradient(x, y, x, y + rowH);
        grad.addColorStop(0, base);
        grad.addColorStop(0.5, shade(base, (rand() - 0.5) * 16));
        grad.addColorStop(1, shade(base, -10 - rand() * 10));
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, plankW, rowH);

        // Fine wood grain.
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, plankW, rowH);
        ctx.clip();
        for (let g = 0; g < 10; g++) {
          const gy = y + 8 + rand() * (rowH - 16);
          ctx.strokeStyle = `rgba(90, 55, 30, ${0.035 + rand() * 0.06})`;
          ctx.lineWidth = 1 + rand() * 1.6;
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.bezierCurveTo(
            x + plankW * 0.3, gy + (rand() - 0.5) * 10,
            x + plankW * 0.7, gy + (rand() - 0.5) * 10,
            x + plankW, gy + (rand() - 0.5) * 4
          );
          ctx.stroke();
        }
        // Occasional wood knot.
        if (rand() > 0.72) {
          const kx = x + 40 + rand() * (plankW - 80);
          const ky = y + rowH * (0.3 + rand() * 0.4);
          for (let k = 0; k < 4; k++) {
            ctx.strokeStyle = `rgba(86, 52, 28, ${0.12 - k * 0.022})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(kx, ky, 14 - k * 2.5, 5 - k, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();

        // Plank joints.
        ctx.fillStyle = 'rgba(84, 53, 32, 0.35)';
        ctx.fillRect(x, y, 2.5, rowH);
        x += plankW;
      }
      // Horizontal seam.
      ctx.fillStyle = 'rgba(78, 49, 30, 0.42)';
      ctx.fillRect(0, y, W, 2.5);
      ctx.fillStyle = 'rgba(255, 236, 208, 0.10)';
      ctx.fillRect(0, y + 3, W, 2);
    }
  }, { repeat: [2, 1.6], anisotropy: 16 });
}

function shade(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  hsl.l = clamp(hsl.l + amount / 255, 0, 1);
  c.setHSL(hsl.h, hsl.s, hsl.l);
  return `#${c.getHexString()}`;
}

/* ------------------------------------------------------------------ */
/*  Round rug texture                                                  */
/* ------------------------------------------------------------------ */

export function createRugTexture() {
  return makeCanvasTexture(1024, 1024, (ctx, W, H) => {
    const rand = seeded(777);
    const cx = W / 2;
    const cy = H / 2;
    const R = W / 2;

    ctx.fillStyle = '#9a9a9e';
    ctx.fillRect(0, 0, W, H);

    // Soft concentric woven bands in warm and cool grays.
    const bands = [
      [0.985, '#85858a'],
      [0.95, '#98989c'],
      [0.86, '#bcbab9'],
      [0.835, '#8b8b90'],
      [0.81, '#9a9a9e'],
      [0.55, '#c9c7c5'],
      [0.515, '#a5a5a8'],
      [0.26, '#c2c0be'],
      [0.235, '#85858a'],
      [0.0, '#9a9a9e'],
    ];
    for (const [k, color] of bands) {
      circle(ctx, cx, cy, R * k, color);
    }

    // Soft woven noise / fibres.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    for (let i = 0; i < 5200; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * R;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      ctx.strokeStyle = rand() > 0.5
        ? `rgba(255,255,255,${0.035 + rand() * 0.055})`
        : `rgba(40,40,48,${0.03 + rand() * 0.055})`;
      ctx.lineWidth = 1 + rand();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * (4 + rand() * 8), y + Math.sin(a) * (4 + rand() * 8));
      ctx.stroke();
    }
    // Radial grooves for a woven feel.
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(50, 50, 58, 0.05)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 0.25, cy + Math.sin(a) * R * 0.25);
      ctx.lineTo(cx + Math.cos(a) * R * 0.98, cy + Math.sin(a) * R * 0.98);
      ctx.stroke();
    }
    ctx.restore();
  }, { anisotropy: 16 });
}

/* ------------------------------------------------------------------ */
/*  Window sky                                                         */
/* ------------------------------------------------------------------ */

export function createSkyTexture(mood = 'day') {
  return makeCanvasTexture(1024, 1024, (ctx, W, H) => {
    const rand = seeded(mood.length * 173 + 29);
    const cloud = (x, y, s, alpha, color = '#ffffff') => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, 92 * s, 28 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 52 * s, y + 8 * s, 52 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 46 * s, y + 4 * s, 64 * s, 24 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 8 * s, y - 20 * s, 48 * s, 26 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    const hill = (yBase, amplitude, color, offset) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 16) {
        const y = yBase + Math.sin(x * 0.006 + offset) * amplitude + Math.sin(x * 0.013 + offset * 2) * amplitude * 0.35;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    };
    const stars = (count) => {
      for (let i = 0; i < count; i++) {
        const x = rand() * W;
        const y = rand() * H * 0.74;
        const r = 0.8 + rand() * 1.9;
        ctx.save();
        ctx.globalAlpha = 0.35 + rand() * 0.6;
        circle(ctx, x, y, r, rand() > 0.75 ? '#cfe0ff' : '#fff6df');
        if (r > 2.2) {
          ctx.globalAlpha *= 0.35;
          circle(ctx, x, y, r * 3.2, '#bcd2ff');
        }
        ctx.restore();
      }
    };
    const village = (wall, roof, windowColor, glow, lit) => {
      const houses = [
        [0.08, 0.845, 0.105, 0.075, 0.05],
        [0.2, 0.83, 0.085, 0.09, 0.055],
        [0.31, 0.85, 0.12, 0.062, 0.045],
        [0.45, 0.832, 0.09, 0.082, 0.05],
        [0.56, 0.848, 0.11, 0.064, 0.042],
        [0.69, 0.828, 0.095, 0.09, 0.055],
        [0.8, 0.846, 0.12, 0.068, 0.045],
        [0.92, 0.836, 0.085, 0.08, 0.05],
      ];
      for (const [xf, yf, wf, hf, rf] of houses) {
        const x = W * xf;
        const baseY = H * yf;
        const bw = W * wf;
        const bh = H * hf;
        const rh = H * rf;
        ctx.fillStyle = wall;
        ctx.fillRect(x, baseY - bh, bw, bh);
        ctx.fillStyle = roof;
        ctx.beginPath();
        ctx.moveTo(x - 10, baseY - bh);
        ctx.lineTo(x + bw / 2, baseY - bh - rh);
        ctx.lineTo(x + bw + 10, baseY - bh);
        ctx.closePath();
        ctx.fill();
        if (lit) {
          const cols = bw > 95 ? 2 : 1;
          for (let c = 0; c < cols; c++) {
            const wx = x + bw * (cols === 1 ? 0.5 : 0.3 + c * 0.4);
            const wy = baseY - bh * 0.55;
            ctx.save();
            ctx.shadowColor = glow;
            ctx.shadowBlur = 14;
            ctx.fillStyle = windowColor;
            ctx.fillRect(wx - 9, wy - 12, 18, 24);
            ctx.restore();
          }
        }
      }
    };

    if (mood === 'night') {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0.0, '#070d24');
      sky.addColorStop(0.45, '#101c42');
      sky.addColorStop(0.78, '#1b2c5a');
      sky.addColorStop(1.0, '#2a3d6e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      stars(170);

      // Full moon with soft halo and craters.
      const mx = W * 0.68;
      const my = H * 0.27;
      for (let i = 5; i >= 1; i--) {
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, 60 + i * 46);
        g.addColorStop(0, `rgba(210, 226, 255, ${0.1 + 0.035 * i})`);
        g.addColorStop(1, 'rgba(170, 200, 255, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      circle(ctx, mx, my, 54, '#f4f0db');
      ctx.save();
      ctx.globalAlpha = 0.16;
      circle(ctx, mx - 16, my - 12, 13, '#b8b6a6');
      circle(ctx, mx + 18, my + 8, 9, '#b8b6a6');
      circle(ctx, mx - 4, my + 22, 7, '#b8b6a6');
      ctx.restore();

      cloud(W * 0.2, H * 0.34, 1.15, 0.42, '#263765');
      cloud(W * 0.72, H * 0.47, 0.9, 0.34, '#22325e');
      cloud(W * 0.42, H * 0.56, 0.78, 0.26, '#1d2c56');

      hill(H * 0.78, 34, '#162447', 0.5);
      village('#16213b', '#101a30', '#ffd685', '#ffb95e', true);
      hill(H * 0.855, 28, '#0e1730', 2.1);
      hill(H * 0.91, 22, '#070d1e', 4.0);
      return;
    }

    if (mood === 'sunset') {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0.0, '#3f4c8f');
      sky.addColorStop(0.3, '#8d5590');
      sky.addColorStop(0.58, '#e37a6c');
      sky.addColorStop(0.82, '#ffb26e');
      sky.addColorStop(1.0, '#ffd39b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      stars(26);

      // Low golden sun.
      const sx = W * 0.64;
      const sy = H * 0.745;
      for (let i = 5; i >= 1; i--) {
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 80 + i * 58);
        g.addColorStop(0, `rgba(255, 226, 170, ${0.2 + 0.055 * i})`);
        g.addColorStop(1, 'rgba(255, 170, 120, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      circle(ctx, sx, sy, 76, '#ffe4b0');

      cloud(W * 0.25, H * 0.26, 1.25, 0.66, '#ffc7b4');
      cloud(W * 0.76, H * 0.36, 0.95, 0.56, '#f7a8a0');
      cloud(W * 0.46, H * 0.5, 0.8, 0.44, '#ffd0b0');

      hill(H * 0.775, 34, '#7c5f83', 0.5);
      village('#5a4568', '#3e304f', '#ffe0a0', '#ffb86b', true);
      hill(H * 0.86, 28, '#5a4568', 2.1);
      hill(H * 0.915, 22, '#3d3150', 4.0);
      return;
    }

    if (mood === 'rain') {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0.0, '#4f5d6d');
      sky.addColorStop(0.4, '#6c7c8c');
      sky.addColorStop(0.75, '#8d9ba7');
      sky.addColorStop(1.0, '#a7b3bb');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Layered storm clouds.
      cloud(W * 0.18, H * 0.2, 1.6, 0.7, '#3f4c5a');
      cloud(W * 0.58, H * 0.16, 1.8, 0.6, '#465463');
      cloud(W * 0.88, H * 0.3, 1.3, 0.65, '#3a4755');
      cloud(W * 0.35, H * 0.38, 1.35, 0.45, '#7c8b99');
      cloud(W * 0.72, H * 0.46, 1.05, 0.35, '#93a1ad');

      // Distant misty hills and a sleepy village.
      hill(H * 0.78, 30, '#718387', 0.5);
      village('#4c5a68', '#333f4b', '#ffe2ab', '#ffca82', true);
      hill(H * 0.86, 26, '#55666c', 2.1);
      hill(H * 0.915, 22, '#405157', 4.0);
      return;
    }

    // Default: bright day.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.0, '#7fb5e6');
    sky.addColorStop(0.38, '#a9d1ee');
    sky.addColorStop(0.68, '#f6dfc4');
    sky.addColorStop(1.0, '#ffd0a3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const sx = W * 0.66;
    const sy = H * 0.63;
    for (let i = 5; i >= 1; i--) {
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 70 + i * 55);
      g.addColorStop(0, `rgba(255, 239, 204, ${0.16 + 0.05 * i})`);
      g.addColorStop(1, 'rgba(255, 226, 180, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    circle(ctx, sx, sy, 58, '#fff3d4');

    cloud(W * 0.28, H * 0.24, 1.25, 0.72);
    cloud(W * 0.76, H * 0.33, 0.9, 0.58);
    cloud(W * 0.44, H * 0.45, 0.72, 0.42);

    hill(H * 0.78, 34, '#b9c9b2', 0.5);
    village('#d9cfbf', '#c99a83', '#fff1cf', '#ffe2a6', false);
    hill(H * 0.855, 28, '#9bb49c', 2.1);
    hill(H * 0.91, 22, '#89a58e', 4.0);
  }, { anisotropy: 8 });
}

/* ------------------------------------------------------------------ */
/*  Soft glow sprite texture for RGB halos                             */
/* ------------------------------------------------------------------ */

export function createGlowTexture() {
  return makeCanvasTexture(128, 128, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }, { anisotropy: 1, mipmaps: false });
}

/* ------------------------------------------------------------------ */
/*  Desk mat texture                                                   */
/* ------------------------------------------------------------------ */

export function createMatTexture() {
  return makeCanvasTexture(1024, 420, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#4c5b72');
    g.addColorStop(1, '#5f7188');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle topographic-style contour lines.
    ctx.strokeStyle = 'rgba(255,255,255,0.075)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 12; k++) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const y = H * 0.5 + Math.sin(x * 0.008 + k * 0.65) * (40 + k * 13) + (k - 6) * 22;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Stitched border.
    ctx.strokeStyle = 'rgba(238, 226, 210, 0.35)';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 12]);
    roundRect(ctx, 16, 16, W - 32, H - 32, 26);
    ctx.stroke();
  }, { anisotropy: 16 });
}

/* ------------------------------------------------------------------ */
/*  Coffee surface (latte art)                                         */
/* ------------------------------------------------------------------ */

export function createCoffeeTexture() {
  return makeCanvasTexture(256, 256, (ctx, W, H) => {
    const cx = W / 2;
    const cy = H / 2;
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, W / 2);
    g.addColorStop(0, '#7c5030');
    g.addColorStop(0.68, '#5e3a22');
    g.addColorStop(1, '#35200f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, W / 2, 0, Math.PI * 2);
    ctx.fill();

    // Crema swirl.
    ctx.strokeStyle = 'rgba(214, 171, 124, 0.7)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0.3, Math.PI * 1.55);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 196, 152, 0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 68, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();

    // Cute (compact) latte-art heart so the dark coffee still reads clearly.
    ctx.fillStyle = '#f6e6d0';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 34);
    ctx.bezierCurveTo(cx - 58, cy - 4, cx - 28, cy - 46, cx, cy - 16);
    ctx.bezierCurveTo(cx + 28, cy - 46, cx + 58, cy - 4, cx, cy + 34);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 96, 55, 0.55)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 24);
    ctx.quadraticCurveTo(cx - 7, cy + 6, cx, cy - 8);
    ctx.stroke();
  }, { anisotropy: 8 });
}

/* ------------------------------------------------------------------ */
/*  Main monitor: stylised code editor (1280 x 720)                    */
/* ------------------------------------------------------------------ */

export function createCodeEditorTexture() {
  return makeCanvasTexture(1280, 720, (ctx, W, H) => {
    const sans = '"Segoe UI", "Inter", Arial, sans-serif';
    const mono = 'Consolas, "Cascadia Code", "Courier New", monospace';

    // Base.
    ctx.fillStyle = '#0f1624';
    ctx.fillRect(0, 0, W, H);

    // Title bar.
    const titleH = 44;
    ctx.fillStyle = '#0a101b';
    ctx.fillRect(0, 0, W, titleH);
    circle(ctx, 26, 22, 8, '#ff6b6b');
    circle(ctx, 50, 22, 8, '#ffd166');
    circle(ctx, 74, 22, 8, '#7bd88f');
    ctx.fillStyle = '#dbe4f0';
    ctx.font = `600 19px ${sans}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('cozy-room', 108, 23);
    ctx.fillStyle = '#5d6b82';
    ctx.font = `400 17px ${sans}`;
    ctx.fillText('— Visual Studio Code', 222, 23);

    // Tabs.
    const tabY = titleH;
    const tabH = 46;
    ctx.fillStyle = '#0c1320';
    ctx.fillRect(0, tabY, W, tabH);

    const tabs = [
      ['main.js', 250, true],
      ['room.js', 220, false],
      ['utils.js', 220, false],
    ];
    let tx = 250;
    for (const [name, w, active] of tabs) {
      if (active) {
        ctx.fillStyle = '#0f1624';
        ctx.fillRect(tx, tabY, w, tabH);
        ctx.fillStyle = '#6ea8fe';
        ctx.fillRect(tx, tabY, w, 3);
      }
      ctx.fillStyle = '#e8b86d';
      ctx.font = `700 17px ${mono}`;
      ctx.fillText('JS', tx + 18, tabY + tabH / 2 + 1);
      ctx.fillStyle = active ? '#e8eef7' : '#7c8aa0';
      ctx.font = `500 18px ${sans}`;
      ctx.fillText(name, tx + 50, tabY + tabH / 2 + 1);
      tx += w;
    }

    // Sidebar.
    const sideW = 252;
    const topH = titleH + tabH;
    ctx.fillStyle = '#0c131f';
    ctx.fillRect(0, topH, sideW, H - topH);

    ctx.fillStyle = '#6f7d94';
    ctx.font = `700 15px ${sans}`;
    ctx.fillText('EXPLORER', 22, topH + 34);
    ctx.fillStyle = '#8d9bb1';
    ctx.font = `600 17px ${sans}`;
    ctx.fillText('▾  COZY-ROOM', 20, topH + 70);

    const files = [
      ['index.html', 0, '#e06c75'],
      ['main.js', 0, '#e5c07b'],
      ['room.js', 0, '#e5c07b'],
      ['deskAndSetup.js', 0, '#e5c07b'],
      ['pcTower.js', 0, '#e5c07b'],
      ['characters.js', 0, '#e5c07b'],
      ['utils.js', 0, '#e5c07b'],
      ['style.css', 0, '#61afef'],
    ];
    files.forEach(([name, indent, color], i) => {
      const y = topH + 108 + i * 36;
      if (i === 1) {
        fillRound(ctx, 12, y - 16, sideW - 24, 32, 8, 'rgba(110, 168, 254, 0.16)');
        ctx.fillStyle = '#6ea8fe';
        ctx.fillRect(12, y - 16, 3, 32);
      }
      ctx.fillStyle = color;
      ctx.font = `700 15px ${mono}`;
      ctx.fillText(i === 0 ? '<>' : 'JS', 34 + indent, y + 1);
      ctx.fillStyle = i === 1 ? '#f0f4fa' : '#9aa8bd';
      ctx.font = `500 17px ${sans}`;
      ctx.fillText(name, 68 + indent, y + 1);
    });

    // Sidebar bottom section.
    ctx.fillStyle = '#6f7d94';
    ctx.font = `700 15px ${sans}`;
    ctx.fillText('▸  OUTLINE', 20, H - 140);
    ctx.fillText('▸  TIMELINE', 20, H - 102);
    ctx.fillStyle = '#2a3547';
    ctx.fillRect(0, topH, 1, H - topH);

    // Editor header / breadcrumbs.
    const codeX = sideW + 58;
    const codeTop = topH + 52;
    ctx.fillStyle = '#8ea0b8';
    ctx.font = `500 17px ${sans}`;
    ctx.fillText('src', codeX, topH + 26);
    ctx.fillStyle = '#4d5a6e';
    ctx.fillText('›', codeX + 42, topH + 26);
    ctx.fillStyle = '#c8d4e4';
    ctx.fillText('main.js', codeX + 64, topH + 26);
    ctx.fillStyle = '#4d5a6e';
    ctx.fillText('›', codeX + 135, topH + 26);
    ctx.fillStyle = '#e8b86d';
    ctx.fillText('animate', codeX + 156, topH + 26);

    // Code tokens.
    const K = '#c792ea';   // keyword
    const F = '#82aaff';   // function
    const S = '#c3e88d';   // string
    const N = '#f78c6c';   // number
    const P = '#89ddff';   // property / punctuation accent
    const T = '#e6edf7';   // plain text
    const C = '#5d6d85';   // comment
    const V = '#ffcb6b';   // variable / class

    const lines = [
      [[['import ', K], ['* ', T], ['as ', K], ['THREE ', V], ['from ', K], ["'three'", S], [';', T]]],
      [[['import ', K], ['{ createRoom } ', T], ['from ', K], ["'./room.js'", S], [';', T]]],
      [[['import ', K], ['{ createDesk } ', T], ['from ', K], ["'./deskAndSetup.js'", S], [';', T]]],
      [[['import ', K], ['{ createPcTower } ', T], ['from ', K], ["'./pcTower.js'", S], [';', T]]],
      [[['import ', K], ['{ createCharacters } ', T], ['from ', K], ["'./characters.js'", S], [';', T]]],
      [],
      [[['const ', K], ['scene ', V], ['= ', T], ['new ', K], ['THREE.Scene', F], ['();', T]]],
      [[['const ', K], ['camera ', V], ['= ', T], ['new ', K], ['THREE.PerspectiveCamera', F], ['(', T], ['36', N], [', w / h, ', T], ['0.1', N], [', ', T], ['90', N], [');', T]]],
      [[['const ', K], ['clock ', V], ['= ', T], ['new ', K], ['THREE.Clock', F], ['();', T]]],
      [],
      [[['const ', K], ['room ', V], ['= ', T], ['createRoom', F], ['();', T]]],
      [[['const ', K], ['desk ', V], ['= ', T], ['createDesk', F], ['();', T]]],
      [[['const ', K], ['tower ', V], ['= ', T], ['createPcTower', F], ['();', T]]],
      [[['const ', K], ['cast ', V], ['= ', T], ['createCharacters', F], ['({ mug: desk.mug });', T]]],
      [[['scene.', P], ['add', F], ['(room, desk, tower, cast);', T]]],
      [],
      [[['// A tiny cozy world, one frame at a time', C]]],
      [[['requestAnimationFrame', F], ['(function ', T], ['tick', F], ['() { ... });', T]]],
    ];

    const lineH = 22;
    const fontSize = 20;
    lines.forEach((line, i) => {
      const y = codeTop + 10 + i * lineH;
      ctx.fillStyle = i === 14 ? 'rgba(110, 168, 254, 0.08)' : 'transparent';
      if (i === 14) ctx.fillRect(sideW, y - lineH / 2, W - sideW - 98, lineH);
      ctx.fillStyle = '#4e5d75';
      ctx.font = `500 17px ${mono}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(i + 1), sideW + 42, y + 1);
      ctx.textAlign = 'left';
      let x = codeX;
      ctx.font = `500 ${fontSize}px ${mono}`;
      for (const [text, color] of line) {
        ctx.fillStyle = color;
        ctx.fillText(text, x, y + 1);
        x += ctx.measureText(text).width;
      }
    });

    // Minimap (only beside the code area, never over the terminal).
    const termY = 562;
    const mapX = W - 98;
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    ctx.fillRect(mapX, topH, 98, termY - topH);
    const rand = seeded(99);
    for (let i = 0; i < 36; i++) {
      const lw = 14 + rand() * 58;
      ctx.fillStyle = i === 14 ? 'rgba(130,170,255,0.55)' : 'rgba(130,150,180,0.24)';
      ctx.fillRect(mapX + 12, topH + 22 + i * 12, lw, 3);
    }

    // Terminal panel.
    ctx.fillStyle = '#0a1019';
    ctx.fillRect(sideW, termY, W - sideW, H - termY);
    ctx.fillStyle = '#263246';
    ctx.fillRect(sideW, termY, W - sideW, 1);
    ctx.fillStyle = '#7f8fa8';
    ctx.font = `600 15px ${sans}`;
    ctx.fillText('PROBLEMS', sideW + 24, termY + 22);
    ctx.fillStyle = '#e8eef7';
    ctx.fillText('TERMINAL', sideW + 130, termY + 22);
    ctx.fillStyle = '#6ea8fe';
    ctx.fillRect(sideW + 130, termY + 34, 82, 2);

    ctx.font = `500 18px ${mono}`;
    ctx.fillStyle = '#7bd88f';
    ctx.fillText('➜  cozy-room', sideW + 24, termY + 58);
    ctx.fillStyle = '#c8d4e4';
    ctx.fillText('npm run dev', sideW + 168, termY + 58);
    ctx.fillStyle = '#7bd88f';
    ctx.fillText('VITE v6.0.0  ready in 412 ms', sideW + 24, termY + 82);
    ctx.fillStyle = '#6f8fb8';
    ctx.fillText('Local:   http://localhost:5173/', sideW + 24, termY + 104);

    // Status bar.
    ctx.fillStyle = '#1b2a44';
    ctx.fillRect(0, H - 30, W, 30);
    ctx.fillStyle = '#8fb8ff';
    ctx.fillRect(0, H - 30, 112, 30);
    ctx.fillStyle = '#0f1624';
    ctx.font = `700 15px ${sans}`;
    ctx.fillText('⎇ main*', 16, H - 14);
    ctx.fillStyle = '#c5d2e4';
    ctx.font = `500 15px ${sans}`;
    ctx.fillText('0 errors  0 warnings', 132, H - 14);
    ctx.textAlign = 'right';
    ctx.fillText('Ln 14, Col 23    Spaces: 2    UTF-8    JavaScript', W - 20, H - 14);
    ctx.textAlign = 'left';
  }, { anisotropy: 16 });
}

/* ------------------------------------------------------------------ */
/*  Secondary monitor: soft pastel dashboard (720 x 1280)              */
/* ------------------------------------------------------------------ */

export function createDashboardTexture() {
  return makeCanvasTexture(720, 1280, (ctx, W, H) => {
    const sans = '"Segoe UI", "Inter", Arial, sans-serif';
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f7f3fb');
    bg.addColorStop(1, '#eef2fa');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Top status row.
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8a86a3';
    ctx.font = `600 24px ${sans}`;
    ctx.fillText('Tuesday · 15 Dec', 44, 62);
    circle(ctx, 658, 62, 18, '#ffffff', '#e4dff0', 2);
    ctx.fillStyle = '#8a86a3';
    ctx.font = `700 18px ${sans}`;
    ctx.textAlign = 'center';
    ctx.fillText('···', 658, 61);
    ctx.textAlign = 'left';

    // Greeting.
    ctx.fillStyle = '#2f2a45';
    ctx.font = `700 48px ${sans}`;
    ctx.fillText('Good evening,', 44, 136);
    ctx.fillStyle = '#6c5ce7';
    ctx.fillText('Sam ✦', 44, 194);

    // Avatar bubble.
    const av = ctx.createLinearGradient(590, 110, 676, 196);
    av.addColorStop(0, '#ffb199');
    av.addColorStop(1, '#ff7b7b');
    circle(ctx, 632, 152, 44, av);
    circle(ctx, 632, 140, 16, '#fff3ea');
    ctx.beginPath();
    ctx.arc(632, 182, 26, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#fff3ea';
    ctx.fill();

    // Focus card.
    const c1 = ctx.createLinearGradient(44, 240, 676, 512);
    c1.addColorStop(0, '#6c5ce7');
    c1.addColorStop(1, '#8f7bff');
    fillRound(ctx, 44, 240, 632, 272, 36, c1);
    // Decorative circles.
    ctx.save();
    roundRect(ctx, 44, 240, 632, 272, 36);
    ctx.clip();
    circle(ctx, 640, 270, 110, 'rgba(255,255,255,0.09)');
    circle(ctx, 610, 490, 150, 'rgba(255,255,255,0.07)');
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `600 24px ${sans}`;
    ctx.fillText('FOCUS TIME · TODAY', 80, 288);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 76px ${sans}`;
    ctx.fillText('4h 20m', 78, 368);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = `500 24px ${sans}`;
    ctx.fillText('▲ 18% more than yesterday', 80, 438);

    // Progress ring.
    const rx = 588;
    const ry = 376;
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.arc(rx, ry, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffe08a';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rx, ry, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.45);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${sans}`;
    ctx.textAlign = 'center';
    ctx.fillText('72%', rx, ry + 2);
    ctx.textAlign = 'left';

    // Weekly chart card.
    fillRound(ctx, 44, 544, 632, 330, 32, '#ffffff', '#e9e4f3', 2);
    ctx.fillStyle = '#2f2a45';
    ctx.font = `700 28px ${sans}`;
    ctx.fillText('Weekly rhythm', 76, 592);
    ctx.fillStyle = '#9a95b2';
    ctx.font = `500 21px ${sans}`;
    ctx.fillText('Mon — Sun', 490, 594);

    const bars = [0.42, 0.58, 0.5, 0.78, 0.66, 0.92, 0.7];
    const colors = ['#c9c2f5', '#c9c2f5', '#a79bf0', '#8f7bff', '#a79bf0', '#ff9f8a', '#ffc46b'];
    const baseY = 816;
    const barW = 44;
    bars.forEach((v, i) => {
      const x = 88 + i * 80;
      const h = v * 150;
      fillRound(ctx, x, baseY - h, barW, h, 14, colors[i]);
      circle(ctx, x + barW / 2, baseY + 22, 4, '#b9b3ce');
    });
    ctx.fillStyle = '#a39dbb';
    ctx.font = `600 19px ${sans}`;
    ctx.textAlign = 'center';
    ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((d, i) => {
      ctx.fillText(d, 88 + i * 80 + barW / 2, 864);
    });
    ctx.textAlign = 'left';

    // Tasks card.
    fillRound(ctx, 44, 906, 632, 170, 30, '#ffffff', '#e9e4f3', 2);
    const tasks = [
      ['Polish lighting pass', true, '#ff8f7a'],
      ['Animate the coffee sip', true, '#6c5ce7'],
      ['Pet the cat (important)', false, '#ffc46b'],
    ];
    tasks.forEach(([label, done, color], i) => {
      const y = 948 + i * 46;
      if (done) {
        circle(ctx, 82, y, 13, color);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(76, y);
        ctx.lineTo(80.5, y + 4.5);
        ctx.lineTo(88, y - 4);
        ctx.stroke();
      } else {
        circle(ctx, 82, y, 12, null, '#cfc9e2', 3);
      }
      ctx.fillStyle = done ? '#a49fba' : '#2f2a45';
      ctx.font = `${done ? 500 : 600} 25px ${sans}`;
      ctx.fillText(label, 112, y + 1);
    });

    // Now playing card.
    fillRound(ctx, 44, 1106, 632, 136, 30, '#2f2a45');
    const alb = ctx.createLinearGradient(76, 1130, 168, 1222);
    alb.addColorStop(0, '#ffb199');
    alb.addColorStop(1, '#6c5ce7');
    fillRound(ctx, 72, 1130, 88, 88, 22, alb);
    circle(ctx, 116, 1174, 20, 'rgba(255,255,255,0.85)');
    ctx.fillStyle = '#8f86ff';
    ctx.beginPath();
    ctx.moveTo(111, 1163);
    ctx.lineTo(128, 1174);
    ctx.lineTo(111, 1185);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${sans}`;
    ctx.fillText('Cozy Morning', 190, 1158);
    ctx.fillStyle = '#b7b0d4';
    ctx.font = `500 21px ${sans}`;
    ctx.fillText('Lo-fi Desk Beats', 190, 1190);
    fillRound(ctx, 190, 1212, 428, 8, 4, 'rgba(255,255,255,0.18)');
    fillRound(ctx, 190, 1212, 258, 8, 4, '#ffb199');
    circle(ctx, 448, 1216, 8, '#ffffff');

    // Tiny home indicator.
    fillRound(ctx, W / 2 - 64, H - 22, 128, 6, 3, '#cfc9e2');
  }, { anisotropy: 16 });
}

/* ------------------------------------------------------------------ */
/*  Framed wall art (abstract, no text)                                */
/* ------------------------------------------------------------------ */

export function createArtTexture(variant = 0) {
  return makeCanvasTexture(512, 640, (ctx, W, H) => {
    if (variant === 0) {
      // Warm sun and arches.
      ctx.fillStyle = '#f6e7d5';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#e7a46b';
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.4, 126, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b86f58';
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.67, 150, Math.PI, Math.PI * 2);
      ctx.rect(W * 0.5 - 150, H * 0.67, 300, 120);
      ctx.fill();
      ctx.fillStyle = '#8fa8a0';
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.68, 100, Math.PI, Math.PI * 2);
      ctx.rect(W * 0.5 - 100, H * 0.68, 200, 98);
      ctx.fill();
      ctx.fillStyle = '#f1d8b7';
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.69, 52, Math.PI, Math.PI * 2);
      ctx.rect(W * 0.5 - 52, H * 0.69, 104, 68);
      ctx.fill();
      ctx.fillStyle = '#5b6c7d';
      ctx.fillRect(64, H - 98, W - 128, 8);
    } else if (variant === 1) {
      // Leaf study.
      ctx.fillStyle = '#e9efe7';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#c9d3c1';
      circle(ctx, W * 0.5, H * 0.5, 188, '#c9d3c1');
      ctx.fillStyle = '#7f9d86';
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(W * 0.5, H * 0.6);
        ctx.rotate(-0.9 + i * 0.45);
        ctx.beginPath();
        ctx.ellipse(0, -96, 42, 108, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = '#f4f0e6';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(W * 0.5, H * 0.72);
      ctx.lineTo(W * 0.5, H * 0.42);
      ctx.stroke();
      ctx.fillStyle = '#d98a6c';
      circle(ctx, W * 0.5, H * 0.32, 34, '#d98a6c');
    } else {
      // Checker & half moon.
      ctx.fillStyle = '#f1e6d8';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#6f8fa6';
      ctx.fillRect(0, H - 210, W, 210);
      ctx.fillStyle = '#f1e6d8';
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 2; j++) {
          if ((i + j) % 2 === 0) ctx.fillRect(i * 128, H - 210 + j * 105, 128, 105);
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.36, 112, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#e4a35f';
      ctx.fillRect(0, 0, W, H * 0.6);
      ctx.fillStyle = '#f1e6d8';
      ctx.beginPath();
      ctx.arc(W * 0.64, H * 0.31, 100, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, { anisotropy: 8 });
}
