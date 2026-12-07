/**
 * Ultra-fast zero-allocation flat uniform spatial grid for O(1) neighbor queries.
 * Avoids Map hashing, buckets.set/delete churn, and GC spikes on entry-level mobile CPUs.
 */
export class SpatialGrid<T> {
  private readonly cellSize: number;
  private readonly invCellSize: number;
  private readonly halfCells: number;
  private readonly dim: number;
  private readonly cells: T[][];
  private readonly dirtyIndices: Int32Array;
  private dirtyCount = 0;

  constructor(cellSize: number, maxWorldExtent = 2800) {
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
    this.halfCells = Math.ceil(maxWorldExtent / cellSize) + 2;
    this.dim = this.halfCells * 2 + 1;
    const total = this.dim * this.dim;
    this.cells = new Array<T[]>(total);
    for (let i = 0; i < total; i++) {
      this.cells[i] = [];
    }
    this.dirtyIndices = new Int32Array(total);
  }

  clear(): void {
    const cells = this.cells;
    const dirty = this.dirtyIndices;
    const count = this.dirtyCount;
    for (let i = 0; i < count; i++) {
      cells[dirty[i]].length = 0;
    }
    this.dirtyCount = 0;
  }

  insert(x: number, y: number, item: T): void {
    let cx = ((x * this.invCellSize) | 0) + (x < 0 ? -1 : 0) + this.halfCells;
    let cy = ((y * this.invCellSize) | 0) + (y < 0 ? -1 : 0) + this.halfCells;
    const maxIdx = this.dim - 1;
    if (cx < 0) cx = 0;
    else if (cx > maxIdx) cx = maxIdx;
    if (cy < 0) cy = 0;
    else if (cy > maxIdx) cy = maxIdx;

    const idx = cy * this.dim + cx;
    const bucket = this.cells[idx];
    if (bucket.length === 0) {
      this.dirtyIndices[this.dirtyCount++] = idx;
    }
    bucket.push(item);
  }

  query(x: number, y: number, radius: number, out: T[]): T[] {
    out.length = 0;
    const inv = this.invCellSize;
    const half = this.halfCells;
    const maxIdx = this.dim - 1;
    const dim = this.dim;
    const cells = this.cells;

    const lx = (x - radius) * inv;
    const rx = (x + radius) * inv;
    const ty = (y - radius) * inv;
    const by = (y + radius) * inv;

    let minX = (lx | 0) + (lx < 0 ? -1 : 0) + half;
    let maxX = (rx | 0) + (rx < 0 ? -1 : 0) + half;
    let minY = (ty | 0) + (ty < 0 ? -1 : 0) + half;
    let maxY = (by | 0) + (by < 0 ? -1 : 0) + half;

    if (minX < 0) minX = 0;
    if (maxX > maxIdx) maxX = maxIdx;
    if (minY < 0) minY = 0;
    if (maxY > maxIdx) maxY = maxIdx;

    for (let cy = minY; cy <= maxY; cy++) {
      const row = cy * dim;
      for (let cx = minX; cx <= maxX; cx++) {
        const bucket = cells[row + cx];
        const len = bucket.length;
        for (let i = 0; i < len; i++) {
          out.push(bucket[i]);
        }
      }
    }
    return out;
  }

  getCellSize(): number {
    return this.cellSize;
  }
}
