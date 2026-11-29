/**
 * In-world trail markers for world2 hiking (`#world2`).
 *
 * One stone signpost per trail waypoint: a smooth granite post, a canvas
 * plaque (station label + metres of trail remaining to the summit) and a
 * gold finial on the next station ahead. No invented place names — plaques
 * show the generic station label from `hikingTrail.ts` plus distance.
 *
 * Performance hygiene (AGENTS.md #world2): markers are distance-culled in
 * `update()` by direct array iteration — never a `scene.traverse()` on a
 * timer. Default cull is 160 m (summit sign 320 m); beyond that the whole
 * marker group stays in the scene but every mesh is `visible = false`, so
 * the renderer skips them. All geometry is smooth high-segment procedural
 * PBR — zero low-poly/block placeholders.
 */
import * as THREE from "three";
import type { HikingTrailDef } from "../gameplay/hikingTrail";

export interface HikingTrailMarkersOpts {
  /** Visual mountain height sampler, e.g. `mountain.heightAtLocal`
   *  (local metres). Markers sit on the VISUAL trail, not the collider. */
  sampleLocalHeight: (lx: number, lz: number) => number;
  /** World Y of the mountain group (groundHeightAt at the origin, ~0). */
  baseY?: number;
  /** Per-marker cull distance in metres. Default 160. */
  cullDistanceM?: number;
  /** Cull distance for the summit sign. Default 320. */
  summitCullDistanceM?: number;
}

export interface HikingTrailMarkers {
  readonly group: THREE.Group;
  /** Distance-cull markers against the hero position. Call ~2 Hz or when
   *  the hero has moved >10 m — cheap (one sqrt per marker). */
  update(heroX: number, heroZ: number): void;
  /** Highlight the next station ahead (gold finial); others go stone-grey. */
  setNextWaypoint(index: number): void;
  dispose(): void;
}

function makeMarkerPlaqueTexture(title: string, subtitle: string): THREE.CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#1c1917";
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = "#f59e0b";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 52px system-ui, sans-serif";
  ctx.fillText(title, 256, 58);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "600 26px system-ui, sans-serif";
  ctx.fillText(subtitle, 256, 116);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHikingTrailMarkers(
  trail: HikingTrailDef,
  opts: HikingTrailMarkersOpts,
): HikingTrailMarkers {
  const baseY = opts.baseY ?? 0;
  const cullDistanceM = opts.cullDistanceM ?? 160;
  const summitCullDistanceM = opts.summitCullDistanceM ?? 320;
  const group = new THREE.Group();
  group.name = `hiking-trail-markers:${trail.id}`;

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.82 });

  const postGeo = new THREE.CylinderGeometry(0.09, 0.13, 1.7, 10);
  const finialGeo = new THREE.SphereGeometry(0.13, 12, 10);
  const plaqueGeo = new THREE.PlaneGeometry(2.6, 0.81);

  interface MarkerEntry {
    root: THREE.Group;
    finialMat: THREE.MeshStandardMaterial;
    x: number;
    z: number;
    cullM: number;
  }
  const markers: MarkerEntry[] = [];
  const disposables: Array<{ dispose(): void }> = [postGeo, finialGeo, plaqueGeo, stoneMat];

  trail.waypoints.forEach((wp, index) => {
    const isSummit = index === trail.waypoints.length - 1;
    const lx = wp.x - trail.origin.x;
    const lz = wp.z - trail.origin.z;
    const groundY = baseY + opts.sampleLocalHeight(lx, lz);

    const root = new THREE.Group();
    root.position.set(wp.x, groundY, wp.z);
    // Face the plaque back down the trail (toward the previous waypoint).
    if (index > 0) {
      const prev = trail.waypoints[index - 1]!;
      root.rotation.y = Math.atan2(prev.x - wp.x, prev.z - wp.z);
    }

    const post = new THREE.Mesh(postGeo, stoneMat);
    post.position.y = 0.85;
    post.castShadow = false;
    post.receiveShadow = true;
    root.add(post);

    const remainingM = Math.max(0, Math.round((trail.totalLengthM - wp.distanceAlongM) / 10) * 10);
    const subtitle = isSummit
      ? `${trail.peakName} · 海拔 ${trail.peakElevationM} 米`
      : `距山顶 ${remainingM} 米 · ${trail.name}`;
    const plaqueTex = makeMarkerPlaqueTexture(isSummit ? "🏔️ 山顶" : wp.label, subtitle);
    const plaqueMat = new THREE.MeshBasicMaterial({
      map: plaqueTex ?? undefined,
      side: THREE.DoubleSide,
    });
    disposables.push(plaqueMat);
    if (plaqueTex) disposables.push(plaqueTex);
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, 1.85, 0.1);
    root.add(plaque);

    const finialMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.45,
      roughness: 0.38,
    });
    disposables.push(finialMat);
    const finial = new THREE.Mesh(finialGeo, finialMat);
    finial.position.y = 1.82;
    root.add(finial);

    root.visible = false;
    group.add(root);
    markers.push({ root, finialMat, x: wp.x, z: wp.z, cullM: isSummit ? summitCullDistanceM : cullDistanceM });
  });

  let nextIndex = -1; // -1 so the initial setNextWaypoint(1) below applies.

  const api: HikingTrailMarkers = {
    group,
    update(heroX: number, heroZ: number): void {
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i]!;
        const dx = m.x - heroX;
        const dz = m.z - heroZ;
        m.root.visible = dx * dx + dz * dz <= m.cullM * m.cullM;
      }
    },
    setNextWaypoint(index: number): void {
      if (index === nextIndex) return;
      nextIndex = index;
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i]!;
        const active = i === index;
        m.finialMat.color.set(active ? 0xfacc15 : 0x94a3b8);
        m.finialMat.metalness = active ? 0.82 : 0.45;
        m.finialMat.roughness = active ? 0.22 : 0.38;
      }
    },
    dispose(): void {
      for (const m of markers) group.remove(m.root);
      for (const d of disposables) d.dispose();
      markers.length = 0;
    },
  };
  // Highlight the first station ahead of the trailhead by default.
  api.setNextWaypoint(1);
  return api;
}
