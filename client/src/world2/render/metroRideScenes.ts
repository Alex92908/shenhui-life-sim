import * as THREE from "three";
import type { CharacterRig } from "../gameplay/character";

export function createMetroRideScenes(scene: THREE.Scene, train: THREE.Group, names: readonly string[], rig?: CharacterRig) {
  const local = new THREE.Group();
  const platform = new THREE.Group();
  platform.name = "地铁站台";
  const cabin = new THREE.Group();
  cabin.name = "地铁车厢内景";
  const route = new THREE.Group();
  route.name = "地面及高架轨道";
  const underground = new THREE.Group();
  const canopy = new THREE.Group();
  platform.add(underground, canopy);
  local.add(platform, route);
  train.add(cabin);
  scene.add(local);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const tile = new THREE.MeshBasicMaterial({ color: 0xaab4b3 });
  const wall = new THREE.MeshBasicMaterial({ color: 0xd8dfde });
  const base = new THREE.MeshBasicMaterial({ color: 0x3d4a54 });
  const rail = new THREE.MeshBasicMaterial({ color: 0x65747b });
  const seat = new THREE.MeshBasicMaterial({ color: 0x187d84 });
  const light = new THREE.MeshBasicMaterial({ color: 0xf0fbff });
  const tactile = new THREE.MeshBasicMaterial({ color: 0xe5bb53 });
  const signs: THREE.MeshBasicMaterial[] = [];
  function block(group: THREE.Group, material: THREE.Material, x: number, y: number, z: number,
    sizeX: number, sizeY: number, sizeZ: number) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sizeX, sizeY, sizeZ);
    group.add(mesh);
    return mesh;
  }

  block(platform, tile, 4.7, 0.55, 0, 6.3, 1.1, 54);
  block(platform, tactile, 1.71, 1.108, 0, 0.28, 0.04, 54);
  block(underground, base, 7.8, 4.3, 0, 0.25, 6.4, 54);
  block(underground, wall, 4.6, 5.35, 5.4, 6.6, 0.26, 43.2);
  block(underground, wall, 4.6, 6.7, -21.6, 6.6, 0.26, 10.8);
  block(underground, wall, 4.8, 3.2, -26.8, 6.2, 4.3, 0.25);
  block(canopy, tile, 4.68, 5.28, 0, 6.1, 0.26, 49.6);
  block(canopy, rail, 7.68, 1.66, 0, 0.18, 1.06, 54);
  block(canopy, base, 3.1, -0.4, 0, 9.6, 0.74, 54);
  block(route, base, 0, -0.33, 0, 4.2, 0.62, 96);
  for (const side of [-1, 1]) {
    block(route, rail, side * 0.7, 0.08, 0, 0.10, 0.14, 96);
    block(route, tile, side * 2, 0.16, 0, 0.18, 0.7, 96);
  }
  block(platform, light, 4.4, 5.18, 0, 0.15, 0.07, 47);
  block(platform, rail, -0.7, 0.08, 0, 0.07, 0.14, 54);
  block(platform, rail, 0.7, 0.08, 0, 0.07, 0.14, 54);
  for (let i = 0; i < 17; i++) {
    const rise = (i + 1) * 0.22;
    block(platform, tile, 5.8, 1.08 + rise / 2, -13 - i * 0.3, 1.95, rise, 0.3);
  }
  for (const z of [-22, -4, 11, 25]) {
    block(platform, wall, 6.9, 3.2, z, 0.42, 4.1, 0.42);
    block(platform, seat, 6.7, 3.86, z, 0.2, 0.21, 1);
  }
  const sign = block(platform, wall, 4.6, 4.0, -6.5, 4.2, 0.72, 0.095);
  names.forEach((name) => {
    const canvas = document.createElement("canvas");
    canvas.width = 768; canvas.height = 112;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#136359";
    ctx.fillRect(0, 0, 768, 112);
    ctx.font = "750 57px system-ui, sans-serif";
    ctx.fillStyle = "#f5fcfc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${name.replace(/站$/, "")}站   站台`, 384, 58, 728);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    signs.push(new THREE.MeshBasicMaterial({ map }));
  });

  block(cabin, base, 0, 0.79, 0, 2.85, 0.17, 15.4);
  block(cabin, wall, 0, 3.18, 0, 2.86, 0.13, 15.4);
  block(cabin, wall, 0, 1.99, 7.65, 2.8, 2.35, 0.13);
  block(cabin, wall, 0, 1.99, -7.65, 2.8, 2.35, 0.13);
  for (const x of [-1.39, 1.39]) {
    block(cabin, wall, x, 1.31, 0, 0.13, 0.95, 15.4);
    block(cabin, wall, x, 2.93, 0, 0.13, 0.38, 15.4);
    block(cabin, light, x * 0.76, 3.099, 0, 0.13, 0.038, 14.8);
    block(cabin, rail, x * 0.53, 2.87, 0, 0.034, 0.034, 14.8);
    block(cabin, rail, x * 0.94, 0.92, 0, 0.08, 0.12, 15.4);
    for (const z of [-6.15, -2.05, 2.05, 6.15]) {
      block(cabin, wall, x, 2.22, z + 1.35, 0.115, 1.07, 1.04);
      block(cabin, seat, x * 0.8, 1.23, z, 0.53, 0.12, 2.3);
      block(cabin, seat, x * 0.95, 1.49, z, 0.12, 0.52, 2.3);
      block(cabin, rail, x * 0.55, 1.99, z + 1.22, 0.042, 2.24, 0.042);
      block(cabin, rail, x * 0.95, 2.02, z + 1.35, 0.022, 2.03, 0.024);
      block(cabin, tactile, x * 0.93, 0.885, z + 1.35, 0.084, 0.022, 1.02);
      for (const shift of [-0.62, 0.59]) {
        block(cabin, rail, x * 0.53, 2.75, z + shift, 0.025, 0.25, 0.028);
        block(cabin, seat, x * 0.53, 2.61, z + shift, 0.085, 0.041, 0.18);
      }
    }
  }

  const offset = new THREE.Vector3();
  const inspector = rig?.createActor({ faceSeed: "地铁巡检员", shirt: 0x254955 });
  let inspectorClock = 0;
  if (inspector) {
    inspector.group.name = "地铁巡检员";
    inspector.setState("walk");
    cabin.add(inspector.group);
  }
  return {
    stage(position: THREE.Vector3, yaw: number, station: number, covered: boolean, descent: number, view: THREE.Vector3, target: THREE.Vector3) {
      local.visible = true;
      platform.visible = true;
      route.visible = false;
      underground.visible = covered;
      canopy.visible = !covered;
      cabin.visible = false;
      local.position.copy(position);
      local.rotation.y = yaw;
      sign.material = signs[station] ?? wall;
      const ramp = THREE.MathUtils.clamp(descent, 0, 1);
      offset.set(5.55 - ramp * 2.65, 6.05 - ramp * 3.05, -19.4 + ramp * 13.5);
      view.copy(offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(position));
      offset.set(0.4 + (1 - ramp) * 3.85, 1.93, 1.0);
      target.copy(offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(position));
    },
    inside(view: THREE.Vector3, target: THREE.Vector3, dt: number) {
      local.visible = false;
      cabin.visible = true;
      if (inspector) {
        inspectorClock += dt;
        const cycle = inspectorClock % 10;
        inspector.group.position.set(-0.31, 0.87, cycle < 5 ? -1.1 + cycle * 1.05 : 4.15 - (cycle - 5) * 1.05);
        inspector.setFacing(cycle < 5 ? 0 : Math.PI);
        inspector.update(dt);
      }
      train.updateMatrixWorld(true);
      view.copy(train.localToWorld(offset.set(0.53, 2.26, -6.55)));
      target.copy(train.localToWorld(offset.set(-0.24, 2.06, 5.7)));
    },
    outside(position: THREE.Vector3, yaw: number) {
      local.visible = true;
      platform.visible = false;
      cabin.visible = false;
      route.visible = true;
      local.position.copy(position);
      local.rotation.y = yaw;
    },
    dispose() {
      if (inspector) { inspector.group.removeFromParent(); inspector.dispose(); }
      local.removeFromParent(); cabin.removeFromParent();
      box.dispose();
      for (const material of [tile, wall, base, rail, seat, light, tactile, ...signs]) material.dispose();
      for (const material of signs) material.map?.dispose();
    },
  };
}
