/// <reference lib="webworker" />

import { ARENA_THEMES, POTION_INFO } from './data';
import type { ArenaThemeId, EyeStyle, FoodThemeId, HeadAccessoryId, MouthStyle, PotionType, WormPattern } from './types';

export interface WorkerWormStyle {
  id: number;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  accessory?: HeadAccessoryId;
  isPlayer: boolean;
}

export interface WorkerWormDraw {
  id: number;
  radius: number;
  angle: number;
  targetAngle: number;
  chomp: number;
  shieldAlpha: number;
  activeBoost: boolean;
  hasSpeedBuff: boolean;
  hasMagnetBuff: boolean;
  hasAura: boolean;
  emoteEmoji?: string;
  /** Offset and count (in x,y pairs) inside frame.wormPts */
  ptsOffset: number;
  ptsCount: number;
  segStep: number;
  totalLen: number;
}

export interface WorkerPopupDraw {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  alpha: number;
}

export interface WorkerPotionDraw {
  x: number;
  y: number;
  size: number;
  type: PotionType;
}

export interface WorkerObstacleDraw {
  x: number;
  y: number;
  size: number;
  kind: 'rock' | 'log';
}

export interface WorkerRadarDraw {
  x: number;
  y: number;
  angle: number;
  color: string;
}

export interface WorkerFramePayload {
  type: 'frame';
  worldSize: number;
  worldTime: number;
  camX: number;
  camY: number;
  camZoom: number;
  shakeX: number;
  shakeY: number;
  lowPerfMode: boolean;
  highPerfMode: boolean;
  bloomGlow?: boolean;
  dynamicShadows?: boolean;
  ambientLighting?: boolean;
  solidFloor: boolean;
  themeBg: string;
  /** Packed stride-4: [x, y, size, encodedKind] where kind=-2 bigCoin, -1 coin, >=0 foodSpriteIdx */
  foods: Float32Array;
  foodCount: number;
  /** Packed stride-3: [x, y, size] */
  chests: Float32Array;
  chestCount: number;
  potions: WorkerPotionDraw[];
  obstacles: WorkerObstacleDraw[];
  /** Packed stride-5: [x, y, size, alpha, colorIndex] */
  trails: Float32Array;
  trailCount: number;
  trailColors: string[];
  /** Packed stride-2: [x, y] flattened for all visible worms */
  wormPts: Float32Array;
  worms: WorkerWormDraw[];
  /** Optional player forward indicator */
  playerArrow?: { x: number; y: number; radius: number; angle: number };
  radars?: WorkerRadarDraw[];
  /** Packed stride-5: [x, y, size, alpha, isCoin] */
  particles: Float32Array;
  particleColors: string[];
  particleCount: number;
  popups: WorkerPopupDraw[];
}

export type WorkerInMessage =
  | {
      type: 'init';
      canvas: OffscreenCanvas;
      viewW: number;
      viewH: number;
      scale: number;
      lowPerfMode: boolean;
      antiAliasing?: boolean;
      arenaTheme: ArenaThemeId;
      foodTheme: FoodThemeId;
    }
  | {
      type: 'resize';
      viewW: number;
      viewH: number;
      scale: number;
      lowPerfMode: boolean;
      antiAliasing?: boolean;
    }
  | {
      type: 'theme';
      arenaTheme: ArenaThemeId;
      foodTheme: FoodThemeId;
    }
  | {
      type: 'registerStyle';
      style: WorkerWormStyle;
    }
  | WorkerFramePayload
  | { type: 'dispose' };

export type WorkerOutMessage =
  | { type: 'ready' }
  | { type: 'frameDone' }
  | { type: 'error'; message: string };

