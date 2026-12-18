import type { SliceCity, FullCityTileIndex } from "./cityData";

const CELL_M = 2_000;
const PREFETCH_M = 320;
const CENTER_HYSTERESIS_M = 160;

/** Keeps the current full-detail 2 km cell plus nearby edge/corner neighbors with boundary hysteresis. */
export class FullCityTileStreamer {
  private readonly known: Set<string>;
  private readonly cache = new Map<string, SliceCity>();
  private readonly pending = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  private desiredKeys = new Set<string>();
  /** Currently emitted tiles; keep these alive while the next center loads. */
  private activeKeys = new Set<string>();
  private center = "";
  private centerCx: number | null = null;
  private centerCz: number | null = null;
  private stickyNeighbor: string | null = null;
  private viewSignature = "";
  private committedCenter = "";
  private emittedCenter = "";
  private emittedTiles: SliceCity[] = [];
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
    let cx = Math.floor(position.x / this.cellSize);
    let cz = Math.floor(position.z / this.cellSize);
    // Keep the active center cell until the player moves >160 m past its border.
    // Prevents walking across cell boundaries (especially Shenzhen spawn near 0,0)
    // from repeatedly tearing down and rebuilding all 58 resident 3D chunks.
    if (this.centerCx !== null && this.centerCz !== null) {
      const minX = this.centerCx * this.cellSize - CENTER_HYSTERESIS_M;
      const maxX = (this.centerCx + 1) * this.cellSize + CENTER_HYSTERESIS_M;
      const minZ = this.centerCz * this.cellSize - CENTER_HYSTERESIS_M;
      const maxZ = (this.centerCz + 1) * this.cellSize + CENTER_HYSTERESIS_M;
      if (position.x >= minX && position.x <= maxX && position.z >= minZ && position.z <= maxZ) {
        cx = this.centerCx;
        cz = this.centerCz;
      }
    }
    const center = `${cx},${cz}`;
    const centerKnown = this.known.has(center);
    if (centerKnown) {
      this.centerCx = cx;
      this.centerCz = cz;
    }
    const desired = new Set<string>();
    if (centerKnown) desired.add(center);
    if (centerKnown) {
      const dxWest = position.x - cx * this.cellSize;
      const dxEast = (cx + 1) * this.cellSize - position.x;
      const dzNorth = position.z - cz * this.cellSize;
      const dzSouth = (cz + 1) * this.cellSize - position.z;
      const edges = [
        { dist: dxWest, key: `${cx - 1},${cz}` },
        { dist: dxEast, key: `${cx + 1},${cz}` },
        { dist: dzNorth, key: `${cx},${cz - 1}` },
        { dist: dzSouth, key: `${cx},${cz + 1}` },
      ].filter((e) => this.known.has(e.key)).sort((a, b) => a.dist - b.dist);
      const best = edges[0];
      const sticky = this.stickyNeighbor ? edges.find((e) => e.key === this.stickyNeighbor) : undefined;
      if (sticky && sticky.dist < 400 && (!best || best.dist + 80 >= sticky.dist)) {
        desired.add(sticky.key);
      } else if (best && best.dist < PREFETCH_M) {
        this.stickyNeighbor = best.key;
        desired.add(best.key);
      } else {
        this.stickyNeighbor = null;
      }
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
    if (centerReady && changed) {
      this.committedCenter = center;
      this.activeKeys = new Set(desired);
    }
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
      if (key === this.center) {
        this.committedCenter = key;
        this.activeKeys = new Set(this.desiredKeys);
      }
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
    const center = this.committedCenter || this.center;
    if (center === this.emittedCenter && tiles.length === this.emittedTiles.length &&
        tiles.every((tile, index) => tile === this.emittedTiles[index])) return;
    this.emittedCenter = center;
    this.emittedTiles = tiles;
    this.onChange(center, tiles);
  }

  private pruneCache(): void {
    const keep = new Set([...this.activeKeys, ...this.desiredKeys]);
    for (const key of this.cache.keys()) if (!keep.has(key)) this.cache.delete(key);
  }
}
