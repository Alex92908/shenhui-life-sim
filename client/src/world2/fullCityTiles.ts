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

  update(position: { x: number; z: number }, onSpan = false): void {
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
    // Select both axes independently. A single nearest edge skips two
    // quadrants at a junction, including the tile diagonally across it.
    const desired = new Set<string>();
    const home = `${cx},${cz}`;
    const sideX = position.x - cx*this.cellSize < this.cellSize/2 ? -1 : 1;
    const sideZ = position.z - cz*this.cellSize < this.cellSize/2 ? -1 : 1;
    const edgeX = sideX < 0 ? position.x - cx*this.cellSize : (cx+1)*this.cellSize - position.x;
    const edgeZ = sideZ < 0 ? position.z - cz*this.cellSize : (cz+1)*this.cellSize - position.z;
    const add = (x: number, z: number, distance: number) => {
      const key = `${x},${z}`;
      const margin = (onSpan ? Math.min(850, this.cellSize * 0.45) : PREFETCH_M) + (this.desiredKeys.has(key) ? 80 : 0);
      if (distance < margin && this.known.has(key)) desired.add(key);
    };
    add(cx, cz, 0);
    add(cx+sideX, cz, edgeX);
    add(cx, cz+sideZ, edgeZ);
    add(cx+sideX, cz+sideZ, Math.max(edgeX, edgeZ));
    // On sparse coastlines the cell under the player may have no data.
    // A neighbouring tile can still own a street that reaches this cell.
    const center = desired.values().next().value ?? home;
    if (this.known.has(home)) {
      this.centerCx = cx;
      this.centerCz = cz;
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
    // Retain the last published set while the new center is loading.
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
