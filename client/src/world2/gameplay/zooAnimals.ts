import * as THREE from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { SliceGreenArea } from "../cityData";
import { PEAKS } from "../data/shenzhenWide";
import { createGLTFLoader } from "./modelLoader";
import { createBirdFlight, PIGEON_MODEL } from "./birdFlight";

/**
 * 深圳野生动物园 (Shenzhen Safari Park) sits NORTH of Lishui Road (丽水路 is around z = -5370).
 * Moving the safari park center 165m north into the park interior (z = -5535) and building
 * fenced exhibition paddocks keeps giraffes, lions, zebras and wolves strictly inside the
 * safari park and off Lishui Road / Peking University Graduate School bus stop!
 */
const ZOO_ENTRANCE = { x: 2313.2, z: -5412.0 };
const ZOO_PARK_CENTER = { x: 2313.2, z: -5535.0 };
const SHOW = 135;
const LOAD = 280;

/** Distinct themed exhibition zones inside Shenzhen Safari Park (north of Lishui Rd). */
const ZOO_ZONES = {
  herbivore: { name: "食草动物区", x: 2278.0, z: -5515.0, radius: 26 },
  savanna: { name: "非洲草原区", x: 2348.0, z: -5520.0, radius: 26 },
  predator: { name: "猛兽谷", x: 2315.0, z: -5582.0, radius: 22 },
  primate: { name: "猿猴群岛", x: 2262.0, z: -5572.0, radius: 18 },
} as const;

type ZoneKey = keyof typeof ZOO_ZONES;

const SPECIES: ReadonlyArray<{
  file: string;
  height: number;
  count: number;
  speed: number;
  zone: ZoneKey;
}> = [
  { file: "giraffe-street.glb", height: 3.1, count: 3, speed: 0.72, zone: "savanna" },
  { file: "zebra-street.glb", height: 1.4, count: 3, speed: 1.12, zone: "savanna" },
  { file: "alpaca-street.glb", height: 1.18, count: 3, speed: 0.78, zone: "savanna" },
  { file: "bay-horse-street.glb", height: 1.6, count: 3, speed: 1.25, zone: "savanna" },
  { file: "red-deer-street.glb", height: 1.28, count: 4, speed: 0.92, zone: "herbivore" },
  { file: "red-deer-street.glb", height: 1.45, count: 2, speed: 1.0, zone: "herbivore" },
  { file: "dairy-cow-street.glb", height: 1.38, count: 2, speed: 0.6, zone: "herbivore" },
  { file: "bull-street.glb", height: 1.44, count: 2, speed: 0.65, zone: "herbivore" },
  { file: "donkey-street.glb", height: 1.12, count: 2, speed: 0.8, zone: "herbivore" },
  { file: "pig-street.glb", height: 0.58, count: 3, speed: 0.58, zone: "herbivore" },
  { file: "lion-street.glb", height: 1.14, count: 3, speed: 0.88, zone: "predator" },
  { file: "gray-wolf-street.glb", height: 0.82, count: 3, speed: 1.18, zone: "predator" },
  { file: "red-fox-street.glb", height: 0.48, count: 3, speed: 1.08, zone: "predator" },
  { file: "macaque-street.glb", height: 0.72, count: 4, speed: 1.2, zone: "primate" },
];

const MOUNTAIN_SPECIES = [
  { file: "macaque-street.glb", height: 0.68, speed: 1.28, tint: null },
  { file: "red-deer-street.glb", height: 1.24, speed: 1.05, tint: null },
  { file: "red-fox-street.glb", height: 0.46, speed: 1.12, tint: null },
  { file: "pig-street.glb", height: 0.66, speed: 0.85, tint: 0x4f3e32 }, // Wild boar (野猪)
  { file: "striped-snake-street.glb", height: 0.052, speed: 0.44, tint: null },
  { file: PIGEON_MODEL, height: 0.28, speed: 0.69, tint: null, flying: true },
] as const;

interface Animal {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idle: THREE.AnimationAction | null;
  walk: THREE.AnimationAction | null;
  walking: boolean;
  position: THREE.Vector3;
  home: THREE.Vector3;
  roamRadius: number;
  target: THREE.Vector3 | null;
  wait: number;
  speed: number;
  bird?: {
    flight: ReturnType<typeof createBirdFlight> | null;
    wait: number;
    pose: "idle" | "fly" | "glide";
    actions: Record<"idle" | "fly" | "glide", THREE.AnimationAction>;
  };
  phase: number;
}

