// Measured footprint of the custom GLB after fitting its horizontal span.
// A circular clearance based on width removes buildings behind shallow sites.
export function measuredLandmarkBounds(site: { id: string; x: number; z: number; yaw?: number }) {
  if (site.id !== "gba-scenic-sc-zh-yuanming") return undefined;
  const c = Math.abs(Math.cos(site.yaw ?? 0)), s = Math.abs(Math.sin(site.yaw ?? 0));
  const dx = 44*c + 19*s + 0.25, dz = 44*s + 19*c + 0.25;
  return { minX: site.x-dx, maxX: site.x+dx, minZ: site.z-dz, maxZ: site.z+dz };
}