const FOOD_PALETTES: Record<FoodThemeId, string[]> = {
  classic: ['#ffcf33', '#ff4d6d', '#ff7b29', '#70e000', '#ff99c8', '#4cc9f0', '#b5179e', '#f77f00'],
  candy: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff70a6', '#00f5d4', '#ff9f1c'],
  glow: ['#4cc9f0', '#b5179e', '#7209b7', '#f72585', '#4895ef', '#80ffdb', '#ffe66d', '#ff70a6'],
  mushroom: ['#ff5c8a', '#9d4edd', '#00bbf9', '#00f5d4', '#fee440', '#ff9e00', '#72efdd', '#c77dff'],
};

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let viewW = 960;
let viewH = 540;
let scale = 1;
let lowPerfMode = false;
let antiAliasing = true;
let currentArenaTheme: ArenaThemeId = 'classic_blue';
let currentFoodTheme: FoodThemeId = 'classic';

let floorPattern: CanvasPattern | null = null;
const styles = new Map<number, WorkerWormStyle>();
const segmentStamps = new Map<string, OffscreenCanvas[]>();
const foodStamps = new Map<string, OffscreenCanvas[]>();
const glowStamps = new Map<string, OffscreenCanvas>();
let coinStamp: OffscreenCanvas | null = null;
let bigCoinStamp: OffscreenCanvas | null = null;
let chestStamp: OffscreenCanvas | null = null;
let rockStamp: OffscreenCanvas | null = null;
let logStamp: OffscreenCanvas | null = null;
const potionStamps = new Map<PotionType, OffscreenCanvas>();

function makeOffscreen(w: number, h: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  return [c, g];
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function syncDimensions(): void {
  if (!canvas || !ctx) return;
  const dw = Math.max(1, Math.floor(viewW * scale));
  const dh = Math.max(1, Math.floor(viewH * scale));
  if (canvas.width !== dw || canvas.height !== dh) {
    canvas.width = dw;
    canvas.height = dh;
  }
  try {
    const smooth = antiAliasing && !lowPerfMode && scale >= 0.85;
    ctx.imageSmoothingEnabled = smooth;
    ctx.imageSmoothingQuality = smooth ? 'high' : 'low';
  } catch {
    // Ignore unsupported quality hints
  }
}

function buildFloorPattern(themeId: ArenaThemeId): void {
  if (!ctx) return;
  currentArenaTheme = themeId;
  const theme = ARENA_THEMES[themeId] ?? ARENA_THEMES.classic_blue;
  const size = 256;
  const [tile, g] = makeOffscreen(size, size);
  g.fillStyle = theme.bg;
  g.fillRect(0, 0, size, size);

  g.fillStyle = theme.accent;
  if (theme.gridType === 'hex' || theme.gridType === 'checks') {
    g.strokeStyle = theme.accent;
    g.globalAlpha = 0.28;
    g.lineWidth = 2;
    const step = 64;
    for (let x = 0; x <= size; x += step) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, size);
      g.stroke();
    }
    for (let y = 0; y <= size; y += step) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(size, y);
      g.stroke();
    }
  } else {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 6;
      g.globalAlpha = 0.16 + rand() * 0.24;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  try {
    floorPattern = ctx.createPattern(tile, 'repeat');
  } catch {
    floorPattern = null;
  }
}

function getFoodStamps(themeId: FoodThemeId): OffscreenCanvas[] {
  const existing = foodStamps.get(themeId);
  if (existing) return existing;
  const colors = FOOD_PALETTES[themeId] ?? FOOD_PALETTES.classic;
  const list: OffscreenCanvas[] = [];
  for (let i = 0; i < colors.length; i++) {
    const size = 36;
    const [c, g] = makeOffscreen(size, size);
    const cx = size * 0.5;
    // Soft shadow
    g.fillStyle = 'rgba(0, 10, 28, 0.26)';
    g.beginPath();
    g.arc(cx + 1, cx + 2.5, 11.5, 0, Math.PI * 2);
    g.fill();
    // Glossy body
    const grad = g.createRadialGradient(cx - 3.5, cx - 4, 1.5, cx, cx, 12);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, colors[i]);
    grad.addColorStop(1, colors[i]);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cx, 11.5, 0, Math.PI * 2);
    g.fill();
    // Rim highlight
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.ellipse(cx - 3.5, cx - 3.5, 3.2, 2, -0.5, 0, Math.PI * 2);
    g.fill();
    list.push(c);
  }
  foodStamps.set(themeId, list);
  return list;
}

