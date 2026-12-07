/**
 * Zero-allocation, pre-allocated Structure-of-Arrays (SoA) particle pool
 * for smooth snake movement and boost trails on entry-level mobile GPUs.
 *
 * Uses typed arrays + O(1) swap-remove compaction + cached offscreen radial
 * glow stamps so runtime spawn/update/render creates zero heap garbage.
 */

const MAX_POOL_CAPACITY = 260;
const STAMP_SIZE = 24;

export class TrailParticlePool {
  private readonly x = new Float32Array(MAX_POOL_CAPACITY);
  private readonly y = new Float32Array(MAX_POOL_CAPACITY);
  private readonly vx = new Float32Array(MAX_POOL_CAPACITY);
  private readonly vy = new Float32Array(MAX_POOL_CAPACITY);
  private readonly size = new Float32Array(MAX_POOL_CAPACITY);
  private readonly life = new Float32Array(MAX_POOL_CAPACITY);
  private readonly maxLife = new Float32Array(MAX_POOL_CAPACITY);
  private readonly baseAlpha = new Float32Array(MAX_POOL_CAPACITY);
  private readonly colorIdx = new Uint16Array(MAX_POOL_CAPACITY);
  private readonly isBoost = new Uint8Array(MAX_POOL_CAPACITY);

  private activeCount = 0;
  private budget = 170;
  private overwriteCursor = 0;

  // Color palette -> cached 24x24 radial glow canvas stamps (created lazily once per skin color)
  private readonly colorToIndex = new Map<string, number>();
  private readonly colors: string[] = [];
  private readonly stamps: HTMLCanvasElement[] = [];

  constructor(initialBudget = 170) {
    this.setBudget(initialBudget);
  }

  /** Adjust active particle cap without reallocating typed arrays. */
  setBudget(budget: number): void {
    const clamped = Math.max(24, Math.min(MAX_POOL_CAPACITY, Math.floor(budget)));
    this.budget = clamped;
    if (this.activeCount > clamped) {
      this.activeCount = clamped;
    }
    if (this.overwriteCursor >= clamped) {
      this.overwriteCursor = 0;
    }
  }

  clear(): void {
    this.activeCount = 0;
    this.overwriteCursor = 0;
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  /** Pre-register a skin color and return its numeric handle for O(1) spawn calls. */
  registerColor(hex: string): number {
    const existing = this.colorToIndex.get(hex);
    if (existing !== undefined) return existing;

    const idx = this.stamps.length;
    this.colorToIndex.set(hex, idx);
    this.colors.push(hex);
    this.stamps.push(this.createGlowStamp(hex));
    return idx;
  }

  getColors(): string[] {
    return this.colors;
  }

  /** Pack visible trail motes into a compact stride-5 Float32Array [x,y,size,alpha,colorIdx]. */
  packVisible(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): { data: Float32Array; count: number } {
    const count = this.activeCount;
    if (count === 0) return { data: new Float32Array(0), count: 0 };
    const out = new Float32Array(count * 5);
    let written = 0;
    for (let i = 0; i < count; i++) {
      const px = this.x[i];
      const py = this.y[i];
      if (px < minX || px > maxX || py < minY || py > maxY) continue;
      const t = 1 - this.life[i] / this.maxLife[i];
      const rawAlpha = this.baseAlpha[i] * t * (this.isBoost[i] ? 1 : t);
      if (rawAlpha <= 0.05) continue;
      const scale = this.isBoost[i] ? 0.35 + t * 0.85 : 0.45 + t * 0.55;
      const d = (this.size[i] * scale * 2.2) | 0;
      if (d < 2) continue;
      const base = written * 5;
      out[base] = px;
      out[base + 1] = py;
      out[base + 2] = d;
      out[base + 3] = ((rawAlpha * 10 + 0.5) | 0) * 0.1;
      out[base + 4] = this.colorIdx[i];
      written++;
    }
    return { data: out, count: written };
  }

  private createGlowStamp(color: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = STAMP_SIZE;
    c.height = STAMP_SIZE;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    const half = STAMP_SIZE * 0.5;
    const grad = ctx.createRadialGradient(half, half, 1.2, half, half, half);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.32, color);
    grad.addColorStop(0.7, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  /**
   * Spawn a single trail mote into the pre-allocated pool (zero allocations).
   * If the pool is at budget, recycles the slot at the ring cursor.
   */
  spawn(
    px: number,
    py: number,
    pvx: number,
    pvy: number,
    pSize: number,
    pMaxLife: number,
    pAlpha: number,
    pColorIdx: number,
    boosted: boolean
  ): void {
    let slot: number;
    if (this.activeCount < this.budget) {
      slot = this.activeCount++;
    } else {
      slot = this.overwriteCursor;
      this.overwriteCursor = (slot + 1) % this.budget;
    }

    this.x[slot] = px;
    this.y[slot] = py;
    this.vx[slot] = pvx;
    this.vy[slot] = pvy;
    this.size[slot] = pSize;
    this.life[slot] = 0;
    this.maxLife[slot] = pMaxLife;
    this.baseAlpha[slot] = pAlpha;
    this.colorIdx[slot] = pColorIdx;
    this.isBoost[slot] = boosted ? 1 : 0;
  }

  /** Update all active trail particles in place using O(1) swap-remove compaction. */
  update(dt: number): void {
    const drag = Math.exp(-3.4 * dt);
    let i = 0;
    while (i < this.activeCount) {
      const nextLife = this.life[i] + dt;
      if (nextLife >= this.maxLife[i]) {
        const last = --this.activeCount;
        if (i !== last) {
          this.x[i] = this.x[last];
          this.y[i] = this.y[last];
          this.vx[i] = this.vx[last];
          this.vy[i] = this.vy[last];
          this.size[i] = this.size[last];
          this.life[i] = this.life[last];
          this.maxLife[i] = this.maxLife[last];
          this.baseAlpha[i] = this.baseAlpha[last];
          this.colorIdx[i] = this.colorIdx[last];
          this.isBoost[i] = this.isBoost[last];
        }
        continue;
      }

      this.life[i] = nextLife;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.vx[i] *= drag;
      this.vy[i] *= drag;
      i++;
    }
  }

  /** Render visible trail particles using cached glow stamps with strict frustum culling. */
  render(
    ctx: CanvasRenderingContext2D,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    const count = this.activeCount;
    if (count === 0) return;

    const prevAlpha = ctx.globalAlpha;
    let lastAlpha = -1;
    for (let i = 0; i < count; i++) {
      const px = this.x[i];
      const py = this.y[i];
      if (px < minX || px > maxX || py < minY || py > maxY) continue;

      const t = 1 - this.life[i] / this.maxLife[i];
      const rawAlpha = this.baseAlpha[i] * t * (this.isBoost[i] ? 1 : t);
      if (rawAlpha <= 0.05) continue;

      const stamp = this.stamps[this.colorIdx[i]];
      if (!stamp) continue;

      const qAlpha = ((rawAlpha * 10 + 0.5) | 0) * 0.1;
      if (qAlpha !== lastAlpha) {
        ctx.globalAlpha = qAlpha;
        lastAlpha = qAlpha;
      }

      const scale = this.isBoost[i] ? 0.35 + t * 0.85 : 0.45 + t * 0.55;
      const d = (this.size[i] * scale * 2.2) | 0;
      if (d < 2) continue;
      const half = d * 0.5;

      ctx.drawImage(stamp, (px - half) | 0, (py - half) | 0, d, d);
    }
    ctx.globalAlpha = prevAlpha;
  }
}
