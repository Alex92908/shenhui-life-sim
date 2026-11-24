import * as THREE from "three";
import { BAOAN_RUNWAYS, BAOAN_TERMINAL, type AirportRunway } from "../data/baoanAirport";

export function createBaoanAirport(
  scene: THREE.Scene,
  terminal = BAOAN_TERMINAL,
  runways: readonly AirportRunway[] = BAOAN_RUNWAYS,
) {
  const root = new THREE.Group();
  root.name = `${terminal.name} · 跑道`;
  root.position.set(terminal.x, 0, terminal.z);
  root.visible = false;
  scene.add(root);

  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const pavement = new THREE.MeshStandardMaterial({ color: 0x4b5158, roughness: 0.96 });
  const paint = new THREE.MeshBasicMaterial({ color: 0xf5f2db });
  const border = new THREE.MeshStandardMaterial({ color: 0x536453, roughness: 1 });
  const signal = new THREE.MeshBasicMaterial({ color: 0xffe6aa });
  const strips = new THREE.InstancedMesh(geometry, paint, runways.length * 155);
  const lights = new THREE.InstancedMesh(geometry, signal, runways.length * 205);
  const marker = new THREE.Object3D();
  const signTextures: THREE.CanvasTexture[] = [];
  const signMaterials: THREE.MeshBasicMaterial[] = [];
  let stripCount = 0, lampCount = 0;

  for (const { north, south, width, ref } of runways) {
    const dx = north[0] - south[0], dz = north[1] - south[1];
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const at = (x: number, y: number, along: number) => {
      marker.position.set(south[0] - root.position.x + (dz * x + dx * along) / length,
        y, south[1] - root.position.z + (-dx * x + dz * along) / length);
      marker.rotation.y = yaw;
    };
    const surface = (material: THREE.Material, y: number, w: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = ref;
      at(0, y, length / 2);
      mesh.position.copy(marker.position);
      mesh.rotation.y = yaw;
      mesh.scale.set(w, 1, length);
      root.add(mesh);
    };
    surface(border, 0.097, width + 20);
    surface(pavement, 0.14, width);
    const paintAt = (x: number, along: number, w: number, d: number) => {
      at(x, 0.152, along);
      marker.scale.set(w, 1, d);
      marker.updateMatrix();
      strips.setMatrixAt(stripCount++, marker.matrix);
    };
    for (let d = 155; d < length - 130; d += 57) paintAt(0, d, 0.88, 30);
    for (const side of [-1, 1]) {
      paintAt(side * (width / 2 - 1.4), length / 2, 0.72, length - 22);
      for (const end of [32, length - 32]) {
        for (const frac of [0.13, 0.21, 0.29, 0.37, 0.45]) paintAt(side * frac * width, end, 1.7, 26);
      }
      for (let d = 18; d < length; d += 49) {
        at(side * (width / 2 + 0.6), 0.161, d);
        marker.scale.set(0.65, 1, 0.65);
        marker.updateMatrix();
        lights.setMatrixAt(lampCount++, marker.matrix);
      }
    }
    ref.split("/").reverse().forEach((number, index) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#f5f2db";
      ctx.font = "800 122px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(number, 128, 128, 226);
      const map = new THREE.CanvasTexture(canvas);
      const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
      const marking = new THREE.Mesh(geometry, material);
      at(0, 0.159, index === 0 ? 83 : length - 83);
      marking.position.copy(marker.position);
      marking.rotation.y = yaw + (index ? 0 : Math.PI);
      marking.scale.set(22, 1, 23);
      signTextures.push(map);
      signMaterials.push(material);
      root.add(marking);
    });
  }
  strips.count = stripCount;
  lights.count = lampCount;
  root.add(strips, lights);

  return {
    update(x: number, z: number, exterior: boolean) {
      const visible = exterior && (x - root.position.x) ** 2 + (z - root.position.z) ** 2 < 8_000 ** 2;
      root.visible = visible;
    },
    dispose() {
      root.removeFromParent();
      strips.dispose(); lights.dispose(); geometry.dispose(); pavement.dispose(); paint.dispose(); border.dispose(); signal.dispose();
      for (const material of signMaterials) material.dispose();
      for (const texture of signTextures) texture.dispose();
    },
  };
}
