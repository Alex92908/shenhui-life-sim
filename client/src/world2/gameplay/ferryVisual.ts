import * as THREE from "three";

export function makeCoastalFerry() {
  const ferry = new THREE.Group();
  const shell = new THREE.Group();
  shell.name = "客船船体";
  ferry.add(shell);
  const hull = new THREE.MeshStandardMaterial({ color: 0x15364c, metalness: 0.12, roughness: 0.42 });
  const body = new THREE.MeshStandardMaterial({ color: 0xf1f4ef, metalness: 0.13, roughness: 0.43 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x368d8a, metalness: 0.24, roughness: 0.33 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x215069, metalness: 0.28, roughness: 0.24 });
  const rail = new THREE.MeshStandardMaterial({ color: 0xa2b9c0, metalness: 0.46, roughness: 0.31 });
  const shape = new THREE.Shape([[-4.2, 11.6], [-4.3, 1], [-3.9, -6.6], [-2.7, -10.9], [0, -13.2],
    [2.7, -10.9], [3.9, -6.6], [4.3, 1], [4.2, 11.6]].map(([x, z]) => new THREE.Vector2(x, z)));
  const hullGeometry = new THREE.ExtrudeGeometry(shape, { depth: 1.5, bevelSize: 0.24, bevelThickness: 0.22, bevelSegments: 2 });
  hullGeometry.rotateX(-Math.PI / 2);
  const vessel = new THREE.Mesh(hullGeometry, hull);
  vessel.position.y = -0.40;
  shell.add(vessel);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const block = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = new THREE.Mesh(cube, material);
    mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
    shell.add(mesh);
  };
  block(body, 0, 1.11, -0.25, 7.64, 0.32, 20.7);
  block(body, 0, 2.49, -0.1, 6.8, 2.51, 15.35);
  block(trim, 0, 3.83, -0.1, 7.13, 0.28, 15.86);
  block(body, 0, 4.45, 2.55, 4.98, 1.20, 5.62);
  block(glass, 0, 4.6, 5.38, 4.60, 0.75, 0.12);
  block(body, 0, 5.13, 2.55, 5.15, 0.23, 5.91);
  block(glass, 0, 2.79, 7.62, 5.95, 1.17, 0.14);
  block(rail, 0, 5.55, 1.73, 0.09, 1.05, 0.09);
  block(rail, 0, 6.08, 1.73, 1.85, 0.07, 0.13);
  for (const side of [-1, 1]) {
    block(trim, side * 3.46, 1.69, -0.1, 0.12, 0.27, 15.4);
    block(rail, side * 3.75, 2.12, -0.22, 0.09, 0.08, 20.48);
    for (let z = -6.9; z < 7.5; z += 1.82) {
      block(glass, side * 3.423, 2.7, z, 0.07, 1.08, 1.51);
      block(rail, side * 3.75, 1.69, z, 0.075, 0.93, 0.075);
    }
  }

  // Translucent, tapered wake that moves with the ship rather than leaving
  // a rectangular white plane over the water.
  const wake = new THREE.BufferGeometry();
  wake.setAttribute("position", new THREE.Float32BufferAttribute([
    -3.5, 0, -11.5, -13.3, 0, -48, -8.9, 0, -47.5,
    -3.5, 0, -11.5, -8.9, 0, -47.5, -1.1, 0, -11.5,
    3.5, 0, -11.5, 8.9, 0, -47.5, 13.3, 0, -48,
    3.5, 0, -11.5, 1.1, 0, -11.5, 8.9, 0, -47.5,
  ], 3));
  const wash = new THREE.Mesh(wake, new THREE.MeshBasicMaterial({ color: 0xe5fdfe, side: THREE.DoubleSide, transparent: true, opacity: 0.23, depthWrite: false }));
  wash.name = "客船尾流";
  wash.position.y = 0.026;
  ferry.add(wash);
  return ferry;
}
