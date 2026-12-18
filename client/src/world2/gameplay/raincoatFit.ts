import * as THREE from "three";

type BoneLookup = (name: string) => THREE.Object3D | undefined;

/** Fit the baked garment after the animation and vehicle IK have moved the bones. */
export function createRaincoatFit(visual: THREE.Group, bone: BoneLookup): (seated: boolean, elapsed: number) => void {
  visual.updateMatrixWorld(true);
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const inverse = new THREE.Matrix4();
  const direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const fromBakedAxes = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const hips = bone("Hips");
  const head = bone("Head");
  const neck = bone("Neck");
  const waist = new THREE.Vector3();
  const crown = new THREE.Vector3();
  const chest = new THREE.Vector3();
  const arms = (["Left", "Right"] as const).map((side) => ({
    shoulder: bone(`${side}Arm`),
    elbow: bone(`${side}ForeArm`),
    wrist: bone(`${side}Hand`),
    upper: visual.getObjectByName(`Garment_${side}_Upper`),
    lower: visual.getObjectByName(`Garment_${side}_Lower`),
    cuff: visual.getObjectByName(`Garment_${side}_Cuff`),
    sleeveElbow: visual.getObjectByName(`Garment_${side}_Elbow`),
  }));
  const torso = new THREE.Group();
  const hood = new THREE.Group();
  const hemPivot = new THREE.Group();
  const isLongCoat = Boolean(visual.getObjectByName("Garment_Hem_Long"));
  let seatedDrape = 0;
  let lastTime: number | undefined;
  const split = [...visual.children];
  visual.add(torso, hood, hemPivot);
  for (const panel of split) {
    if (/^Garment_(Left|Right)_/.test(panel.name)) continue;
    if (panel.name.startsWith("Garment_Hem")) {
      hemPivot.attach(panel);
      panel.position.y -= 1;
    } else if (panel.name.startsWith("Garment_Hood_")) {
      hood.attach(panel);
      panel.position.y -= 1.56;
    } else {
      torso.attach(panel);
      panel.position.y -= 1.01;
    }
  }

  const point = (joint: THREE.Object3D, out: THREE.Vector3) => joint.getWorldPosition(out).applyMatrix4(inverse);
  const flex = (panel: THREE.Object3D | undefined, amount: number) => {
    if (panel instanceof THREE.Mesh && panel.morphTargetInfluences?.length) {
      panel.morphTargetInfluences[0] = amount;
    }
  };
  const fitPanel = (panel: THREE.Object3D | undefined, a: THREE.Vector3, b: THREE.Vector3, width: number) => {
    if (!panel) return;
    direction.subVectors(b, a);
    panel.position.copy(a);
    panel.scale.set(width, width, direction.length());
    panel.quaternion.setFromUnitVectors(up, direction.normalize()).multiply(fromBakedAxes);
  };
  return (seated, elapsed) => {
    visual.updateWorldMatrix(true, false);
    inverse.copy(visual.matrixWorld).invert();
    for (const arm of arms) {
      if (!arm.shoulder || !arm.elbow || !arm.wrist) continue;
      const [shoulder, elbow, wrist] = points as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
      point(arm.shoulder, shoulder);
      point(arm.elbow, elbow);
      point(arm.wrist, wrist).lerp(elbow, 0.025);
      const width = THREE.MathUtils.clamp(shoulder.distanceTo(elbow) / 0.29, 0.75, 1.15);
      fitPanel(arm.upper, shoulder, elbow, width);
      fitPanel(arm.lower, elbow, wrist, width);
      fitPanel(arm.cuff, elbow, wrist, width);
      arm.sleeveElbow?.position.copy(elbow);
      const bend = 1 - shoulder.sub(elbow).normalize().dot(direction.subVectors(elbow, wrist).normalize());
      flex(arm.upper, bend * 0.32);
      flex(arm.lower, bend * 0.44);
    }
    if (hips && neck) {
      point(hips, waist);
      point(neck, chest);
      const waistHeight = waist.y + 0.041;
      direction.copy(chest).sub(waist);
      const shoulderWidth = arms[0]?.shoulder && arms[1]?.shoulder
        ? arms[0].shoulder.getWorldPosition(points[0]!).distanceTo(arms[1].shoulder.getWorldPosition(points[1]!))
        : 0.36;
      const width = THREE.MathUtils.clamp(shoulderWidth / 0.36, 0.83, 1.18);
      const torsoScale = THREE.MathUtils.clamp((direction.length() - 0.035) / 0.48, 0.84, 1.16);
      torso.position.set(waist.x, waistHeight, waist.z);
      torso.quaternion.setFromUnitVectors(up, direction.normalize());
      torso.scale.set(width, torsoScale, width);
      if (head) {
        point(head, crown);
        hood.position.copy(crown).addScaledVector(direction, -0.016);
        hood.quaternion.copy(torso.quaternion);
        hood.scale.setScalar(THREE.MathUtils.clamp(torsoScale + 0.08, 0.94, 1.10));
      }
      if (isLongCoat) {
        const dt = lastTime === undefined ? 1 : THREE.MathUtils.clamp(elapsed - lastTime, 0, 0.1);
        lastTime = elapsed;
        seatedDrape = THREE.MathUtils.damp(seatedDrape, Number(seated), 18, dt);
        for (const panel of hemPivot.children) {
          if (panel instanceof THREE.Mesh && panel.morphTargetInfluences?.length === 2) {
            panel.morphTargetInfluences[0] = (0.23 - seatedDrape * 0.06) * Math.sin(elapsed * (seated ? 7 : 4));
            panel.morphTargetInfluences[1] = seatedDrape;
          }
        }
        hemPivot.position.copy(torso.position);
        hemPivot.quaternion.copy(torso.quaternion);
        hemPivot.scale.copy(torso.scale);
        return;
      }
      for (const panel of hemPivot.children) {
        flex(panel, seated ? 0.79 + 0.16 * Math.sin(elapsed * 7) : 0.24 * Math.sin(elapsed * 4));
      }
      hemPivot.position.set(waist.x, waistHeight, waist.z);
      hemPivot.rotation.x = seated ? -0.65 : THREE.MathUtils.clamp((chest.z - waist.z) * -0.40, -0.2, 0.2);
      hemPivot.scale.set(seated ? width * 1.10 : width, seated ? 0.72 : torsoScale, seated ? width * 1.16 : width);
    }
  };
}
