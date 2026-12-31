// Each strip contains two rows of the rendered seawall cross-section.
// Only pavement enters the index. Posts and rail caps cannot lift a walker.
type Strip = number[];
const cell = (x: number) => Math.floor(x / 32);
const key = (i: number, j: number) => i * 65536 + j;

export class ShoreFloor {
  private bins = new Map<number, Set<Strip>>();
  private owners = new Map<string, Map<number, Strip[]>>();
  revision = 0;

  // Triangles use the same streaming lifetime and nearby physics bins as
  // seawall strips. Coordinates are converted out of the local mesh frame once.
  addDeck(owner: string, vertices: ArrayLike<number>, origin: [number, number]) {
    for (let i = 0; i + 8 < vertices.length; i += 9) {
      const triangle = [];
      for (let j = i; j < i + 9; j += 3) {
        triangle.push(vertices[j]! + origin[0], vertices[j + 1]!, vertices[j + 2]! + origin[1]);
      }
      this.add(owner, triangle);
    }
  }

  add(owner: string, strip: Strip) {
    const buckets = this.owners.get(owner) ?? new Map<number, Strip[]>();
    this.owners.set(owner, buckets);
    const offsets = strip.length === 9 ? [0,3,6] : [0,3,6,9,12,15];
    const ix = offsets.map(i => cell(strip[i]!));
    const iz = offsets.map(i => cell(strip[i+2]!));
    const x1 = Math.max(...ix), z1 = Math.max(...iz);
    for (let i = Math.min(...ix); i <= x1; i++) for (let j = Math.min(...iz); j <= z1; j++) {
      const k = key(i,j);
      const bin = this.bins.get(k) ?? new Set<Strip>();
      bin.add(strip);
      this.bins.set(k,bin);
      const list = buckets.get(k) ?? [];
      list.push(strip);
      buckets.set(k,list);
    }
    this.revision++;
  }

  remove(owner: string) {
    const buckets = this.owners.get(owner);
    if (!buckets) return;
    for (const [k, strips] of buckets) {
      const bin = this.bins.get(k)!;
      for (const strip of strips) bin.delete(strip);
      if (!bin.size) this.bins.delete(k);
    }
    this.owners.delete(owner);
    this.revision++;
  }

  heightAt(x: number, z: number) {
    let best = 0;
    const bin = this.bins.get(key(cell(x),cell(z)));
    if (!bin) return best;
    for (const p of bin) {
      const dx = p[3]! - p[0]!, dz = p[5]! - p[2]!;
      if (p.length === 9) {
        const ex = p[6]! - p[0]!, ez = p[8]! - p[2]!;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-9) continue;
        const a = ((x-p[0]!) * ez - (z-p[2]!) * ex) / det;
        const b = ((z-p[2]!) * dx - (x-p[0]!) * dz) / det;
        if (a >= -1e-8 && b >= -1e-8 && a+b <= 1.00000001) best = Math.max(best, p[1]!);
        continue;
      }
      const u = (x-p[0]!)*dx + (z-p[2]!)*dz;
      if (u < 0 || u > dx*dx+dz*dz) continue;
      for (const i of [0,6]) {
        const nx = p[i+6]!-p[i]!, nz = p[i+8]!-p[i+2]!;
        const t = ((x-p[i]!)*nx+(z-p[i+2]!)*nz)/(nx*nx+nz*nz);
        if (t >= 0 && t <= 1) best = Math.max(best,p[i+1]!+(p[i+7]!-p[i+1]!)*t);
      }
    }
    return best;
  }

  // Physics only needs the current 32 m bin plus its eight neighbours.
  nearby(x: number, z: number) {
    const strips = new Set<Strip>();
    for (let i=cell(x)-1;i<=cell(x)+1;i++) for (let j=cell(z)-1;j<=cell(z)+1;j++) {
      const bin = this.bins.get(key(i,j));
      if (bin) for (const strip of bin) strips.add(strip);
    }
    if (!strips.size) return null;
    let triangles = 0;
    for (const p of strips) if (p.length === 9) triangles++;
    const positions = new Float32Array(strips.size*18 - triangles*9);
    const indices = new Uint32Array(strips.size*12 - triangles*9);
    let vertex = 0, index = 0;
    for (const p of strips) {
      positions.set(p, vertex*3);
      const up = (p[5]!-p[2]!)*(p[6]!-p[0]!) > (p[3]!-p[0]!)*(p[8]!-p[2]!);
      const order = up ? [0,1,2,2,1,3,2,3,4,4,3,5] : [0,2,1,2,3,1,2,4,3,4,5,3];
      const count = p.length === 9 ? 3 : 12;
      for (let i=0;i<count;i++) indices[index++] = vertex+order[i]!;
      vertex += p.length/3;
    }
    return {positions,indices};
  }
}