const loader = createGLTFLoader();

function exactClip(clips: THREE.AnimationClip[], name: string): THREE.AnimationClip | undefined {
  return clips.find((clip) => (clip.name.split("|").pop() ?? clip.name) === name);
}

function buildSafariParkEnclosure(groundAt: (x: number, z: number) => number): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = "shenzhen-safari-park-grounds";
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const turfMat = new THREE.MeshStandardMaterial({ color: 0x4f7842, roughness: 0.92 });
  const savannaMat = new THREE.MeshStandardMaterial({ color: 0x8f8254, roughness: 0.94 });
  const fenceWoodMat = new THREE.MeshStandardMaterial({ color: 0x6e4f35, roughness: 0.85 });
  const gateStoneMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb8, roughness: 0.8 });
  const gateRoofMat = new THREE.MeshStandardMaterial({ color: 0x2d6b4e, roughness: 0.65 });
  materials.push(turfMat, savannaMat, fenceWoodMat, gateStoneMat, gateRoofMat);

  const discGeo = new THREE.CircleGeometry(1, 28);
  discGeo.rotateX(-Math.PI / 2);
  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.35, 8);
  const railGeo = new THREE.BoxGeometry(1, 0.1, 0.08);
  const pillarGeo = new THREE.BoxGeometry(1.4, 5.8, 1.4);
  const lintelGeo = new THREE.BoxGeometry(12.5, 1.3, 1.8);
  geometries.push(discGeo, postGeo, railGeo, pillarGeo, lintelGeo);

  // Entrance gate arch facing Lishui Rd on the south edge of the park
  const gateY = groundAt(ZOO_ENTRANCE.x, ZOO_ENTRANCE.z);
  for (const side of [-4.6, 4.6]) {
    const pillar = new THREE.Mesh(pillarGeo, gateStoneMat);
    pillar.position.set(ZOO_ENTRANCE.x + side, gateY + 2.9, ZOO_ENTRANCE.z);
    group.add(pillar);
  }
  const lintel = new THREE.Mesh(lintelGeo, gateRoofMat);
  lintel.position.set(ZOO_ENTRANCE.x, gateY + 6.1, ZOO_ENTRANCE.z);
  group.add(lintel);

  // Build grass/savanna ground pads and wooden paddock fences for each zone
  for (const [key, zone] of Object.entries(ZOO_ZONES) as [ZoneKey, (typeof ZOO_ZONES)[ZoneKey]][]) {
    const zy = groundAt(zone.x, zone.z);
    const pad = new THREE.Mesh(discGeo, key === "savanna" ? savannaMat : turfMat);
    pad.position.set(zone.x, zy + 0.03, zone.z);
    pad.scale.set(zone.radius + 2.5, 1, zone.radius + 2.5);
    pad.receiveShadow = true;
    group.add(pad);

    const fenceR = zone.radius + 1.8;
    const segments = 24;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const x0 = zone.x + Math.cos(a0) * fenceR;
      const z0 = zone.z + Math.sin(a0) * fenceR;
      const x1 = zone.x + Math.cos(a1) * fenceR;
      const z1 = zone.z + Math.sin(a1) * fenceR;
      const py = groundAt(x0, z0);

      const post = new THREE.Mesh(postGeo, fenceWoodMat);
      post.position.set(x0, py + 0.67, z0);
      group.add(post);

      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const midX = (x0 + x1) / 2;
      const midZ = (z0 + z1) / 2;
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      for (const h of [0.48, 0.98]) {
        const rail = new THREE.Mesh(railGeo, fenceWoodMat);
        rail.scale.set(segLen, 1, 1);
        rail.position.set(midX, py + h, midZ);
        rail.rotation.y = yaw + Math.PI / 2;
        group.add(rail);
      }
    }
  }

  return {
    group,
    dispose() {
      group.removeFromParent();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/** Quaternius & regional wildlife: safari park animals stay inside their fenced zoo paddocks; mountain monkeys, wild boars, snakes and forest birds stay on elevated mountain peaks and deep woodlands away from streets. */
export function createZoo(
  scene: THREE.Scene,
  groundAt: (x: number, z: number) => number,
  initialAreas: SliceGreenArea[] = [],
) {
  const animals: Animal[] = [];
  const mountainAnimals: Animal[] = [];
  let enclosure: ReturnType<typeof buildSafariParkEnclosure> | null = null;
  let disposed = false;
  let started = false;
  let mountainTemplatesLoaded = false;
  let mountainTemplatesReady = false;
  const mountainTemplates = new Map<string, { template: THREE.Object3D; clips: THREE.AnimationClip[] }>();
  let habitatSites: { x: number; z: number; radius: number }[] = [];

  const updateHabitats = (areas: SliceGreenArea[]) => {
    const sites: { x: number; z: number; radius: number }[] = PEAKS.map((peak) => ({
      x: peak.x,
      z: peak.z,
      radius: 34,
    }));
    for (const area of areas) {
      if (!/^(wood|forest|nature_reserve)$/i.test(area.kind) || area.footprint.length < 4) continue;
      const ring = area.footprint.slice(0, -1);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [px, pz] of ring) {
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minZ = Math.min(minZ, pz);
        maxZ = Math.max(maxZ, pz);
      }
      // Only spawn mountain/forest wildlife on genuinely large or elevated mountain woodlands,
      // never on small roadside greenbelts or university campus lawns.
      const span = Math.min(maxX - minX, maxZ - minZ);
      if (span < 110) continue;
      const cx = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
      const cz = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
      if (groundAt(cx, cz) < 12 && span < 220) continue;
      if (!sites.some((site) => Math.hypot(site.x - cx, site.z - cz) < 140)) sites.push({ x: cx, z: cz, radius: 22 });
    }
    habitatSites = sites;
  };
  updateHabitats(initialAreas);

  const load = () => {
    if (!enclosure) {
      enclosure = buildSafariParkEnclosure(groundAt);
      scene.add(enclosure.group);
    }
    const slotByZone: Record<ZoneKey, number> = {
      herbivore: 0,
      savanna: 0,
      predator: 0,
      primate: 0,
    };
    const totalByZone: Record<ZoneKey, number> = {
      herbivore: 0,
      savanna: 0,
      predator: 0,
      primate: 0,
    };
    for (const s of SPECIES) totalByZone[s.zone] += s.count;

    for (const species of SPECIES) {
      void loader.loadAsync(`./models/world/animals/${species.file}`).then((gltf) => {
        if (disposed) return;
        const template = gltf.scene;
        template.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(template);
        const size = bounds.getSize(new THREE.Vector3());
        const factor = species.height / Math.max(size.y, 0.01);
        const center = bounds.getCenter(new THREE.Vector3());
        template.scale.multiplyScalar(factor);
        template.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
        template.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        });
        const idleClip = gltf.animations.length ? (exactClip(gltf.animations, "Idle") ?? gltf.animations[0]) : undefined;
        const walkClip = idleClip ? (exactClip(gltf.animations, "Walk") ?? idleClip) : undefined;
        const zone = ZOO_ZONES[species.zone];
        const zoneTotal = Math.max(1, totalByZone[species.zone]);
        for (let n = 0; n < species.count; n++) {
          const slot = slotByZone[species.zone]++;
          const ring = 5 + (slot % 3) * 5.5;
          const angle = (slot / zoneTotal) * Math.PI * 2;
          const x = zone.x + Math.cos(angle) * ring;
          const z = zone.z + Math.sin(angle) * ring;
          const model = skeletonClone(template);
          // Parametric Animal Variation: subtle body scale (juvenile / adult / alpha) and coat shade per individual
          const scaleVar = 0.88 + (n % 3) * 0.11;
          const coatShades = [0xffffff, 0xf2e4d4, 0xd8c6b2, 0xe8d8c8] as const;
          const shadeHex = coatShades[n % coatShades.length]!;
          if (shadeHex !== 0xffffff) {
            model.traverse((obj) => {
              const mesh = obj as THREE.Mesh;
              if (!mesh.isMesh) return;
              const tint = (m: THREE.Material) => {
                const cloned = (m as THREE.MeshStandardMaterial).clone();
                if (cloned.color) cloned.color.multiply(new THREE.Color(shadeHex));
                return cloned;
              };
              mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
            });
          }
          const group = new THREE.Group();
          group.name = `zoo-${species.file}`;
          group.position.set(x, groundAt(x, z), z);
          group.scale.setScalar(scaleVar);
          group.add(model);
          scene.add(group);
          const mixer = idleClip && walkClip ? new THREE.AnimationMixer(model) : null;
          const idle = mixer && idleClip ? mixer.clipAction(idleClip) : null;
          const walk = mixer && walkClip ? mixer.clipAction(walkClip) : null;
          idle?.play();
          animals.push({
            group,
            mixer,
            idle,
            walk,
            walking: false,
            position: new THREE.Vector3(x, group.position.y, z),
            home: new THREE.Vector3(zone.x, 0, zone.z),
            roamRadius: zone.radius - 2.2,
            target: null,
            wait: Math.random() * 2,
            speed: species.speed,
            phase: Math.random() * Math.PI * 2,
          });
        }
      }).catch((error: unknown) => console.warn(`[world2] zoo model unavailable: ${species.file}`, error));
    }
  };

  const spawnMountainSite = (site: { x: number; z: number; radius: number }) => {
    for (let i = 0; i < MOUNTAIN_SPECIES.length; i++) {
      const spec = MOUNTAIN_SPECIES[i]!;
      const loaded = mountainTemplates.get(spec.file);
      if (!loaded) continue;
      const count = spec.file === "macaque-street.glb" || spec.file === PIGEON_MODEL ? 2 : 1;
      for (let c = 0; c < count; c++) {
        const angle = ((i * 2 + c) / 6) * Math.PI * 2;
        const r = 3 + c * 3.5;
        const x = site.x + Math.cos(angle) * r;
        const z = site.z + Math.sin(angle) * r;
        const model = skeletonClone(loaded.template);
        if (spec.tint !== null) {
          model.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.material = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
              const cloned = (m as THREE.MeshStandardMaterial).clone();
              cloned.color.setHex(spec.tint!);
              return cloned;
            });
          });
        }
        const group = new THREE.Group();
        group.name = `mountain-${spec.file}`;
        const fly = "flying" in spec && spec.flying === true;
        const y = groundAt(x, z);
        group.position.set(x, y, z);
        group.add(model);
        scene.add(group);
        const idleClip = loaded.clips.length ? (exactClip(loaded.clips, "Idle") ?? loaded.clips[0]) : undefined;
        const walkClip = idleClip ? (exactClip(loaded.clips, "Walk") ?? idleClip) : undefined;
        const mixer = idleClip && walkClip ? new THREE.AnimationMixer(model) : null;
        const idle = mixer && idleClip ? mixer.clipAction(idleClip) : null;
        const walk = mixer && walkClip ? mixer.clipAction(walkClip) : null;
        const flyClip = exactClip(loaded.clips, "Fly");
        const glideClip = exactClip(loaded.clips, "Glide");
        const bird = fly && mixer && idle && flyClip && glideClip ? {
          flight: null,
          wait: 2 + c * 3,
          pose: "idle" as const,
          actions: { idle, fly: mixer.clipAction(flyClip), glide: mixer.clipAction(glideClip) },
        } : undefined;
        idle?.play();
        mixer?.update(0);
        mountainAnimals.push({
          group,
          mixer,
          idle,
          walk,
          walking: false,
          position: new THREE.Vector3(x, y, z),
          home: new THREE.Vector3(site.x, 0, site.z),
          roamRadius: site.radius,
          target: null,
          wait: Math.random() * 1.5,
          speed: spec.speed,
          bird,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  };

  const spawnedSites = new Set<string>();
  const ensureMountainTemplates = () => {
    if (mountainTemplatesLoaded) return;
    mountainTemplatesLoaded = true;
    void Promise.allSettled(MOUNTAIN_SPECIES.map((spec) => {
      return loader.loadAsync(`./models/world/animals/${spec.file}`).then((gltf) => {
        if (disposed) return;
        const tpl = gltf.scene;
        tpl.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(tpl);
        const size = bounds.getSize(new THREE.Vector3());
        const factor = spec.height / Math.max(size.y, 0.01);
        const center = bounds.getCenter(new THREE.Vector3());
        tpl.scale.multiplyScalar(factor);
        tpl.position.set(-center.x * factor, -bounds.min.y * factor, -center.z * factor);
        tpl.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        });
        mountainTemplates.set(spec.file, { template: tpl, clips: gltf.animations });
      }).catch((error: unknown) => console.warn(`[world2] mountain wildlife unavailable: ${spec.file}`, error));
    })).then(() => { mountainTemplatesReady = true; });
  };

  const tickAnimal = (animal: Animal, dt: number, focus: { x: number; z: number }) => {
    animal.phase += dt;
    const visible = Math.hypot(animal.position.x - focus.x, animal.position.z - focus.z) < SHOW;
    animal.group.visible = visible;
    if (!visible) return;
    const bird = animal.bird;
    if (bird && animal.mixer) {
      bird.wait -= dt;
      bird.flight ??= bird.wait <= 0 ? createBirdFlight(animal.position, animal.group.rotation.y, 10, 4.5) : null;
      if (bird.flight) {
        const pose = bird.flight.step(dt, groundAt, animal.position, animal.group.rotation);
        if (pose !== bird.pose) {
          bird.actions[bird.pose].fadeOut(0.2);
          bird.actions[pose].reset().fadeIn(0.2).play();
          bird.pose = pose;
        }
        if (pose === "idle") {
          bird.flight = null;
          bird.wait = 12 + Math.random() * 10;
        }
        animal.group.position.copy(animal.position);
        animal.mixer.update(dt);
        return;
      }
      animal.mixer.update(dt);
      return;
    }
    if (!animal.target) {
      animal.wait -= dt;
      if (animal.wait <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 3.0 + Math.random() * Math.min(11, animal.roamRadius * 0.65);
        let x = animal.home.x + Math.cos(angle) * radius;
        let z = animal.home.z + Math.sin(angle) * radius;
        const fromCenter = Math.hypot(x - animal.home.x, z - animal.home.z);
        if (fromCenter > animal.roamRadius) {
          x = animal.home.x + ((x - animal.home.x) / fromCenter) * animal.roamRadius;
          z = animal.home.z + ((z - animal.home.z) / fromCenter) * animal.roamRadius;
        }
        if (Math.hypot(x - animal.position.x, z - animal.position.z) > 1.2) {
          animal.target = new THREE.Vector3(x, 0, z);
        } else animal.wait = 1.2;
      }
    }
    let walking = false;
    if (animal.target) {
      const dx = animal.target.x - animal.position.x;
      const dz = animal.target.z - animal.position.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, dt * animal.speed);
      animal.position.x += (dx / Math.max(distance, 1e-5)) * step;
      animal.position.z += (dz / Math.max(distance, 1e-5)) * step;
      const desiredYaw = Math.atan2(dx, dz);
      const currentYaw = animal.group.rotation.y;
      const turn = Math.atan2(Math.sin(desiredYaw - currentYaw), Math.cos(desiredYaw - currentYaw));
      animal.group.rotation.y += THREE.MathUtils.clamp(turn, -dt * 3.2, dt * 3.2);
      walking = distance > 0.08;
      if (distance <= 0.08) {
        animal.target = null;
        animal.wait = 1.8 + Math.random() * 3.5;
      }
    }
    const groundY = groundAt(animal.position.x, animal.position.z);
    animal.position.y = groundY;
    animal.group.position.copy(animal.position);
    if (animal.mixer && animal.idle && animal.walk && walking !== animal.walking) {
      const next = walking ? animal.walk : animal.idle;
      const prev = walking ? animal.idle : animal.walk;
      prev.fadeOut(0.2);
      next.reset().fadeIn(0.2).play();
      animal.walking = walking;
    } else if (!animal.mixer) {
      animal.walking = walking;
      if (walking) {
        animal.group.position.y += Math.abs(Math.sin(animal.phase * 6)) * 0.04;
      }
    }
    animal.mixer?.update(dt);
  };

  return {
    setAreas(areas: SliceGreenArea[]) {
      if (disposed) return;
      updateHabitats(areas);
    },
    update(dt: number, focus: { x: number; z: number }) {
      const parkDistance = Math.hypot(focus.x - ZOO_PARK_CENTER.x, focus.z - ZOO_PARK_CENTER.z);
      if (!started && parkDistance < LOAD) {
        started = true;
        load();
      }
      if (enclosure) {
        enclosure.group.visible = parkDistance < SHOW + 85;
      }
      for (const site of habitatSites) {
        if (Math.hypot(focus.x - site.x, focus.z - site.z) < LOAD) {
          ensureMountainTemplates();
          const key = `${Math.round(site.x)},${Math.round(site.z)}`;
          if (!spawnedSites.has(key) && mountainTemplatesReady && mountainTemplates.size > 0) {
            spawnedSites.add(key);
            spawnMountainSite(site);
          }
        }
      }
      for (const animal of animals) tickAnimal(animal, dt, focus);
      for (const animal of mountainAnimals) tickAnimal(animal, dt, focus);
    },
    dispose() {
      disposed = true;
      enclosure?.dispose();
      enclosure = null;
      for (const animal of [...animals, ...mountainAnimals]) {
        animal.mixer?.stopAllAction();
        scene.remove(animal.group);
      }
      animals.length = 0;
      mountainAnimals.length = 0;
    },
  };
}
