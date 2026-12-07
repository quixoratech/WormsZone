import { ARENA_THEMES, POTION_INFO, POTION_LIST } from './data';
import type {
  ArenaThemeId,
  EyeStyle,
  FoodThemeId,
  MouthStyle,
  PotionType,
  WormSkin,
} from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export interface SpriteCache {
  foods: Record<FoodThemeId, HTMLCanvasElement[]>;
  coin: HTMLCanvasElement;
  bigCoin: HTMLCanvasElement;
  potions: Record<PotionType, HTMLCanvasElement>;
  rockObstacle: HTMLCanvasElement;
  logObstacle: HTMLCanvasElement;
  chest: HTMLCanvasElement;
  floorPatterns: Partial<Record<ArenaThemeId, HTMLCanvasElement>>;
  segmentStamps: Map<string, HTMLCanvasElement[]>;
}

let cachedSprites: SpriteCache | null = null;

function drawClassicFood(index: number): HTMLCanvasElement {
  const size = 56;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Soft contact shadow baked once (zero runtime cost!)
  ctx.fillStyle = 'rgba(0, 12, 32, 0.26)';
  ctx.beginPath();
  ctx.ellipse(cx + 2, cy + 5, 19, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);

  switch (index % 12) {
    case 0: {
      // Cheese wedge
      ctx.fillStyle = '#e68a00';
      ctx.beginPath();
      ctx.moveTo(-18, 6);
      ctx.lineTo(18, 12);
      ctx.lineTo(18, 1);
      ctx.lineTo(-18, -5);
      ctx.closePath();
      ctx.fill();

      const g = ctx.createLinearGradient(-16, -16, 18, 10);
      g.addColorStop(0, '#ffe44d');
      g.addColorStop(1, '#ffa800');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-18, -5);
      ctx.lineTo(4, -18);
      ctx.lineTo(18, 1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9e5400';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#d47400';
      [[-4, -6, 3.2], [7, -4, 2.5], [1, 4, 2.4], [-9, 2, 2]].forEach(([x, y, r]) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 1: {
      // Red Cherries
      ctx.strokeStyle = '#6b3e1b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.quadraticCurveTo(-4, -12, 2, -17);
      ctx.quadraticCurveTo(8, -10, 9, 4);
      ctx.stroke();

      ctx.fillStyle = '#47c92a';
      ctx.beginPath();
      ctx.ellipse(-3, -15, 7, 3.5, -0.4, 0, Math.PI * 2);
      ctx.fill();

      [[-8, 9], [9, 6]].forEach(([x, y]) => {
        const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 10);
        g.addColorStop(0, '#ff667a');
        g.addColorStop(0.55, '#d60b26');
        g.addColorStop(1, '#7a0010');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.ellipse(x - 3.2, y - 3.2, 2.8, 1.7, -0.6, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 2: {
      // Carrot
      ctx.rotate(-0.55);
      ctx.fillStyle = '#2ecc40';
      ctx.beginPath();
      ctx.ellipse(-16, -4, 7, 3.2, -0.4, 0, Math.PI * 2);
      ctx.ellipse(-16, 4, 7, 3.2, 0.4, 0, Math.PI * 2);
      ctx.ellipse(-18, 0, 7, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createLinearGradient(0, -10, 0, 10);
      g.addColorStop(0, '#ffaa2b');
      g.addColorStop(0.6, '#ff6d00');
      g.addColorStop(1, '#b83d00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-12, -9);
      ctx.quadraticCurveTo(6, -7, 19, 0);
      ctx.quadraticCurveTo(6, 7, -12, 9);
      ctx.quadraticCurveTo(-15, 0, -12, -9);
      ctx.fill();
      ctx.strokeStyle = '#9e3300';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(130,36,0,0.5)';
      ctx.beginPath();
      ctx.moveTo(-5, -6);
      ctx.lineTo(-5, -1);
      ctx.moveTo(3, 1);
      ctx.lineTo(3, 5);
      ctx.stroke();
      break;
    }
    case 3: {
      // Broccoli
      ctx.fillStyle = '#7bd43b';
      ctx.beginPath();
      ctx.roundRect(-5, 3, 10, 15, 4);
      ctx.fill();
      const puffs = [[-10, -2, 8], [10, -2, 8], [0, -9, 9.5], [-6, -9, 7.5], [6, -9, 7.5], [0, 0, 8.5]];
      puffs.forEach(([x, y, r]) => {
        const g = ctx.createRadialGradient(x - 2, y - 3, 1, x, y, r);
        g.addColorStop(0, '#9cf03c');
        g.addColorStop(0.6, '#3fb81c');
        g.addColorStop(1, '#1d6e09');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 4: {
      // Waffle Sandwich
      ctx.fillStyle = '#fff6e0';
      ctx.beginPath();
      ctx.arc(0, 3, 16, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createRadialGradient(-4, -5, 2, 0, -1, 16);
      g.addColorStop(0, '#ffd452');
      g.addColorStop(0.7, '#e08b14');
      g.addColorStop(1, '#9c5200');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -1, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 56, 0, 0.55)';
      ctx.lineWidth = 1.6;
      for (let d = -9; d <= 9; d += 6) {
        ctx.beginPath();
        ctx.moveTo(d, -13);
        ctx.lineTo(d, 11);
        ctx.moveTo(-13, d - 1);
        ctx.lineTo(13, d - 1);
        ctx.stroke();
      }
      break;
    }
    case 5: {
      // Toast Slice
      ctx.fillStyle = '#c46c19';
      ctx.beginPath();
      ctx.roundRect(-15, -13, 30, 28, 7);
      ctx.fill();
      ctx.fillStyle = '#ffe5ad';
      ctx.beginPath();
      ctx.roundRect(-11.5, -9.5, 23, 21, 5);
      ctx.fill();
      ctx.fillStyle = '#f5cb78';
      ctx.beginPath();
      ctx.arc(-4, -2, 2.2, 0, Math.PI * 2);
      ctx.arc(5, 3, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 6: {
      // Pumpkin
      for (const ox of [-9, 9, -4, 4, 0]) {
        const g = ctx.createRadialGradient(ox - 2, -6, 1, ox, 2, 13);
        g.addColorStop(0, '#ffae33');
        g.addColorStop(0.65, '#f05a00');
        g.addColorStop(1, '#992d00');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(ox, 2, 7.5, 13.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#53a61e';
      ctx.beginPath();
      ctx.roundRect(-3, -17, 6, 8, 2);
      ctx.fill();
      break;
    }
    case 7: {
      // Red Tomato
      const g = ctx.createRadialGradient(-5, -5, 2, 0, 2, 17);
      g.addColorStop(0, '#ff7369');
      g.addColorStop(0.55, '#eb1e1e');
      g.addColorStop(1, '#8c0606');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-6, -4, 4.5, 2.5, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2eb82e';
      for (let a = 0; a < 5; a++) {
        ctx.save();
        ctx.translate(0, -10);
        ctx.rotate((a * Math.PI * 2) / 5);
        ctx.beginPath();
        ctx.ellipse(4, 0, 5, 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case 8: {
      // Green Apple
      const g = ctx.createRadialGradient(-5, -5, 2, 0, 2, 16);
      g.addColorStop(0, '#e6ff66');
      g.addColorStop(0.6, '#90cf15');
      g.addColorStop(1, '#4c7a06');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 2, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.ellipse(-5, -4, 4, 2.2, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5c3614';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(2, -17);
      ctx.stroke();
      break;
    }
    case 9: {
      // Kiwi Slice
      ctx.fillStyle = '#7a5228';
      ctx.beginPath();
      ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
      ctx.fill();
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 14.5);
      g.addColorStop(0, '#e8f7b5');
      g.addColorStop(0.35, '#89d420');
      g.addColorStop(1, '#3d820c');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 14.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f290c';
      for (let a = 0; a < 10; a++) {
        const ang = (a * Math.PI * 2) / 10;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 7.5, Math.sin(ang) * 7.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 10: {
      // Cake Slice with Cherry
      ctx.fillStyle = '#5e2b18';
      ctx.beginPath();
      ctx.moveTo(-16, 2);
      ctx.lineTo(16, 12);
      ctx.lineTo(16, 0);
      ctx.lineTo(-16, -6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd1dc';
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.lineTo(6, -16);
      ctx.lineTo(16, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff5f7';
      ctx.fillRect(-12, 0, 24, 3);
      ctx.fillStyle = '#e61938';
      ctx.beginPath();
      ctx.arc(2, -10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      // Sandwich with Olive
      ctx.fillStyle = '#2eb82e';
      ctx.beginPath();
      ctx.roundRect(-15, -8, 30, 22, 5);
      ctx.fill();
      ctx.fillStyle = '#e08e26';
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#ffd88a';
      ctx.beginPath();
      ctx.roundRect(-11, -11, 22, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#6da61b';
      ctx.beginPath();
      ctx.arc(0, -3, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d92626';
      ctx.beginPath();
      ctx.arc(0, -3, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
  return c;
}

function drawCandyFood(index: number): HTMLCanvasElement {
  const palette = ['#ff3b5c', '#ff9f1c', '#2ec4b6', '#3a86ff', '#9b5de5', '#52d638'];
  const col = palette[index % palette.length];
  const size = 50;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.arc(cx + 1, cy + 4, 15, 0, Math.PI * 2);
  ctx.fill();

  const g = ctx.createRadialGradient(cx - 5, cy - 6, 2, cx, cy, 16);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.28, col);
  g.addColorStop(1, '#1c1530');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.fill();

  // Tiny ears
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(cx - 10, cy - 11, 4.5, 0, Math.PI * 2);
  ctx.arc(cx + 10, cy - 11, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Cute face
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(cx - 4.5, cy - 2, 4, 0, Math.PI * 2);
  ctx.arc(cx + 4.5, cy - 2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(cx - 4, cy - 2, 2, 0, Math.PI * 2);
  ctx.arc(cx + 5, cy - 2, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy + 3, 5, 0.15, Math.PI - 0.15);
  ctx.stroke();

  return c;
}

function drawGlowFood(index: number): HTMLCanvasElement {
  const palette = ['#33ffe6', '#ffe833', '#ff52b8', '#5cff47', '#ff8c2b', '#5ea6ff'];
  const col = palette[index % palette.length];
  const size = 44;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const g = ctx.createRadialGradient(cx, cx, 2, cx, cx, 20);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.32, col);
  g.addColorStop(0.65, col + '66');
  g.addColorStop(1, col + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cx, 20, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function drawMushroomFood(index: number): HTMLCanvasElement {
  const caps = ['#ff36a3', '#29d8ff', '#a23bff', '#ff7b1c', '#74eb26', '#ff2e4c'];
  const cap = caps[index % caps.length];
  const size = 56;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((index % 5) - 2) * 0.18);

  // Glow
  const glow = ctx.createRadialGradient(0, -4, 3, 0, 0, 23);
  glow.addColorStop(0, cap + '66');
  glow.addColorStop(1, cap + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 23, 0, Math.PI * 2);
  ctx.fill();

  // Stem
  ctx.fillStyle = '#e8e4ff';
  ctx.beginPath();
  ctx.roundRect(-6, -1, 12, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#b9b4e6';
  ctx.fillRect(1, 0, 4.5, 16);

  // Cap
  const g = ctx.createRadialGradient(-4, -10, 2, 0, -4, 17);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.28, cap);
  g.addColorStop(1, '#260b3d');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -4, 16.5, 12, 0, Math.PI, Math.PI * 2);
  ctx.quadraticCurveTo(16, 4, 0, 3);
  ctx.quadraticCurveTo(-16, 4, -16.5, -4);
  ctx.fill();

  // Spots
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.arc(-6, -8, 2.8, 0, Math.PI * 2);
  ctx.arc(5, -9, 2.2, 0, Math.PI * 2);
  ctx.arc(1, -3, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return c;
}

function drawCoinSprite(size: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const r = size * 0.34;

  // Warm golden aura baked in
  const aura = ctx.createRadialGradient(cx, cx, r * 0.4, cx, cx, size * 0.49);
  aura.addColorStop(0, 'rgba(255, 224, 51, 0.65)');
  aura.addColorStop(0.65, 'rgba(255, 180, 0, 0.2)');
  aura.addColorStop(1, 'rgba(255, 180, 0, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cx, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  // Outer rim
  const rim = ctx.createLinearGradient(cx - r, cx - r, cx + r, cx + r);
  rim.addColorStop(0, '#fff49c');
  rim.addColorStop(0.45, '#ffc400');
  rim.addColorStop(1, '#b86200');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7d3c00';
  ctx.lineWidth = Math.max(1.5, size * 0.025);
  ctx.stroke();

  // Inner plate
  ctx.fillStyle = '#ffd426';
  ctx.beginPath();
  ctx.arc(cx, cx, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d47c00';
  ctx.lineWidth = Math.max(1.2, size * 0.022);
  ctx.stroke();

  // Iconic cheeky winking smiling face
  ctx.fillStyle = '#b05b00';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.25, cx - r * 0.14, r * 0.19, r * 0.15, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + r * 0.22, cx - r * 0.14, r * 0.19, r * 0.19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe566';
  ctx.beginPath();
  ctx.arc(cx - r * 0.23, cx - r * 0.12, r * 0.08, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.24, cx - r * 0.14, r * 0.09, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b05b00';
  ctx.beginPath();
  ctx.arc(cx, cx + r * 0.08, r * 0.36, 0.12, Math.PI - 0.12);
  ctx.closePath();
  ctx.fill();

  return c;
}

function drawPotionSprite(type: PotionType): HTMLCanvasElement {
  const info = POTION_INFO[type];
  const size = 84;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2 + 4;

  // Soft neon aura
  const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, 40);
  aura.addColorStop(0, info.glow);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 40, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.18);

  // Cork stopper
  ctx.fillStyle = '#c47a35';
  ctx.beginPath();
  ctx.roundRect(-8, -32, 16, 11, 3);
  ctx.fill();
  ctx.strokeStyle = '#693910';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bottle neck
  ctx.fillStyle = 'rgba(225, 245, 255, 0.85)';
  ctx.beginPath();
  ctx.roundRect(-10, -23, 20, 7, 3);
  ctx.fill();

  // Glass silhouette by type
  const drawBodyPath = () => {
    ctx.beginPath();
    if (type === 'radar') {
      ctx.moveTo(-7, -16);
      ctx.lineTo(-22, 16);
      ctx.quadraticCurveTo(-22, 24, 0, 24);
      ctx.quadraticCurveTo(22, 24, 22, 16);
      ctx.lineTo(7, -16);
      ctx.closePath();
    } else if (type === 'speed') {
      ctx.moveTo(0, -18);
      ctx.lineTo(22, 2);
      ctx.lineTo(0, 25);
      ctx.lineTo(-22, 2);
      ctx.closePath();
    } else {
      ctx.arc(0, 4, 21, 0, Math.PI * 2);
    }
  };

  drawBodyPath();
  const glass = ctx.createLinearGradient(-20, -16, 20, 22);
  glass.addColorStop(0, info.liquid2);
  glass.addColorStop(0.55, info.liquid);
  glass.addColorStop(1, '#121226');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = '#e8fbff';
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Magnet split liquid look
  if (type === 'magnet') {
    ctx.save();
    drawBodyPath();
    ctx.clip();
    ctx.fillStyle = '#2eb8ff';
    ctx.fillRect(0, -24, 26, 52);
    ctx.restore();
    drawBodyPath();
    ctx.strokeStyle = '#e8fbff';
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }

  // Gloss shine
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-8, -3, 5, 10, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Small bubble dots
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(6, 9, 3, 0, Math.PI * 2);
  ctx.arc(2, 15, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return c;
}

function drawRockObstacle(): HTMLCanvasElement {
  const size = 180;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = 'rgba(4, 10, 28, 0.48)';
  ctx.beginPath();
  ctx.ellipse(cx + 8, cy + 12, 74, 68, 0, 0, Math.PI * 2);
  ctx.fill();

  // Faceted dark dungeon boulder (matches screenshots 4 & 5)
  ctx.fillStyle = '#1b2c52';
  ctx.beginPath();
  ctx.moveTo(cx - 66, cy - 10);
  ctx.lineTo(cx - 42, cy - 62);
  ctx.lineTo(cx + 22, cy - 66);
  ctx.lineTo(cx + 68, cy - 26);
  ctx.lineTo(cx + 62, cy + 38);
  ctx.lineTo(cx + 12, cy + 66);
  ctx.lineTo(cx - 50, cy + 54);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0e1730';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Top bevel facet
  ctx.fillStyle = '#2c4273';
  ctx.beginPath();
  ctx.moveTo(cx - 48, cy - 8);
  ctx.lineTo(cx - 28, cy - 46);
  ctx.lineTo(cx + 18, cy - 48);
  ctx.lineTo(cx + 46, cy - 14);
  ctx.lineTo(cx + 28, cy + 32);
  ctx.lineTo(cx - 28, cy + 36);
  ctx.closePath();
  ctx.fill();

  // Iconic glowing golden 'W' crack rune
  ctx.strokeStyle = 'rgba(255, 200, 40, 0.35)';
  ctx.lineWidth = 11;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 28, cy - 20);
  ctx.lineTo(cx - 12, cy + 20);
  ctx.lineTo(cx, cy - 4);
  ctx.lineTo(cx + 14, cy + 22);
  ctx.lineTo(cx + 28, cy - 18);
  ctx.stroke();

  ctx.strokeStyle = '#ffd638';
  ctx.lineWidth = 4.2;
  ctx.stroke();

  return c;
}

function drawLogObstacle(): HTMLCanvasElement {
  const size = 176;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = 'rgba(4, 10, 28, 0.45)';
  ctx.beginPath();
  ctx.arc(cx + 6, cy + 10, 68, 0, Math.PI * 2);
  ctx.fill();

  // Steel spikes around base (matches screenshot 4)
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + 0.3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillStyle = '#7bb3e0';
    ctx.beginPath();
    ctx.moveTo(46, -12);
    ctx.lineTo(78, 0);
    ctx.lineTo(46, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#385d8a';
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.lineTo(78, 0);
    ctx.lineTo(46, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Iron collar
  const g = ctx.createRadialGradient(cx - 12, cy - 12, 8, cx, cy, 56);
  g.addColorStop(0, '#6a97c4');
  g.addColorStop(1, '#2b476e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#182a45';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Wooden core
  ctx.fillStyle = '#99471b';
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5c260a';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Tree rings
  ctx.strokeStyle = 'rgba(72, 26, 6, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.stroke();

  return c;
}

function drawChestSprite(): HTMLCanvasElement {
  const size = 96;
  const [c, ctx] = makeCanvas(size, size);
  const cx = size / 2;
  const cy = size / 2;

  const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, 46);
  aura.addColorStop(0, 'rgba(255, 215, 64, 0.7)');
  aura.addColorStop(1, 'rgba(255, 215, 64, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  // Base coins peeking out
  ctx.fillStyle = '#ffd11a';
  [[-22, 16], [22, 16], [-12, 22], [12, 22]].forEach(([ox, oy]) => {
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9e5700';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // Wooden chest body
  ctx.fillStyle = '#c4661a';
  ctx.beginPath();
  ctx.roundRect(cx - 25, cy - 22, 50, 42, 7);
  ctx.fill();
  ctx.strokeStyle = '#542405';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Planks
  ctx.fillStyle = '#e08328';
  ctx.fillRect(cx - 21, cy - 18, 42, 11);
  ctx.fillRect(cx - 21, cy - 4, 42, 11);

  // Diagonal iron/gold strap
  ctx.fillStyle = '#f5bd27';
  ctx.fillRect(cx - 25, cy - 5, 50, 7);
  ctx.fillRect(cx - 6, cy - 22, 12, 42);

  // Lock badge
  ctx.fillStyle = '#fff080';
  ctx.beginPath();
  ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#754100';
  ctx.lineWidth = 2;
  ctx.stroke();

  return c;
}

export function getFloorPatternTile(themeId: ArenaThemeId): HTMLCanvasElement {
  const sprites = getSprites();
  const existing = sprites.floorPatterns[themeId];
  if (existing) return existing;

  const theme = ARENA_THEMES[themeId] ?? ARENA_THEMES.classic_blue;
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, size, size);

  if (theme.gridType === 'speckle') {
    // Classic Worms Zone blue speckled texture (deterministic pseudo-random)
    ctx.fillStyle = theme.accent;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 65; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rw = 2 + rand() * 8;
      const rh = 1.5 + rand() * 5;
      ctx.globalAlpha = 0.22 + rand() * 0.35;
      ctx.beginPath();
      ctx.ellipse(x, y, rw, rh, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (theme.gridType === 'dungeon') {
    // Night stone slabs (matches Treasure Hunter screenshots 4, 5, 6)
    ctx.fillStyle = theme.accent;
    const stones = [
      [20, 28, 38, 22, 0.15],
      [140, 18, 46, 26, -0.2],
      [78, 112, 52, 28, 0.08],
      [195, 148, 40, 30, -0.3],
      [34, 200, 48, 24, 0.25],
      [152, 215, 36, 20, -0.1],
    ];
    stones.forEach(([x, y, w, h, rot]) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.restore();
    });
  } else if (theme.gridType === 'checks') {
    ctx.fillStyle = theme.accent;
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        if (((x + y) / step) % 2 === 0) ctx.fillRect(x, y, step, step);
      }
    }
  } else if (theme.gridType === 'rings') {
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 10;
    for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192]]) {
      ctx.beginPath();
      ctx.arc(x, y, 36, 0.4, Math.PI * 1.8);
      ctx.stroke();
    }
  } else if (theme.gridType === 'floral') {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (const [x, y] of [[64, 64], [192, 64], [64, 192], [192, 192], [128, 128]]) {
      ctx.beginPath();
      ctx.arc(x, y, 44, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (theme.gridType === 'snow') {
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    for (const [x, y, r] of [[52, 64, 16], [178, 48, 12], [116, 172, 18], [220, 200, 14]]) {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        ctx.stroke();
      }
    }
  } else if (theme.gridType === 'swirl') {
    ctx.strokeStyle = 'rgba(255,200,200,0.08)';
    ctx.lineWidth = 4;
    for (const [x, y] of [[64, 64], [192, 192]]) {
      ctx.beginPath();
      ctx.arc(x, y, 48, 0, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 24, Math.PI, Math.PI * 2.5);
      ctx.stroke();
    }
  } else if (theme.gridType === 'hex') {
    // Cyber Synthwave Neon Grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.lineWidth = 1.5;
    const step = 64;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 43, 214, 0.22)';
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (theme.gridType === 'sakura') {
    // Twilight Sakura Zen Petals
    const petals = [
      [40, 48, 9, 5, 0.4],
      [148, 36, 7, 4, -0.5],
      [212, 112, 10, 5, 1.1],
      [88, 152, 8, 4.5, -0.3],
      [176, 208, 9, 5, 0.8],
      [34, 218, 7, 4, -0.9],
      [126, 98, 6, 3.5, 0.2],
    ];
    for (const [x, y, rx, ry, rot] of petals) {
      ctx.fillStyle = 'rgba(255, 182, 213, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255, 220, 236, 0.06)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0, Math.PI * 2);
    ctx.stroke();
  } else if (theme.gridType === 'jungle') {
    // Lush Emerald Mossy Tiles
    ctx.fillStyle = theme.accent;
    for (const [x, y, r] of [[42, 54, 26], [176, 42, 22], [116, 138, 30], [218, 198, 24], [52, 212, 20]]) {
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#a3e635';
    for (const [x, y, rot] of [[72, 82, 0.5], [190, 128, -0.6], [112, 216, 0.9]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 14, 6, rot, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (theme.gridType === 'lava') {
    // Volcanic Magma Cracks
    ctx.fillStyle = theme.accent;
    ctx.fillRect(10, 10, 112, 112);
    ctx.fillRect(134, 134, 112, 112);
    ctx.strokeStyle = 'rgba(255, 118, 26, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(74, 116);
    ctx.lineTo(128, 132);
    ctx.lineTo(192, 118);
    ctx.lineTo(256, 128);
    ctx.moveTo(128, 0);
    ctx.lineTo(118, 68);
    ctx.lineTo(132, 132);
    ctx.lineTo(120, 196);
    ctx.lineTo(128, 256);
    ctx.stroke();
  } else if (theme.gridType === 'cosmos') {
    // Deep Nebula Starfield
    ctx.fillStyle = 'rgba(139, 92, 246, 0.14)';
    ctx.beginPath();
    ctx.arc(92, 104, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
    ctx.beginPath();
    ctx.arc(198, 192, 58, 0, Math.PI * 2);
    ctx.fill();
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 42; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const sr = 0.8 + rand() * 1.9;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(125,211,252,0.55)' : 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  sprites.floorPatterns[themeId] = c;
  return c;
}

/**
 * Generates a small set of cached cylindrical 3D-shaded segment stamps per skin
 * so drawing a 120-segment worm is just blazing-fast ctx.drawImage() calls!
 */
export function getWormSegmentStamps(
  key: string,
  primary: string,
  secondary: string,
  accent: string,
  pattern: WormSkin['pattern']
): HTMLCanvasElement[] {
  const sprites = getSprites();
  const cached = sprites.segmentStamps.get(key);
  if (cached) return cached;

  const variants = 4;
  const size = 64;
  const cx = size / 2;
  const r = 26;
  const stamps: HTMLCanvasElement[] = [];

  for (let v = 0; v < variants; v++) {
    const [c, ctx] = makeCanvas(size, size);

    // Subtle soft shadow rim baked into bottom
    ctx.fillStyle = 'rgba(0, 10, 26, 0.24)';
    ctx.beginPath();
    ctx.arc(cx, cx + 3, r + 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Base fill color based on pattern variant
    let base = primary;
    if (pattern === 'rings' && v % 2 === 1) base = secondary;
    if (pattern === 'festive' && v === 0) base = secondary;
    if (pattern === 'rainbow') {
      const cols = ['#ff4757', '#ffa502', '#2ed573', '#1e90ff'];
      base = cols[v % cols.length];
    }

    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.fill();

    // Clip decorative markings inside circle
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cx, r, 0, Math.PI * 2);
    ctx.clip();

    if (pattern === 'stripe') {
      ctx.fillStyle = secondary;
      ctx.fillRect(cx - r, cx - 7, r * 2, 14);
      ctx.fillStyle = accent;
      ctx.fillRect(cx - r, cx - 2.5, r * 2, 5);
    } else if (pattern === 'zigzag') {
      ctx.fillStyle = v % 2 === 0 ? accent : secondary;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cx - r);
      ctx.lineTo(cx + 10, cx);
      ctx.lineTo(cx - 10, cx + r);
      ctx.lineTo(cx - 22, cx + r);
      ctx.lineTo(cx - 2, cx);
      ctx.lineTo(cx - 22, cx - r);
      ctx.closePath();
      ctx.fill();
    } else if (pattern === 'spots' && v % 2 === 0) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx - 7, cx - 7, 6.5, 0, Math.PI * 2);
      ctx.arc(cx + 8, cx + 6, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (pattern === 'patchwork' && v === 1) {
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 10, cx - 12, 16, 16);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 10, cx - 12, 16, 16);
    } else if (pattern === 'scales') {
      ctx.strokeStyle = accent + 'aa';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx + 8, cx, 16, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
    } else if (pattern === 'armor') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cx, r - 3, -0.9, 0.9);
      ctx.stroke();
    } else if (pattern === 'festive' && v === 0) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(cx, cx - 12, 4.5, 0, Math.PI * 2);
      ctx.arc(cx, cx + 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3D cylindrical specular highlight & underside shading
    const shade = ctx.createRadialGradient(cx - 7, cx - 9, 2, cx, cx, r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    shade.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)');
    shade.addColorStop(0.78, 'rgba(0, 0, 0, 0.14)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, size, size);

    ctx.restore();

    stamps.push(c);
  }

  sprites.segmentStamps.set(key, stamps);
  return stamps;
}

/**
 * Draws the expressive Worms Zone cartoon head face oriented along +X axis.
 */
export function drawWormFace(
  ctx: CanvasRenderingContext2D,
  radius: number,
  eyeStyle: EyeStyle,
  mouthStyle: MouthStyle,
  accent: string,
  accessory: WormSkin['headAccessory'] = 'none',
  lookOffsetAngle = 0,
  chomp = 0
): void {
  const r = radius;
  const eyeX = r * 0.14;
  const eyeY = r * 0.32;
  const eyeR = r * (eyeStyle === 'wide' ? 0.34 : 0.29);

  // Mouth (placed toward nose +X)
  const mouthX = r * 0.56;
  const chompScale = 1 + chomp * 0.42;

  if (mouthStyle === 'oval') {
    ctx.fillStyle = '#cc101d';
    ctx.beginPath();
    ctx.ellipse(mouthX, 0, r * 0.19 * chompScale, r * 0.3 * chompScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath();
    ctx.ellipse(mouthX - r * 0.04, 0, r * 0.08 * chompScale, r * 0.14 * chompScale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mouthStyle === 'smile') {
    ctx.strokeStyle = '#2a0f12';
    ctx.lineWidth = Math.max(1.8, r * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(mouthX - r * 0.18, 0, r * 0.34, -0.95, 0.95);
    ctx.stroke();
  } else if (mouthStyle === 'tongue') {
    ctx.fillStyle = '#750b16';
    ctx.beginPath();
    ctx.ellipse(mouthX, 0, r * 0.17 * chompScale, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5e8e';
    ctx.beginPath();
    ctx.ellipse(mouthX + r * 0.14, r * 0.05, r * 0.18, r * 0.13, 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (mouthStyle === 'fangs') {
    ctx.fillStyle = '#5c0610';
    ctx.beginPath();
    ctx.ellipse(mouthX, 0, r * 0.2 * chompScale, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(mouthX - r * 0.06, -r * 0.28);
    ctx.lineTo(mouthX + r * 0.14, -r * 0.18);
    ctx.lineTo(mouthX - r * 0.06, -r * 0.1);
    ctx.moveTo(mouthX - r * 0.06, r * 0.28);
    ctx.lineTo(mouthX + r * 0.14, r * 0.18);
    ctx.lineTo(mouthX - r * 0.06, r * 0.1);
    ctx.fill();
  } else {
    // Grin
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(mouthX, 0, r * 0.17 * chompScale, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f1620';
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    ctx.stroke();
  }

  // Ears / Horns behind eyes
  if (accessory === 'ears') {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.ellipse(-r * 0.25, -r * 0.85, r * 0.32, r * 0.2, -0.6, 0, Math.PI * 2);
    ctx.ellipse(-r * 0.25, r * 0.85, r * 0.32, r * 0.2, 0.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (accessory === 'horns') {
    ctx.fillStyle = '#73f7ff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.68);
    ctx.lineTo(-r * 0.78, -r * 1.05);
    ctx.lineTo(-r * 0.38, -r * 0.45);
    ctx.closePath();
    ctx.moveTo(-r * 0.1, r * 0.68);
    ctx.lineTo(-r * 0.78, r * 1.05);
    ctx.lineTo(-r * 0.38, r * 0.45);
    ctx.closePath();
    ctx.fill();
  }

  // Eyes (two big glossy overlapping cartoon eyes!)
  const px = Math.cos(lookOffsetAngle) * eyeR * 0.28;
  const py = Math.sin(lookOffsetAngle) * eyeR * 0.28;

  for (const sign of [-1, 1]) {
    const ey = sign * eyeY;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(eyeX, ey, eyeR * 1.08, eyeR, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f293d';
    ctx.lineWidth = Math.max(1.2, r * 0.065);
    ctx.stroke();

    // Iris + Pupil
    ctx.fillStyle = eyeStyle === 'angry' ? '#ff9900' : '#2a85ff';
    ctx.beginPath();
    ctx.arc(eyeX + r * 0.06 + px, ey + py, eyeR * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0c111d';
    ctx.beginPath();
    ctx.arc(eyeX + r * 0.08 + px, ey + py, eyeR * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // Catchlight sparkle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(eyeX + r * 0.02 + px, ey - eyeR * 0.18 + py, eyeR * 0.18, 0, Math.PI * 2);
    ctx.fill();

    if (eyeStyle === 'angry') {
      ctx.strokeStyle = '#1b1d29';
      ctx.lineWidth = Math.max(1.8, r * 0.1);
      ctx.beginPath();
      ctx.moveTo(eyeX - eyeR * 0.6, ey + sign * eyeR * 0.65);
      ctx.lineTo(eyeX + eyeR * 0.5, ey - sign * eyeR * 0.25);
      ctx.stroke();
    }
  }

  // Accessories on top of head
  if (accessory === 'goggles' || accessory === 'visor') {
    ctx.fillStyle = accessory === 'visor' ? 'rgba(56, 217, 255, 0.72)' : 'rgba(20, 40, 75, 0.68)';
    ctx.strokeStyle = accessory === 'visor' ? '#ffe135' : '#9be8ff';
    ctx.lineWidth = Math.max(1.6, r * 0.09);
    ctx.beginPath();
    ctx.roundRect(eyeX - eyeR * 0.9, -eyeY - eyeR * 0.9, eyeR * 1.8, (eyeY + eyeR * 0.9) * 2, eyeR * 0.7);
    ctx.fill();
    ctx.stroke();
  } else if (accessory === 'crown') {
    ctx.fillStyle = '#ffd124';
    ctx.strokeStyle = '#8a5200';
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(-r * 0.22, -r * 0.55);
    ctx.lineTo(-r * 0.78, -r * 0.38);
    ctx.lineTo(-r * 0.52, -r * 0.12);
    ctx.lineTo(-r * 0.88, 0);
    ctx.lineTo(-r * 0.52, r * 0.12);
    ctx.lineTo(-r * 0.78, r * 0.38);
    ctx.lineTo(-r * 0.22, r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (accessory === 'halo') {
    ctx.strokeStyle = '#ffe552';
    ctx.lineWidth = Math.max(2, r * 0.11);
    ctx.beginPath();
    ctx.ellipse(-r * 0.55, 0, r * 0.22, r * 0.52, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (accessory === 'witch_hat' || accessory === 'goblin_cap') {
    ctx.fillStyle = accessory === 'witch_hat' ? '#6318b8' : '#d624c7';
    ctx.beginPath();
    ctx.ellipse(-r * 0.25, 0, r * 0.34, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r * 0.25, -r * 0.5);
    ctx.lineTo(-r * 1.1, r * 0.15);
    ctx.lineTo(-r * 0.25, r * 0.5);
    ctx.closePath();
    ctx.fill();
  } else if (accessory === 'pirate_hat') {
    ctx.fillStyle = '#702a14';
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, 0, r * 0.42, r * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffcb3d';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.stroke();
  } else if (accessory === 'bandana') {
    ctx.fillStyle = '#e62229';
    ctx.fillRect(-r * 0.58, -r * 0.9, r * 0.34, r * 1.8);
  } else if (accessory === 'helmet') {
    ctx.fillStyle = '#475273';
    ctx.strokeStyle = '#f7b529';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.arc(-r * 0.1, 0, r * 0.92, Math.PI * 0.55, Math.PI * 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

export function getSprites(): SpriteCache {
  if (cachedSprites) return cachedSprites;

  const classic: HTMLCanvasElement[] = [];
  for (let i = 0; i < 12; i++) classic.push(drawClassicFood(i));

  const candy: HTMLCanvasElement[] = [];
  for (let i = 0; i < 6; i++) candy.push(drawCandyFood(i));

  const glow: HTMLCanvasElement[] = [];
  for (let i = 0; i < 6; i++) glow.push(drawGlowFood(i));

  const mushroom: HTMLCanvasElement[] = [];
  for (let i = 0; i < 6; i++) mushroom.push(drawMushroomFood(i));

  const potions = {} as Record<PotionType, HTMLCanvasElement>;
  for (const p of POTION_LIST) {
    potions[p] = drawPotionSprite(p);
  }

  cachedSprites = {
    foods: { classic, candy, glow, mushroom },
    coin: drawCoinSprite(56),
    bigCoin: drawCoinSprite(92),
    potions,
    rockObstacle: drawRockObstacle(),
    logObstacle: drawLogObstacle(),
    chest: drawChestSprite(),
    floorPatterns: {},
    segmentStamps: new Map(),
  };

  return cachedSprites;
}
