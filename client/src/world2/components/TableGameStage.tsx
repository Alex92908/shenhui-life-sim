import { useEffect, useRef } from "react";
import * as THREE from "three";
import { applyCyclingLimbIK, loadCharacterRig, mixamoBone, orientHandWorld } from "../gameplay/character";
import { configureGLTFRenderer, createGLTFLoader } from "../gameplay/modelLoader";

export interface TablePiece {
  label: string;
  color: string;
  model?: string;
  tint?: string;
  seat?: number;
}

interface TableGameFrame {
  hands: readonly (readonly (TablePiece | null)[])[];
  played: readonly TablePiece[];
  movingSeat: number;
  grid?: {
    cells: readonly (TablePiece | null)[];
    columns: number;
    rows: number;
    kind: "chess" | "xiangqi" | "stones";
  };
}

let kit: ReturnType<ReturnType<typeof createGLTFLoader>["loadAsync"]> | undefined;

export function TableGameStage({ mode, frame }: { mode: "mahjong" | "cards" | "board"; frame: TableGameFrame }) {
  const container = useRef<HTMLDivElement>(null);
  const update = useRef<(frame: TableGameFrame) => void>(() => {});
  const latest = useRef(frame);
  latest.current = frame;
  const seatCount = frame.hands.length;

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    configureGLTFRenderer(renderer);
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(37, 2.5, 0.05, 30);
    camera.position.set(2.05, 2.50, 2.75);
    camera.lookAt(0, 0.77, 0);
    scene.add(new THREE.HemisphereLight(0xfff6e7, 0x617b8f, 2.15));
    const key = new THREE.DirectionalLight(0xffead1, 2.1);
    key.position.set(3, 5, 4);
    scene.add(key);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x252f31, roughness: 0.91 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    let raf = 0;
    let disposed = false;
    let disposeStage = () => {};
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    kit ??= createGLTFLoader().loadAsync("./models/world/activities/table-games.glb");
    void Promise.all([kit, loadCharacterRig("remy")]).then(([{ scene: models }, rig]) => {
      if (disposed || rig.kind !== "glb") return;
      const table = models.getObjectByName("Table");
      const chair = models.getObjectByName("Chair");
      const token = models.getObjectByName(mode === "mahjong" ? "MahjongTile" : "PlayingCard");
      const grid = latest.current.grid;
      if (!table || !chair || (!token && !grid)) return;
      scene.add(table.clone(true));
      const board = grid ? models.getObjectByName("GridBoard")?.clone(true) : undefined;
      let boardInk: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | undefined;
      if (board && grid) {
        scene.add(board);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 512;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const padding = grid.kind === "chess" ? 0 : 25;
          ctx.strokeStyle = "#674124";
          ctx.lineWidth = 2;
          for (let row = 0; row < grid.rows; row++) {
            for (let col = 0; col < grid.columns; col++) {
              if (grid.kind === "chess") {
                ctx.fillStyle = (row + col) % 2 ? "#75573d" : "#e1c995";
                ctx.fillRect(col * 64, row * 64, 64, 64);
              } else {
                const x = padding + col * (512 - 2 * padding) / (grid.columns - 1);
                const y = padding + row * (512 - 2 * padding) / (grid.rows - 1);
                ctx.beginPath();
                if (col === 0) { ctx.moveTo(padding, y); ctx.lineTo(512 - padding, y); }
                if (row === 0) {
                  ctx.moveTo(x, padding);
                  if (grid.kind === "xiangqi" && col > 0 && col < grid.columns - 1) {
                    const span = (512 - 2 * padding) / (grid.rows - 1);
                    ctx.lineTo(x, padding + span * 4);
                    ctx.moveTo(x, padding + span * 5);
                  }
                  ctx.lineTo(x, 512 - padding);
                }
                ctx.stroke();
              }
            }
          }
          const gridTexture = new THREE.CanvasTexture(canvas);
          gridTexture.colorSpace = THREE.SRGBColorSpace;
          boardInk = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.67), new THREE.MeshBasicMaterial({ map: gridTexture, transparent: true }));
          boardInk.rotation.x = -Math.PI / 2;
          boardInk.position.y = .797;
          scene.add(boardInk);
        }
      }
      const gridPosition = (index: number) => {
        const { rows, columns, kind } = grid!;
        const gridHalfX = kind === "chess" ? .31 : .279;
        const gridHalfZ = kind === "chess" ? .335 : .302;
        const halfCell = kind === "chess" ? 0.5 : 0;
        return new THREE.Vector3(
          (index % columns + halfCell) / (columns - 1 + halfCell * 2) * gridHalfX * 2 - gridHalfX,
          .801,
          (Math.floor(index / columns) + halfCell) / (rows - 1 + halfCell * 2) * gridHalfZ * 2 - gridHalfZ,
        );
      };
      const start = new THREE.Vector3();
      const end = new THREE.Vector3();
      const palm = new THREE.Vector3();
      const wrist = new THREE.Vector3();
      const pole = new THREE.Vector3();
      const seatActors = Array.from({ length: seatCount }, (_, i) => {
        const yaw = (seatCount === 2 ? i * 2 : seatCount === 3 ? [0, 1, 3][i]! : i) * Math.PI / 2;
        const actor = rig.createActor({
          faceSeed: `table-seat-${i}`,
          shirt: [0x527488, 0x885b46, 0x5b6543, 0x4b465f][i],
          build: i === 1 ? "broad" : "average",
        });
        const seat = chair.clone(true);
        seat.position.set(Math.sin(yaw) * .85, 0, Math.cos(yaw) * .85);
        seat.rotation.y = yaw + Math.PI;
        actor.group.position.copy(seat.position);
        actor.setFacing(yaw + Math.PI);
        actor.setUmbrella?.(false);
        actor.setState("sit");
        scene.add(seat, actor.group);
        actor.update(0.5, undefined, { seatY: .455, floorY: 0 });
        return actor;
      });
      const markers = new Map<string, THREE.CanvasTexture>();
      const disposal = new Set<THREE.Material>();
      const paintGeo = new THREE.PlaneGeometry(mode === "mahjong" ? 0.034 : 0.057, mode === "mahjong" ? 0.047 : 0.080);
      const gridInk = new THREE.PlaneGeometry(.035, .035);
      const makeToken = (piece: TablePiece | null) => {
        const template = piece?.model ? models.getObjectByName(piece.model) : token;
        const prop = template?.clone(true) ?? new THREE.Group();
        if (piece?.tint) {
          prop.traverse((node) => {
            if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) {
              node.material = node.material.clone();
              node.material.color.set(piece.tint!);
              disposal.add(node.material);
            }
          });
        }
        if (piece?.label) {
          const key = `${piece.label}/${piece.color}`;
          let texture = markers.get(key);
          if (!texture) {
            const canvas = document.createElement("canvas");
            canvas.width = 128;
            canvas.height = 172;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.fillStyle = piece.color;
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.font = `700 ${piece.label.length > 2 ? 35 : 52}px system-ui`;
              ctx.fillText(piece.label, 64, 86);
            }
            texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            markers.set(key, texture);
          }
          const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
          const ink = new THREE.Mesh(mode === "board" ? gridInk : paintGeo, mat);
          ink.rotation.x = -Math.PI / 2;
          ink.position.y = mode === "mahjong" ? 0.015 : mode === "board" ? .014 : .002;
          disposal.add(mat);
          prop.add(ink);
        } else if (mode === "cards") {
          prop.rotation.z = Math.PI;
        }
        return prop;
      };
      const tokens = new THREE.Group();
      scene.add(tokens);
      let previous: TableGameFrame | undefined;
      let moving: THREE.Object3D | undefined;
      let changeAt = 0;
      let movingSeat = 0;
      function render(now: number) {
        const active = seatActors[movingSeat];
        if (moving && active) {
          const t = Math.min(1, (now - changeAt) / 590);
          for (const actor of seatActors) actor.update(1 / 60, undefined, { seatY: .455, floorY: 0 });
          const spine = mixamoBone(active.group, "Spine");
          if (spine) spine.rotation.x += Math.sin(t * Math.PI) * .32;
          palm.lerpVectors(start, end, THREE.MathUtils.smoothstep(t, .08, .94));
          palm.y += Math.sin(t * Math.PI) * .115;
          wrist.copy(palm);
          wrist.z -= .044;
          applyCyclingLimbIK(active.group, "Right", "Arm", "ForeArm", "Hand", -1, wrist, pole.set(-.30, .74, .09));
          const hand = mixamoBone(active.group, "RightHand");
          const finger = mixamoBone(active.group, "RightHandMiddle1");
          if (hand && finger) {
            // Pronated palm-down precision 3-finger pinch placing tile / poker card / chess piece onto felt
            const along = new THREE.Vector3(0.08, -0.24, 0.96).transformDirection(active.group.matrixWorld);
            const downPalm = new THREE.Vector3(0.0, -0.96, -0.24).transformDirection(active.group.matrixWorld);
            orientHandWorld(active.group, "Right", along, downPalm);
            active.gripHand?.("Right", "pinch");
            finger.getWorldPosition(moving.position);
            moving.position.y -= .018;
          }
          if (t < 1) {
            renderer.render(scene, camera);
            raf = requestAnimationFrame(render);
            return;
          }
          moving.position.copy(active.group.localToWorld(end));
          if (mode === "board") moving.position.y = .801;
          moving = undefined;
          active.update(1 / 60, undefined, { seatY: .455, floorY: 0 });
        }
        renderer.render(scene, camera);
      }
      update.current = (current) => {
        if (disposed) return;
        cancelAnimationFrame(raf);
        tokens.clear();
        for (const mat of disposal) mat.dispose();
        disposal.clear();
        current.hands.forEach((hand, seat) => {
          const actor = seatActors[seat];
          if (!actor) return;
          for (const [i, face] of hand.entries()) {
            const prop = makeToken(face);
            prop.position.copy(actor.group.localToWorld(new THREE.Vector3((i - (hand.length - 1)/2)*(mode==="mahjong"?.043:.029), .773, .30)));
            prop.rotation.y = actor.group.rotation.y;
            tokens.add(prop);
          }
        });
        moving = undefined;
        let originTile: THREE.Vector3 | undefined;
        let targetTile: THREE.Vector3 | undefined;
        if (grid && current.grid) {
          const old = previous?.grid?.cells;
          const updates = current.grid.cells;
          const changed = old ? updates.findIndex((piece, index) => piece && (
            piece.model !== old[index]?.model || piece.label !== old[index]?.label || piece.seat !== old[index]?.seat
          )) : -1;
          for (const [index, face] of updates.entries()) {
            if (!face) continue;
            const prop = makeToken(face);
            prop.position.copy(gridPosition(index));
            tokens.add(prop);
            if (changed === index) {
              moving = prop;
              movingSeat = face.seat ?? 0;
              const from = old?.findIndex((last, i) => last?.model === face.model && last?.seat === face.seat
                && last?.label === face.label && !updates[i]) ?? -1;
              if (from >= 0) originTile = gridPosition(from);
              targetTile = prop.position.clone();
            }
          }
        } else {
          const newMove = previous && current.played.at(-1)?.label && (
            current.played.length !== previous.played.length ||
            current.movingSeat !== previous.movingSeat ||
            current.played.at(-1)?.label !== previous.played.at(-1)?.label
          );
          const visiblePieces = current.played.slice(-18);
          for (const [i, face] of visiblePieces.entries()) {
            const prop = makeToken(face);
            prop.position.set((i % 6 - 2.5) * .075, .776, (Math.floor(i / 6) - 1) * .10);
            tokens.add(prop);
            if (newMove && i === visiblePieces.length - 1) moving = prop;
          }
          movingSeat = Math.min(seatActors.length - 1, Math.max(0, current.movingSeat));
        }
        if (moving) {
          const actor = seatActors[movingSeat]!;
          if (originTile) actor.group.worldToLocal(start.copy(originTile)).y = .814;
          else start.set(-0.09, .793, .31);
          actor.group.worldToLocal(end.copy(targetTile ?? moving.position));
          end.y = targetTile ? .813 : .788;
          changeAt = performance.now();
        }
        previous = current;
        raf = requestAnimationFrame(render);
      };
      update.current(latest.current);
      host.dataset.ready = "true";
      disposeStage = () => {
        for (const actor of seatActors) actor.dispose();
        for (const mat of disposal) mat.dispose();
        for (const texture of markers.values()) texture.dispose();
        paintGeo.dispose();
        gridInk.dispose();
        if (boardInk) {
          boardInk.geometry.dispose();
          boardInk.material.map?.dispose();
          boardInk.material.dispose();
        }
      };
    }).catch(() => { kit = undefined; });
    return () => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(raf);
      update.current = () => {};
      disposeStage();
      delete host.dataset.ready;
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [mode, seatCount]);

  useEffect(() => { update.current(frame); }, [frame]);
  return <div ref={container} role="img" aria-label={mode === "mahjong" ? "三维麻将牌桌" : mode === "board" ? "三维棋盘" : "三维纸牌桌"} style={{ width: "100%", height: 250, borderRadius: 12, overflow: "hidden", background: "#252f31" }} />;
}
