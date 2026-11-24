import type { SliceCity, FullCityTileIndex } from "./cityData";

const CELL_M = 2_000;
const PREFETCH_M = 500;

/** Keeps only the current full-detail 2 km cell and its nearest edge neighbor. */
export class FullCityTileStreamer {
  private readonly known: Set<string>;
  private readonly cache = new Map<string, SliceCity>();
  private readonly pending = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private desiredKeys = new Set<string>();
  /** Currently emitted tiles; keep these alive while the next center loads. */
  private activeKeys = new Set<string>();
  private center = "";
  private viewSignature = "";
  private disposed = false;
  private readonly cellSize: number;

  constructor(
    index: FullCityTileIndex,
    private readonly load: (key: string) => Promise<SliceCity>,
    private readonly onChange: (center: string, tiles: SliceCity[]) => void,
  ) {
    this.known = new Set(index.cells);
    this.cellSize = index.cellSizeM > 0 ? index.cellSizeM : CELL_M;
  }

  update(position: { x: number; z: number }): void {
    const cx = Math.floor(position.x / this.cellSize);
    const cz = Math.floor(position.z / this.cellSize);
    const center = `${cx},${cz}`;
    const centerKnown = this.known.has(center);
    const desired = new Set<string>();
    if (centerKnown) desired.add(center);
    const dxWest = position.x - cx * this.cellSize;
    const dxEast = (cx + 1) * this.cellSize - position.x;
    const dzNorth = position.z - cz * this.cellSize;
    const dzSouth = (cz + 1) * this.cellSize - position.z;
    const nearest = [
      [dxWest, cx - 1, cz], [dxEast, cx + 1, cz],
      [dzNorth, cx, cz - 1], [dzSouth, cx, cz + 1],
    ].sort((a, b) => Number(a[0]) - Number(b[0]))[0]!;
    if (centerKnown && Number(nearest[0]) < PREFETCH_M) {
      const neighbor = `${nearest[1]},${nearest[2]}`;
      if (this.known.has(neighbor)) desired.add(neighbor);
    }
    const signature = [...desired].sort().join("|");
    const changed = center !== this.center || signature !== this.viewSignature;
    this.center = center;
    this.viewSignature = signature;
    this.desiredKeys = desired;
    // A cached center can be activated immediately. Otherwise leave the
    // previous active tile set in place until the new center is ready; an
    // empty intermediate emit removes roads, buildings and their colliders
    // together while a full-city asset is still in flight.
    const centerReady = this.cache.has(center);
    if (centerReady && changed) this.activeKeys = new Set(desired);
    for (const key of desired) this.request(key);
    // Keep just the active set and the requested set. This adds at most one
    // short transition cell to the normal center + edge-prefetch footprint.
    this.pruneCache();
    if (changed && (centerReady || this.activeKeys.size === 0)) this.emit();
  }

  dispose(): void {
    this.disposed = true;
    this.cache.clear();
    this.activeKeys.clear();
    this.pending.clear();
  }

  private request(key: string): void {
    if (this.cache.has(key) || this.pending.has(key) || Date.now() < (this.retryAt.get(key) ?? 0)) return;
    this.pending.add(key);
    void this.load(key).then((city) => {
      this.pending.delete(key);
      if (this.disposed || !this.desiredKeys.has(key)) return;
      this.cache.set(key, city);
      this.retryAt.delete(key);
      // Only the desired center commits the transition. A prefetch neighbor
      // arriving first must not displace the still-valid active center.
      if (key === this.center) this.activeKeys = new Set(this.desiredKeys);
      this.pruneCache();
      this.emit();
    }).catch((error: unknown) => {
      this.pending.delete(key);
      this.retryAt.set(key, Date.now() + 10_000);
      console.warn(`[world2] Full-detail tile ${key} failed to load:`, error);
    });
  }

  private emit(): void {
    if (this.disposed) return;
    const tiles = [...this.activeKeys]
      .map((key) => this.cache.get(key))
      .filter((city): city is SliceCity => city !== undefined);
    this.onChange(this.center, tiles);
  }

  private pruneCache(): void {
    const keep = new Set([...this.activeKeys, ...this.desiredKeys]);
    for (const key of this.cache.keys()) if (!keep.has(key)) this.cache.delete(key);
  }
}
