import * as THREE from "three";

export const PIGEON_MODEL = "rock-pigeon-street.glb";

/** One circuit from a grounded perch. Fold into a glide at cruise height
 * and use powered wingbeats while climbing and on the landing approach. */
export function createBirdFlight(start: THREE.Vector3, heading: number, radius: number, rise: number) {
  const origin = start.clone();
  const rightX = Math.cos(heading), rightZ = -Math.sin(heading);
  const forwardX = Math.sin(heading), forwardZ = Math.cos(heading);
  const duration = 2 * Math.PI * radius / 6.5;
  let elapsed = 0;
  return {
    step(dt: number, groundAt: (x: number, z: number) => number, position: THREE.Vector3, rotation: THREE.Euler) {
      elapsed = Math.min(duration, elapsed + dt);
      const progress = elapsed / duration;
      const angle = progress * Math.PI * 2;
      const across = radius * (Math.cos(angle) - 1);
      const ahead = radius * Math.sin(angle);
      const x = origin.x + across * rightX + ahead * forwardX;
      const z = origin.z + across * rightZ + ahead * forwardZ;
      const edge = Math.min(progress, 1 - progress);
      const altitude = rise * THREE.MathUtils.smoothstep(edge, 0, 0.30);
      const ground = groundAt(x, z);
      position.set(x, ground + altitude, z);
      const bank = 0.26 * THREE.MathUtils.smoothstep(edge, 0.02, 0.18);
      const pitch = (progress < 0.5 ? -1 : 1) * 0.24
        * THREE.MathUtils.smoothstep(edge, 0, 0.09) * (1 - THREE.MathUtils.smoothstep(edge, 0.11, 0.32));
      rotation.set(pitch, heading - angle, bank, "YXZ");
      if (progress === 1) return "idle";
      const cruise = progress > 0.27 && progress < 0.73;
      return cruise && Math.sin(progress * Math.PI * 9) > -0.25 ? "glide" : "fly";
    },
  };
}