function ensureStaticStamps(): void {
  if (!coinStamp) {
    const [c, g] = makeOffscreen(36, 36);
    g.fillStyle = '#c47b00';
    g.beginPath();
    g.arc(18, 19.5, 13, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(14, 13, 2, 18, 18, 13);
    grad.addColorStop(0, '#fff7a8');
    grad.addColorStop(0.55, '#ffc414');
    grad.addColorStop(1, '#d98400');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(18, 18, 12.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#ffe97a';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(18, 18, 8.8, 0, Math.PI * 2);
    g.stroke();
    coinStamp = c;
  }
  if (!bigCoinStamp) {
    const [c, g] = makeOffscreen(56, 56);
    g.fillStyle = 'rgba(255, 220, 64, 0.24)';
    g.beginPath();
    g.arc(28, 28, 26, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(22, 20, 3, 28, 28, 20);
    grad.addColorStop(0, '#fff9b8');
    grad.addColorStop(0.55, '#ffca18');
    grad.addColorStop(1, '#c97200');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(28, 28, 20, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#fff199';
    g.lineWidth = 2.6;
    g.beginPath();
    g.arc(28, 28, 14.5, 0, Math.PI * 2);
    g.stroke();
    bigCoinStamp = c;
  }
  if (!chestStamp) {
    const [c, g] = makeOffscreen(64, 64);
    g.fillStyle = 'rgba(255, 210, 64, 0.22)';
    g.beginPath();
    g.arc(32, 32, 29, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#8b4513';
    g.fillRect(14, 22, 36, 26);
    g.fillStyle = '#b55e1c';
    g.fillRect(14, 16, 36, 12);
    g.strokeStyle = '#ffd43b';
    g.lineWidth = 3;
    g.strokeRect(14, 16, 36, 32);
    g.fillStyle = '#ffe838';
    g.fillRect(28, 25, 8, 9);
    chestStamp = c;
  }
  if (!rockStamp) {
    const [c, g] = makeOffscreen(72, 72);
    const grad = g.createRadialGradient(28, 24, 4, 36, 36, 28);
    grad.addColorStop(0, '#7888a6');
    grad.addColorStop(0.65, '#46536b');
    grad.addColorStop(1, '#262f40');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(36, 36, 27, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#1b2230';
    g.lineWidth = 3;
    g.stroke();
    rockStamp = c;
  }
  if (!logStamp) {
    const [c, g] = makeOffscreen(72, 72);
    const grad = g.createRadialGradient(30, 26, 4, 36, 36, 26);
    grad.addColorStop(0, '#8a5533');
    grad.addColorStop(0.7, '#5c3318');
    grad.addColorStop(1, '#361b0b');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(36, 36, 25, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#c9d4e8';
    g.lineWidth = 2.5;
    g.stroke();
    logStamp = c;
  }
}

function getPotionStamp(type: PotionType): OffscreenCanvas {
  const existing = potionStamps.get(type);
  if (existing) return existing;
  const info = POTION_INFO[type];
  const color = info?.color || '#4cc9f0';
  const [c, g] = makeOffscreen(52, 52);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.beginPath();
  g.arc(26, 26, 23, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(26, 29, 14, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.2;
  g.stroke();
  g.fillStyle = '#d9e8ff';
  g.fillRect(21, 10, 10, 7);
  g.fillStyle = '#c47b2b';
  g.fillRect(22, 7, 8, 4);
  potionStamps.set(type, c);
  return c;
}

function getGlowStamp(color: string): OffscreenCanvas {
  const existing = glowStamps.get(color);
  if (existing) return existing;
  const [c, g] = makeOffscreen(20, 20);
  const grad = g.createRadialGradient(10, 10, 1, 10, 10, 10);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(10, 10, 10, 0, Math.PI * 2);
  g.fill();
  glowStamps.set(color, c);
  return c;
}

function getWormStamps(style: WorkerWormStyle): OffscreenCanvas[] {
  const key = `${style.primary}_${style.secondary}_${style.accent}_${style.pattern}`;
  const existing = segmentStamps.get(key);
  if (existing) return existing;

  const size = 52;
  const cx = size * 0.5;
  const r = 21;
  const list: OffscreenCanvas[] = [];
  const rainbow = ['#ff4d6d', '#ffbe0b', '#38b000', '#3a86ff'];

  for (let v = 0; v < 4; v++) {
    const [c, g] = makeOffscreen(size, size);
    // Subtle dark drop rim
    g.fillStyle = 'rgba(0, 8, 24, 0.28)';
    g.beginPath();
    g.arc(cx + 1, cx + 2, r, 0, Math.PI * 2);
    g.fill();

    let baseColor = style.primary;
    if (style.pattern === 'rainbow') {
      baseColor = rainbow[v & 3];
    } else if (style.pattern === 'stripe' || style.pattern === 'rings' || style.pattern === 'zigzag') {
      baseColor = (v & 1) === 0 ? style.primary : style.secondary;
    } else if ((style.pattern === 'festive' || style.pattern === 'patchwork') && v === 2) {
      baseColor = style.accent;
    } else if (v === 3 && style.secondary) {
      baseColor = style.secondary;
    }

    g.fillStyle = baseColor;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();

    // 3D spherical shading
    const shade = g.createRadialGradient(cx - 6, cx - 7, 2, cx, cx, r);
    shade.addColorStop(0, 'rgba(255,255,255,0.46)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = shade;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();

    if (style.pattern === 'spots' && (v & 1) === 0) {
      g.fillStyle = style.accent;
      g.globalAlpha = 0.65;
      g.beginPath();
      g.arc(cx + 4, cx - 3, 4.5, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    }

    list.push(c);
  }
  segmentStamps.set(key, list);
  return list;
}

function drawFace(
  g: OffscreenCanvasRenderingContext2D,
  r: number,
  style: WorkerWormStyle,
  lookDiff: number,
  chomp: number
): void {
  const eyeX = r * 0.34;
  const eyeY = r * 0.4;
  const eyeR = r * 0.32;
  const pupilShiftX = Math.cos(lookDiff) * eyeR * 0.28 + eyeR * 0.14;
  const pupilShiftY = Math.sin(lookDiff) * eyeR * 0.32;

  // Sclera
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(eyeX, -eyeY, eyeR, 0, Math.PI * 2);
  g.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
  g.fill();

  // Pupils
  g.fillStyle = '#0c1324';
  const pR = eyeR * 0.54;
  g.beginPath();
  g.arc(eyeX + pupilShiftX, -eyeY + pupilShiftY, pR, 0, Math.PI * 2);
  g.arc(eyeX + pupilShiftX, eyeY + pupilShiftY, pR, 0, Math.PI * 2);
  g.fill();

  // Eye glint
  g.fillStyle = '#ffffff';
  const gR = pR * 0.36;
  g.beginPath();
  g.arc(eyeX + pupilShiftX - gR, -eyeY + pupilShiftY - gR, gR, 0, Math.PI * 2);
  g.arc(eyeX + pupilShiftX - gR, eyeY + pupilShiftY - gR, gR, 0, Math.PI * 2);
  g.fill();

  // Simple expressive mouth when chomping or smiling
  if (chomp > 0.12) {
    g.fillStyle = '#3b0918';
    g.beginPath();
    g.ellipse(r * 0.72, 0, r * 0.18 * (0.6 + chomp), r * 0.24 * (0.6 + chomp), 0, 0, Math.PI * 2);
    g.fill();
  }

  // Optional crown accessory
  if (style.accessory === 'crown') {
    g.fillStyle = '#ffd43b';
    g.beginPath();
    g.moveTo(-r * 0.15, -r * 0.38);
    g.lineTo(-r * 0.55, -r * 0.25);
    g.lineTo(-r * 0.35, 0);
    g.lineTo(-r * 0.55, r * 0.25);
    g.lineTo(-r * 0.15, r * 0.38);
    g.closePath();
    g.fill();
  }
}

function renderFrame(f: WorkerFramePayload): void {
  if (!ctx) return;
  const g = ctx;
  const halfWorld = f.worldSize * 0.5;
  const isLow = f.lowPerfMode || f.highPerfMode;

  g.save();
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.fillStyle = '#09162e';
  g.fillRect(0, 0, viewW, viewH);

  g.translate(viewW * 0.5 + f.shakeX, viewH * 0.5 + f.shakeY);
  g.scale(f.camZoom, f.camZoom);
  g.translate(-f.camX, -f.camY);

  const pad = 120;
  const halfVW = (viewW * 0.5) / f.camZoom + pad;
  const halfVH = (viewH * 0.5) / f.camZoom + pad;
  const minX = f.camX - halfVW;
  const maxX = f.camX + halfVW;
  const minY = f.camY - halfVH;
  const maxY = f.camY + halfVH;

  // 1. Floor
  const fx0 = Math.max(-halfWorld, minX);
  const fy0 = Math.max(-halfWorld, minY);
  const fx1 = Math.min(halfWorld, maxX);
  const fy1 = Math.min(halfWorld, maxY);
  if (fx1 > fx0 && fy1 > fy0) {
    g.fillStyle = f.solidFloor || f.highPerfMode ? f.themeBg : floorPattern || f.themeBg;
    g.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
  }

  // 2. Arena border wall (only if visible)
  if (
    minX <= -halfWorld + 50 ||
    maxX >= halfWorld - 50 ||
    minY <= -halfWorld + 50 ||
    maxY >= halfWorld - 50
  ) {
    if (!isLow) {
      g.strokeStyle = 'rgba(255, 62, 62, 0.35)';
      g.lineWidth = 42;
      g.strokeRect(-halfWorld, -halfWorld, f.worldSize, f.worldSize);
    }
    g.strokeStyle = '#ff3b47';
    g.lineWidth = isLow ? 14 : 10;
    g.strokeRect(-halfWorld, -halfWorld, f.worldSize, f.worldSize);
  }

  ensureStaticStamps();

  // 3. Dungeon obstacles
  for (let i = 0; i < f.obstacles.length; i++) {
    const obs = f.obstacles[i];
    const img = obs.kind === 'rock' ? rockStamp! : logStamp!;
    const s = obs.size | 0;
    g.drawImage(img, (obs.x - s * 0.5) | 0, (obs.y - s * 0.5) | 0, s, s);
  }

  // 4. Foods & Coins
  const fStamps = getFoodStamps(currentFoodTheme);
  const fStampLen = fStamps.length;
  const foods = f.foods;
  for (let i = 0; i < f.foodCount; i++) {
    const base = i * 4;
    const x = foods[base];
    const y = foods[base + 1];
    const s = foods[base + 2] | 0;
    const kind = foods[base + 3] | 0;
    const hs = s * 0.5;
    if (kind === -2) {
      g.drawImage(bigCoinStamp!, (x - hs) | 0, (y - hs) | 0, s, s);
    } else if (kind === -1) {
      g.drawImage(coinStamp!, (x - hs) | 0, (y - hs) | 0, s, s);
    } else {
      g.drawImage(fStamps[kind % fStampLen], (x - hs) | 0, (y - hs) | 0, s, s);
    }
  }

  const useBloom = Boolean(f.bloomGlow) && !f.highPerfMode;
  const useShadows = Boolean(f.dynamicShadows) && !f.highPerfMode;

  // 5. Potions
  for (let i = 0; i < f.potions.length; i++) {
    const p = f.potions[i];
    const img = getPotionStamp(p.type);
    const s = p.size | 0;
    if (useBloom) {
      const gs = (s * 1.55) | 0;
      g.globalAlpha = 0.34;
      g.drawImage(getGlowStamp(POTION_INFO[p.type].color), (p.x - gs * 0.5) | 0, (p.y - gs * 0.5) | 0, gs, gs);
      g.globalAlpha = 1;
    }
    g.drawImage(img, (p.x - s * 0.5) | 0, (p.y - s * 0.5) | 0, s, s);
  }

  // 6. Chests
  const chests = f.chests;
  for (let i = 0; i < f.chestCount; i++) {
    const base = i * 3;
    const x = chests[base];
    const y = chests[base + 1];
    const s = chests[base + 2] | 0;
    if (useShadows) {
      g.fillStyle = 'rgba(0, 8, 24, 0.34)';
      g.beginPath();
      g.ellipse(x + 4, y + s * 0.28, s * 0.42, s * 0.22, 0, 0, Math.PI * 2);
      g.fill();
    }
    if (useBloom) {
      const gs = (s * 1.6) | 0;
      g.globalAlpha = 0.36;
      g.drawImage(getGlowStamp('#ffe14d'), (x - gs * 0.5) | 0, (y - gs * 0.5) | 0, gs, gs);
      g.globalAlpha = 1;
    }
    g.drawImage(chestStamp!, (x - s * 0.5) | 0, (y - s * 0.5) | 0, s, s);
  }

  // 7. Movement dust trails (completely skipped in High-Performance Mode!)
  if (!f.highPerfMode && f.trailCount > 0) {
    const trails = f.trails;
    let lastA = -1;
    for (let i = 0; i < f.trailCount; i++) {
      const base = i * 5;
      const x = trails[base];
      const y = trails[base + 1];
      const d = trails[base + 2] | 0;
      const a = trails[base + 3];
      const cIdx = trails[base + 4] | 0;
      const color = f.trailColors[cIdx] || '#ffe838';
      if (a !== lastA) {
        g.globalAlpha = a;
        lastA = a;
      }
      const hs = d * 0.5;
      g.drawImage(getGlowStamp(color), (x - hs) | 0, (y - hs) | 0, d, d);
    }
    g.globalAlpha = 1;
  }

  // 8. Worms
  const pts = f.wormPts;
  const wavePhase = f.worldTime * 14;
  for (let wi = 0; wi < f.worms.length; wi++) {
    const w = f.worms[wi];
    const style = styles.get(w.id);
    if (!style || w.ptsCount === 0) continue;
    const stamps = getWormStamps(style);
    const r = w.radius;
    const drawD = r * 2.46;
    const halfD = drawD * 0.5;

    if (w.shieldAlpha < 0.99) {
      g.globalAlpha = w.shieldAlpha;
    }

    // Soft grounded drop shadow pass for 2.5D depth (when Dynamic Shadows enabled)
    if (useShadows) {
      const prevA = g.globalAlpha;
      g.globalAlpha = w.shieldAlpha < 0.99 ? 0.14 : 0.26;
      g.fillStyle = '#030814';
      const offX = Math.max(4, r * 0.28);
      const offY = Math.max(6, r * 0.42);
      const shStep = w.ptsCount > 36 ? 2 : 1;
      for (let i = w.ptsCount - 1; i >= 0; i -= shStep) {
        const pi = (w.ptsOffset + i) * 2;
        g.beginPath();
        g.arc(pts[pi] + offX, pts[pi + 1] + offY, r * 0.96, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = prevA;
    }

    // Upgrade aura & Ultra bloom halo (skipped in High-Performance Mode!)
    if ((w.hasAura || (useBloom && (w.activeBoost || style.isPlayer))) && !f.highPerfMode) {
      const auraR = r * (w.activeBoost && useBloom ? 1.72 : 1.44);
      const prevA = g.globalAlpha;
      const glowColor = w.hasSpeedBuff ? '#45ffd6' : style.accent || style.primary || '#ffe838';
      const glowImg = getGlowStamp(glowColor);
      const gd = (auraR * 2.2) | 0;
      const hgd = gd * 0.5;
      g.globalAlpha = w.shieldAlpha < 0.99 ? 0.14 : w.activeBoost && useBloom ? 0.34 : 0.22;
      const aStep = useBloom ? 2 : 3;
      for (let i = w.ptsCount - 1; i >= 0; i -= aStep) {
        const pi = (w.ptsOffset + i) * 2;
        g.drawImage(glowImg, (pts[pi] - hgd) | 0, (pts[pi + 1] - hgd) | 0, gd, gd);
      }
      g.globalAlpha = prevA;
    }

    // Body segments tail -> head
    for (let i = w.ptsCount - 1; i >= 0; i--) {
      const pi = (w.ptsOffset + i) * 2;
      const px = pts[pi];
      const py = pts[pi + 1];
      let sc = 1;
      if (i > w.ptsCount - 4 && w.ptsCount > 5) {
        sc = 0.72 + ((w.ptsCount - 1 - i) / 3) * 0.28;
      } else if (i === 0 && w.chomp > 0) {
        sc = 1 + w.chomp * 0.08;
      }
      const d = (drawD * sc) | 0;
      const hd = halfD * sc;
      g.drawImage(stamps[i & 3], (px - hd) | 0, (py - hd) | 0, d, d);

      // Boost shimmer bloom (skipped in High-Performance Mode!)
      if (w.activeBoost && !f.highPerfMode && !f.lowPerfMode && (i & 3) === 0) {
        if (Math.sin(wavePhase - i * 0.65) > 0.42) {
          g.fillStyle = w.hasSpeedBuff
            ? 'rgba(120, 255, 220, 0.28)'
            : 'rgba(255, 245, 180, 0.24)';
          g.beginPath();
          g.arc(px, py, r * sc * 0.88, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    // Head face
    const hIdx = w.ptsOffset * 2;
    const hx = pts[hIdx];
    const hy = pts[hIdx + 1];
    g.save();
    g.translate(hx, hy);
    g.rotate(w.angle);
    const lookDiff = Math.max(-0.8, Math.min(0.8, normalizeAngle(w.targetAngle - w.angle)));
    drawFace(g, r * (1 + w.chomp * 0.06), style, lookDiff, w.chomp);
    g.restore();

    // Magnet ring indicator
    if (w.hasMagnetBuff) {
      g.strokeStyle = 'rgba(100, 225, 255, 0.55)';
      g.lineWidth = 2.5;
      const mr = r + 14;
      const sa = f.worldTime * 4;
      g.beginPath();
      g.arc(hx, hy, mr, sa, sa + 1.1);
      g.stroke();
    }

    // Emote bubble
    if (w.emoteEmoji) {
      g.font = '20px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(w.emoteEmoji, hx, hy - r - 28);
    }

    // Nameplate
    if (!style.isPlayer) {
      g.font = '800 11px Nunito, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      g.fillStyle = 'rgba(0,0,0,0.72)';
      g.fillText(style.name, (hx + 1) | 0, (hy - r - 8) | 0);
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.fillText(style.name, hx | 0, (hy - r - 9) | 0);
    }

    if (w.shieldAlpha < 0.99) {
      g.globalAlpha = 1;
    }
  }

  // Player forward direction arrow
  if (f.playerArrow) {
    const a = f.playerArrow;
    g.save();
    g.translate(a.x, a.y);
    g.rotate(a.angle);
    const dist = a.radius + 14;
    g.fillStyle = 'rgba(255, 255, 255, 0.72)';
    g.beginPath();
    g.moveTo(dist + 9, 0);
    g.lineTo(dist - 1, -5.5);
    g.lineTo(dist - 1, 5.5);
    g.closePath();
    g.fill();
    g.restore();
  }

  // Radar pointers
  if (f.radars && f.radars.length > 0) {
    for (let i = 0; i < f.radars.length; i++) {
      const rp = f.radars[i];
      g.save();
      g.translate(rp.x, rp.y);
      g.rotate(rp.angle);
      g.fillStyle = rp.color;
      g.beginPath();
      g.moveTo(10, 0);
      g.lineTo(-4, -5);
      g.lineTo(-4, 5);
      g.closePath();
      g.fill();
      g.restore();
    }
  }

  // 9. Burst particles (skipped in High-Performance Mode!)
  if (!f.highPerfMode && f.particleCount > 0) {
    const parts = f.particles;
    for (let i = 0; i < f.particleCount; i++) {
      const base = i * 5;
      const px = parts[base];
      const py = parts[base + 1];
      const sz = parts[base + 2];
      const alpha = parts[base + 3];
      const isCoin = parts[base + 4] > 0.5;
      g.globalAlpha = alpha;
      if (isCoin) {
        const s = (sz * 1.9) | 0;
        g.drawImage(coinStamp!, (px - s * 0.5) | 0, (py - s * 0.5) | 0, s, s);
      } else {
        g.fillStyle = f.particleColors[i] || '#ffe838';
        const d = (sz * 2) | 0;
        g.fillRect((px - sz) | 0, (py - sz) | 0, d, d);
      }
    }
    g.globalAlpha = 1;
  }

  // 10. Floating popups
  if (f.popups.length > 0) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let lastSz = -1;
    for (let i = 0; i < f.popups.length; i++) {
      const pop = f.popups[i];
      g.globalAlpha = pop.alpha;
      if (pop.size !== lastSz) {
        g.font = `900 ${pop.size}px Nunito, sans-serif`;
        lastSz = pop.size;
      }
      g.fillStyle = 'rgba(0, 12, 30, 0.85)';
      g.fillText(pop.text, (pop.x + 1.5) | 0, (pop.y + 1.5) | 0);
      g.fillStyle = pop.color;
      g.fillText(pop.text, pop.x | 0, pop.y | 0);
    }
    g.globalAlpha = 1;
  }

  g.restore();

  // 11. Screen-space Ambient Lighting & Vignette (opt-in for higher-end devices)
  if (f.ambientLighting && !f.highPerfMode) {
    g.save();
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const cx = viewW * 0.5;
    const cy = viewH * 0.5;
    const outerR = Math.hypot(cx, cy) * 1.05;
    const vig = g.createRadialGradient(cx, cy, outerR * 0.36, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    vig.addColorStop(0.62, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 8, 28, 0.44)');
    g.fillStyle = vig;
    g.fillRect(0, 0, viewW, viewH);
    g.restore();
  }
}

const workerScope = self as unknown as DedicatedWorkerGlobalScope;

workerScope.onmessage = (ev: MessageEvent<WorkerInMessage>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'init': {
        canvas = msg.canvas;
        ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
        if (!ctx) {
          workerScope.postMessage({ type: 'error', message: 'Worker 2D context unavailable' } satisfies WorkerOutMessage);
          return;
        }
        viewW = msg.viewW;
        viewH = msg.viewH;
        scale = msg.scale;
        lowPerfMode = msg.lowPerfMode;
        antiAliasing = msg.antiAliasing !== undefined ? msg.antiAliasing : !msg.lowPerfMode;
        currentFoodTheme = msg.foodTheme;
        syncDimensions();
        buildFloorPattern(msg.arenaTheme);
        ensureStaticStamps();
        workerScope.postMessage({ type: 'ready' } satisfies WorkerOutMessage);
        break;
      }
      case 'resize': {
        viewW = msg.viewW;
        viewH = msg.viewH;
        scale = msg.scale;
        lowPerfMode = msg.lowPerfMode;
        antiAliasing = msg.antiAliasing !== undefined ? msg.antiAliasing : !msg.lowPerfMode;
        syncDimensions();
        break;
      }
      case 'theme': {
        currentFoodTheme = msg.foodTheme;
        if (msg.arenaTheme !== currentArenaTheme) {
          buildFloorPattern(msg.arenaTheme);
        }
        break;
      }
      case 'registerStyle': {
        styles.set(msg.style.id, msg.style);
        break;
      }
      case 'frame': {
        renderFrame(msg);
        workerScope.postMessage({ type: 'frameDone' } satisfies WorkerOutMessage);
        break;
      }
      case 'dispose': {
        styles.clear();
        segmentStamps.clear();
        foodStamps.clear();
        glowStamps.clear();
        potionStamps.clear();
        floorPattern = null;
        ctx = null;
        canvas = null;
        break;
      }
    }
  } catch (err) {
    workerScope.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Worker render error',
    } satisfies WorkerOutMessage);
  }
};
