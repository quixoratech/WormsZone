import type {
  ArenaThemeId,
  EyeStyle,
  FoodThemeId,
  HeadAccessoryId,
  MouthStyle,
  WormPattern,
} from './types';

/**
 * Lightweight 30-second circular replay buffer (10 Hz sampling = 300 frames max).
 * Stores only viewport-culled entities with compact rounded flat coordinate arrays
 * so memory stays tiny (~200-350 KB) even on entry-level 1-2GB RAM Android devices.
 */

export const REPLAY_DURATION_SEC = 30;
export const REPLAY_SAMPLE_INTERVAL = 0.1; // 10 snapshots / sec
export const REPLAY_MAX_FRAMES = Math.ceil(REPLAY_DURATION_SEC / REPLAY_SAMPLE_INTERVAL);

export interface ReplayWormStyle {
  id: string;
  name: string;
  skinId: string;
  primary: string;
  secondary: string;
  accent: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  accessory?: HeadAccessoryId;
  isPlayer: boolean;
  hasAura?: boolean;
}

export interface ReplayWormFrame {
  id: string;
  r: number;
  a: number; // head angle radians
  b: number; // 1 if boosting
  sh: number; // 1 if shielded
  // Flat rounded [x0, y0, x1, y1, ...] sampled body points
  pts: number[];
}

export interface ReplayFoodFrame {
  x: number;
  y: number;
  si: number;
  c: number; // 1 = coin, 0 = food
  s: number; // draw size in px
}

export interface ReplayObstacle {
  x: number;
  y: number;
  radius: number;
  kind: 'rock' | 'log';
}

export interface ReplayFrame {
  t: number; // elapsed seconds when captured
  camX: number;
  camY: number;
  camZoom: number;
  score: number;
  kills: number;
  worms: ReplayWormFrame[];
  foods: ReplayFoodFrame[];
}

export interface ReplayRecording {
  worldSize: number;
  arenaTheme: ArenaThemeId;
  foodTheme: FoodThemeId;
  obstacles: ReplayObstacle[];
  styles: Record<string, ReplayWormStyle>;
  frames: ReplayFrame[];
  durationSec: number;
}

export class ReplayBuffer {
  private ring: Array<ReplayFrame | null>;
  private head = 0; // next write slot
  private count = 0;
  private accum = 0;
  private styles = new Map<string, ReplayWormStyle>();
  private worldSize: number;
  private arenaTheme: ArenaThemeId;
  private foodTheme: FoodThemeId;
  private obstacles: ReplayObstacle[];

  constructor(
    worldSize: number,
    arenaTheme: ArenaThemeId,
    foodTheme: FoodThemeId,
    obstacles: ReplayObstacle[] = []
  ) {
    this.worldSize = worldSize;
    this.arenaTheme = arenaTheme;
    this.foodTheme = foodTheme;
    this.obstacles = obstacles;
    this.ring = new Array<ReplayFrame | null>(REPLAY_MAX_FRAMES).fill(null);
  }

  setMeta(
    worldSize: number,
    arenaTheme: ArenaThemeId,
    foodTheme: FoodThemeId,
    obstacles: ReplayObstacle[] = []
  ): void {
    this.worldSize = worldSize;
    this.arenaTheme = arenaTheme;
    this.foodTheme = foodTheme;
    this.obstacles = obstacles;
  }

  clear(): void {
    this.ring.fill(null);
    this.head = 0;
    this.count = 0;
    this.accum = 0;
    this.styles.clear();
  }

  hasStyle(id: string): boolean {
    return this.styles.has(id);
  }

  registerStyle(style: ReplayWormStyle): void {
    this.styles.set(style.id, style);
  }

  shouldSample(dt: number, intervalSec = REPLAY_SAMPLE_INTERVAL): boolean {
    this.accum += dt;
    if (this.accum >= intervalSec) {
      this.accum -= intervalSec;
      if (this.accum > intervalSec) this.accum = 0;
      return true;
    }
    return false;
  }

  pushFrame(frame: ReplayFrame): void {
    this.ring[this.head] = frame;
    this.head = (this.head + 1) % REPLAY_MAX_FRAMES;
    if (this.count < REPLAY_MAX_FRAMES) this.count++;
  }

  exportRecording(): ReplayRecording | null {
    if (this.count < 4) return null;
    const frames: ReplayFrame[] = new Array(this.count);
    const start = this.count === REPLAY_MAX_FRAMES ? this.head : 0;
    const usedIds = new Set<string>();

    for (let i = 0; i < this.count; i++) {
      const f = this.ring[(start + i) % REPLAY_MAX_FRAMES]!;
      frames[i] = f;
      for (let w = 0; w < f.worms.length; w++) {
        usedIds.add(f.worms[w].id);
      }
    }

    const stylesObj: Record<string, ReplayWormStyle> = {};
    for (const id of usedIds) {
      const st = this.styles.get(id);
      if (st) stylesObj[id] = st;
    }

    const firstT = frames[0].t;
    const lastT = frames[frames.length - 1].t;
    const durationSec = Math.max(0.5, lastT - firstT);

    return {
      worldSize: this.worldSize,
      arenaTheme: this.arenaTheme,
      foodTheme: this.foodTheme,
      obstacles: this.obstacles,
      styles: stylesObj,
      frames,
      durationSec,
    };
  }
}
