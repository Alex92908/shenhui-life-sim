import React, { useMemo, useRef, useState } from "react";
import {
  createDefaultHomeBlueprint,
  getEffectiveFloorData,
  getHomeArchitectureSpec,
  HOME_FLOORPLANS,
  HOME_FURNITURE_CATALOG,
  HOME_STYLE_PRESETS,
  updateActiveFloorData,
  type HomeBlueprint,
  type HomeFacadeStyle,
  type HomeFloorLevel,
  type HomeFloorplanId,
  type HomeLightingMood,
  type HomeStyleId,
} from "../data/homeDesignerBlueprint";
import { HomeStudio3DViewer } from "./HomeStudio3DViewer";
import {
  getShowcaseBounds,
  getZhuyahomeShowcase,
  isBlockedByShowcaseDoor,
  isMovableShowcaseItem,
  isSkippedShowcaseItem,
  type ZhuyahomePlacedItem,
  type ZhuyahomeRoom,
  ZHUYAHOME_CATALOG,
} from "../data/zhuyahomeShowcases";
import { ringContains } from "../render/shoreGeometry";

export interface HomeDesignerModalProps {
  initialBlueprint: HomeBlueprint;
  onBuildAndEnter: (blueprint: HomeBlueprint) => void;
  onClose: () => void;
}

const FLOORPLAN_LIST = Object.values(HOME_FLOORPLANS);
const STYLE_LIST = Object.values(HOME_STYLE_PRESETS);

type StudioTab = "layout" | "decor" | "full3d" | "yard" | "exterior";

export const HomeDesignerModal: React.FC<HomeDesignerModalProps> = ({
  initialBlueprint,
  onBuildAndEnter,
  onClose,
}) => {
  const [tab, setTab] = useState<StudioTab>("full3d");
  const [bp, setBp] = useState<HomeBlueprint>({
    ...initialBlueprint,
    floor: initialBlueprint.floor ?? "1F",
    facadeStyle: initialBlueprint.facadeStyle ?? "stucco",
    yard: initialBlueprint.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true },
  });
  const [selectedUid, setSelectedUid] = useState<string | null>(initialBlueprint.items[0]?.uid ?? null);
  const [placingItemId, setPlacingItemId] = useState<string | null>(null);
  const [showcaseSelection, setShowcaseSelection] = useState<string | null>(null);
  const [selectedShowcaseRoomId, setSelectedShowcaseRoomId] = useState<string | null>(null);
  const [decorRoomId, setDecorRoomId] = useState<string | null>(null);
  const showcaseDrag = useRef<{ room: ZhuyahomeRoom; item: ZhuyahomePlacedItem; offsetX: number; offsetZ: number } | null>(null);
  const yardDrag = useRef<{
    kind: "pool" | "pergola";
    mode: "move" | "n" | "s" | "w" | "e";
    startX: number;
    startY: number;
    base: { x: number; y: number; w: number; d: number };
  } | null>(null);
  const [selectedYardKey, setSelectedYardKey] = useState<"pool" | "pergola" | null>(null);
  const roomEdgeDrag = useRef<{
    roomId: string;
    edge: "n" | "s" | "w" | "e";
    startX: number;
    startY: number;
    base: { dx: number; dy: number; dw: number; dd: number };
    baseW: number;
    baseD: number;
  } | null>(null);

  const tpl = HOME_FLOORPLANS[bp.floorplanId] ?? HOME_FLOORPLANS.villa_pbr;
  const stylePreset = HOME_STYLE_PRESETS[bp.styleId] ?? HOME_STYLE_PRESETS.nordic;
  const effectiveFloor = getEffectiveFloorData(bp);
  const showcase = useMemo(() => getZhuyahomeShowcase(bp.floorplanId, bp), [bp]);
  const showcaseFloor = showcase?.floors[bp.floor === "2F" ? 1 : bp.floor === "rooftop" ? 2 : 0];
  const furnitureCount = showcaseFloor?.reduce((count, room) => count + room.items.length, 0) ?? effectiveFloor.items.length;
  const arch = getHomeArchitectureSpec(bp);
  const step = tab === "layout" ? 1 : tab === "decor" ? 2 : 3;
  const setFloor = (floor: HomeFloorLevel) => {
    setBp((prev) => {
      const next = { ...prev, floor };
      const eff = getEffectiveFloorData(next);
      setSelectedUid(eff.items[0]?.uid ?? null);
      return next;
    });
    setPlacingItemId(null);
  };
  const setFacadeStyle = (facadeStyle: HomeFacadeStyle) => setBp((prev) => ({ ...prev, facadeStyle }));
  const toggleYard = (key: "pool" | "garage" | "pergola" | "gardenTrees") =>
    setBp((prev) => {
      const cur = prev.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
      return { ...prev, yard: { ...cur, [key]: !cur[key] } };
    });
  const catalogById = useMemo(
    () => new Map(HOME_FURNITURE_CATALOG.map((item) => [item.id, item])),
    [],
  );

  const switchFloorplan = (floorplanId: HomeFloorplanId) => {
    const next = createDefaultHomeBlueprint(floorplanId, bp.styleId);
    next.lightingMood = bp.lightingMood;
    setBp(next);
    setSelectedUid(next.items[0]?.uid ?? null);
    setShowcaseSelection(null);
    setSelectedShowcaseRoomId(null);
    setDecorRoomId(null);
    setPlacingItemId(null);
  };

  const pointerOnPlan = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const transform = svg.getScreenCTM();
    return transform ? new DOMPoint(clientX, clientY).matrixTransform(transform.inverse()) : null;
  };
  const moveShowcaseFurniture = (room: ZhuyahomeRoom, item: ZhuyahomePlacedItem, wantX: number, wantZ: number, nextRot?: number) => {
    const uid = item.placementId;
    const cat = ZHUYAHOME_CATALOG[item.furnitureId];
    if (!uid || !cat) return;
    const rot = nextRot ?? item.rotation ?? 0;
    const yaw = (rot * Math.PI) / 180;
    const w = cat.w * (item.scaleW ?? 1) * 50;
    const d = cat.d * (item.scaleD ?? 1) * 50;
    // Clamp half-extents safely to <= 44% of room span so wide consoles/sofas in narrow hallways can still slide smoothly!
    const halfX = Math.min(room.w * 0.44, Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d + 4);
    const halfZ = Math.min(room.d * 0.44, Math.abs(Math.sin(yaw)) * w + Math.abs(Math.cos(yaw)) * d + 4);
    const x = Math.max(halfX, Math.min(room.w - halfX, Math.round(wantX / 5) * 5));
    const z = Math.max(halfZ, Math.min(room.d - halfZ, Math.round(wantZ / 5) * 5));
    if (room.poly && !ringContains(room.poly, x, z)) return;
    setBp((prev) => {
      const current = prev.showcaseMoves?.[uid];
      const finalRot = nextRot ?? current?.rotation;
      if (current?.x === x && current.z === z && current.rotation === finalRot) return prev;
      return {
        ...prev,
        showcaseMoves: {
          ...prev.showcaseMoves,
          [uid]: { x, z, ...(finalRot !== undefined ? { rotation: finalRot } : {}) },
        },
      };
    });
  };

  const setShowcaseScale = (axis: "x" | "z", val: number) => {
    const clamped = Math.round(Math.max(0.75, Math.min(1.45, val)) * 20) / 20;
    setBp((prev) => ({
      ...prev,
      showcaseScale: {
        x: axis === "x" ? clamped : (prev.showcaseScale?.x ?? 1),
        z: axis === "z" ? clamped : (prev.showcaseScale?.z ?? 1),
      },
    }));
  };

  const setShowcaseRoomScale = (roomId: string, axis: "w" | "d", val: number) => {
    const clamped = Math.round(Math.max(0.65, Math.min(1.6, val)) * 20) / 20;
    setBp((prev) => {
      const cur = prev.showcaseRoomScales?.[roomId] ?? { w: 1, d: 1 };
      return {
        ...prev,
        showcaseRoomScales: {
          ...prev.showcaseRoomScales,
          [roomId]: {
            w: axis === "w" ? clamped : cur.w,
            d: axis === "d" ? clamped : cur.d,
          },
        },
      };
    });
  };

  const deleteShowcaseFurniture = (placementId: string) => {
    setBp((prev) => {
      const list = prev.showcaseDeleted ?? [];
      if (list.includes(placementId)) return prev;
      return { ...prev, showcaseDeleted: [...list, placementId] };
    });
    if (showcaseSelection === placementId) setShowcaseSelection(null);
  };

  const restoreDeletedShowcaseFurniture = () => {
    setBp((prev) => ({ ...prev, showcaseDeleted: [] }));
  };

  const resetShowcaseRoom = (roomId: string) => {
    setBp((prev) => {
      const nextScales = { ...prev.showcaseRoomScales };
      delete nextScales[roomId];
      const nextEdits = { ...prev.showcaseRoomEdits };
      delete nextEdits[roomId];
      return { ...prev, showcaseRoomScales: nextScales, showcaseRoomEdits: nextEdits };
    });
  };

  const togglePartition = (id: string) => {
    setBp((prev) =>
      updateActiveFloorData(prev, (cur) => ({
        ...cur,
        partitions: cur.partitions.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
      })),
    );
  };

  const handlePlanClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    const pad = 28;
    const svgW = 540;
    const svgH = 320;
    const px = ((ev.clientX - rect.left) / rect.width) * svgW;
    const py = ((ev.clientY - rect.top) / rect.height) * svgH;
    const scale = Math.min((svgW - pad * 2) / tpl.w, (svgH - pad * 2) / tpl.d);
    const ox = svgW / 2;
    const oy = svgH / 2;
    const wx = Math.round(((px - ox) / scale) * 4) / 4;
    const wz = Math.round(((py - oy) / scale) * 4) / 4;
    if (Math.abs(wx) > tpl.w / 2 - 0.35 || Math.abs(wz) > tpl.d / 2 - 0.35) return;

    if (placingItemId) {
      const uid = `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setBp((prev) =>
        updateActiveFloorData(prev, (cur) => ({
          ...cur,
          items: [...cur.items, { uid, itemId: placingItemId, x: wx, z: wz, yawDeg: 0 }],
        })),
      );
      setSelectedUid(uid);
      setPlacingItemId(null);
    } else if (selectedUid) {
      setBp((prev) =>
        updateActiveFloorData(prev, (cur) => ({
          ...cur,
          items: cur.items.map((it) => (it.uid === selectedUid ? { ...it, x: wx, z: wz } : it)),
        })),
      );
    }
  };

  const rotateSelected = () => {
    if (!selectedUid) return;
    setBp((prev) =>
      updateActiveFloorData(prev, (cur) => ({
        ...cur,
        items: cur.items.map((it) => (it.uid === selectedUid ? { ...it, yawDeg: (it.yawDeg + 90) % 360 } : it)),
      })),
    );
  };

  const deleteSelected = () => {
    if (!selectedUid) return;
    setBp((prev) =>
      updateActiveFloorData(prev, (cur) => ({
        ...cur,
        items: cur.items.filter((it) => it.uid !== selectedUid),
      })),
    );
    setSelectedUid(null);
  };

  // Isometric projection helper for Stage 2 (2.5D Interior Render Preview)
  const iso = (x: number, y: number, z: number) => {
    const sc = 17.5;
    const sx = 280 + (x - z) * sc * 0.86;
    const sy = 205 + (x + z) * sc * 0.44 - y * sc * 0.95;
    return [sx, sy] as const;
  };
  const poly = (pts: ReadonlyArray<readonly [number, number]>) => pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

  const svgW = 540;
  const svgH = 320;
  const pad = 28;
  const planScale = Math.min((svgW - pad * 2) / tpl.w, (svgH - pad * 2) / tpl.d);
  const toPlanX = (wx: number) => svgW / 2 + wx * planScale;
  const toPlanY = (wz: number) => svgH / 2 + wz * planScale;

  const selectedItem = effectiveFloor.items.find((it) => it.uid === selectedUid) ?? null;
  const selectedMeta = selectedItem ? catalogById.get(selectedItem.itemId) : null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 105,
        background: "rgba(5, 10, 20, 0.78)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(960px, 96vw)",
          maxHeight: "90vh",
          borderRadius: 20,
          background: "linear-gradient(180deg, rgba(13,22,38,0.98), rgba(8,13,24,0.99))",
          border: "1px solid rgba(56,189,248,0.42)",
          boxShadow: "0 28px 80px rgba(0,0,0,0.68)",
          color: "#f8fafc",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          fontFamily: "system-ui, -apple-system, 'PingFang SC', sans-serif",
        }}
      >
        {/* Header + 5-Mode Studio Toolbar + 1F/2F/天台 Floor Switcher */}
        <div style={{ padding: "12px 18px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 800, marginRight: 4 }}>🏡 家居设计</span>
            {([
              ["layout", "📐 房间平面"],
              ["decor", "🛋️ 室内装修"],
              ["full3d", "🏠 全屋3D"],
              ["yard", "🌳 院子景观"],
              ["exterior", "🏛️ 整体外观"],
            ] as const).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                style={{
                  padding: "6px 11px",
                  borderRadius: 999,
                  border: tab === t ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.26)",
                  background: tab === t ? "rgba(14,165,233,0.28)" : "rgba(255,255,255,0.05)",
                  color: tab === t ? "#e0f2fe" : "#cbd5e1",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {(bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass") && (
              <div style={{ display: "flex", gap: 4, padding: "3px 5px", borderRadius: 999, background: "rgba(255,255,255,0.06)", border: "1px solid rgba(148,163,184,0.2)" }}>
                {([
                  ["1F", "1F"],
                  ["2F", "2F"],
                  ["rooftop", "天台"],
                ] as const).map(([fl, label]) => {
                  const active = (bp.floor ?? "1F") === fl;
                  return (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => setFloor(fl)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: "none",
                        background: active ? (fl === "rooftop" ? "#dc2626" : "#2563eb") : "transparent",
                        color: active ? "#ffffff" : "#cbd5e1",
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{ marginLeft: 4, padding: "6px 11px", borderRadius: 9, border: "none", background: "rgba(255,255,255,0.12)", color: "#fff", fontSize: 12, cursor: "pointer" }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
          {step === 1 && (
            <div style={{ display: "grid", gridTemplateColumns: showcase ? "minmax(0, 1fr)" : "minmax(0, 1.55fr) minmax(260px, 1fr)", gap: 14 }}>
              {/* Left: Floorplan Selector + Interactive 2D CAD Blueprint */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 }}>
                  {FLOORPLAN_LIST.map((fp) => {
                    const active = fp.id === bp.floorplanId;
                    return (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => switchFloorplan(fp.id)}
                        style={{
                          padding: "8px 11px",
                          borderRadius: 11,
                          textAlign: "left",
                          border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                          background: active ? "rgba(14,165,233,0.22)" : "rgba(255,255,255,0.04)",
                          color: "#f8fafc",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 800 }}>{fp.badge}</span>
                          <span style={{ fontSize: 10.5, color: "#38bdf8", fontWeight: 700 }}>{fp.areaSqm}㎡ · {fp.w}×{fp.d}m</span>
                        </div>
                        <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>{fp.subtitle}</div>
                      </button>
                    );
                  })}
                </div>

                {/* 2D CAD Blueprint SVG */}
                <div style={{ borderRadius: 14, background: "#091322", border: "1px solid rgba(56,189,248,0.28)", padding: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8", marginBottom: 4, padding: "0 4px" }}>
                    <span>
                      {showcase
                        ? "直接拖动任意家具调整位置，点选后可旋转 90° 或用方向键微调"
                        : placingItemId
                          ? `🟢 点击蓝图任意位置放置【${catalogById.get(placingItemId)?.name}】`
                          : selectedMeta
                            ? `✏️ 已选中【${selectedMeta.name}】· 点击蓝图移动位置，或右侧旋转/删除`
                            : "点击右侧家具放置，或点选蓝图已有家具调整位置"}
                    </span>
                    <span>
                      {(() => {
                        if (showcase) {
                          const b = getShowcaseBounds(showcase);
                          return `${b.widthM.toFixed(1)}m × ${b.depthM.toFixed(1)}m（层高 2.8m）`;
                        }
                        return `${tpl.w}m × ${tpl.d}m（层高 ${tpl.h}m）`;
                      })()}
                    </span>
                  </div>
                  {(() => {
                    const zhSc = showcase;
                    if (!zhSc) return null;
                    const fi = bp.floor === "2F" ? 1 : bp.floor === "rooftop" ? 2 : 0;
                    const rooms = zhSc.floors[Math.min(fi, zhSc.floors.length - 1)] ?? [];
                    const b = getShowcaseBounds(zhSc);
                    const padCm = 120;
                    const minX = b.minXCm - padCm;
                    const minY = b.minYCm - padCm;
                    const spanX = Math.max(400, b.maxXCm - b.minXCm + padCm * 2);
                    const spanY = Math.max(400, b.maxYCm - b.minYCm + padCm * 2);
                    return (
                      <svg
                        viewBox={`${minX} ${minY} ${spanX} ${spanY}`}
                        style={{ width: "100%", height: "auto", maxHeight: 390, display: "block", borderRadius: 10, background: "#0c192c", touchAction: "none" }}
                        onPointerMove={(event) => {
                          const yDrag = yardDrag.current;
                          if (yDrag) {
                            const point = pointerOnPlan(event.currentTarget, event.clientX, event.clientY);
                            if (!point) return;
                            const step10 = (v: number) => Math.round(v / 10) * 10;
                            const mx = step10(point.x - yDrag.startX);
                            const my = step10(point.y - yDrag.startY);
                            const next = { ...yDrag.base };
                            if (yDrag.mode === "move") {
                              next.x = yDrag.base.x + mx;
                              next.y = yDrag.base.y + my;
                            } else if (yDrag.mode === "e") {
                              next.w = Math.max(180, Math.min(900, yDrag.base.w + mx));
                            } else if (yDrag.mode === "w") {
                              const clamped = Math.max(-400, Math.min(yDrag.base.w - 180, mx));
                              next.x = yDrag.base.x + clamped;
                              next.w = yDrag.base.w - clamped;
                            } else if (yDrag.mode === "s") {
                              next.d = Math.max(160, Math.min(700, yDrag.base.d + my));
                            } else if (yDrag.mode === "n") {
                              const clamped = Math.max(-400, Math.min(yDrag.base.d - 160, my));
                              next.y = yDrag.base.y + clamped;
                              next.d = yDrag.base.d - clamped;
                            }
                            setBp((prev) => {
                              const curYard = prev.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
                              return {
                                ...prev,
                                yard: {
                                  ...curYard,
                                  ...(yDrag.kind === "pool" ? { poolRect: next } : { pergolaRect: next }),
                                },
                              };
                            });
                            return;
                          }
                          const rDrag = roomEdgeDrag.current;
                          if (rDrag) {
                            const point = pointerOnPlan(event.currentTarget, event.clientX, event.clientY);
                            if (!point) return;
                            const step10 = (v: number) => Math.round(v / 10) * 10;
                            const mx = step10(point.x - rDrag.startX);
                            const my = step10(point.y - rDrag.startY);
                            const next = { ...rDrag.base };
                            if (rDrag.edge === "e") {
                              next.dw = Math.max(140 - rDrag.baseW, Math.min(400, rDrag.base.dw + mx));
                            } else if (rDrag.edge === "w") {
                              const clamped = Math.max(-400, Math.min(rDrag.baseW + rDrag.base.dw - 140, mx));
                              next.dx = rDrag.base.dx + clamped;
                              next.dw = rDrag.base.dw - clamped;
                            } else if (rDrag.edge === "s") {
                              next.dd = Math.max(140 - rDrag.baseD, Math.min(400, rDrag.base.dd + my));
                            } else if (rDrag.edge === "n") {
                              const clamped = Math.max(-400, Math.min(rDrag.baseD + rDrag.base.dd - 140, my));
                              next.dy = rDrag.base.dy + clamped;
                              next.dd = rDrag.base.dd - clamped;
                            }
                            setBp((prev) => ({
                              ...prev,
                              showcaseRoomEdits: { ...prev.showcaseRoomEdits, [rDrag.roomId]: next },
                            }));
                            return;
                          }
                          const drag = showcaseDrag.current;
                          if (!drag) return;
                          const point = pointerOnPlan(event.currentTarget, event.clientX, event.clientY);
                          if (point) moveShowcaseFurniture(drag.room, drag.item, point.x - drag.room.x - drag.offsetX, point.y - drag.room.y - drag.offsetZ);
                        }}
                        onPointerUp={() => {
                          showcaseDrag.current = null;
                          roomEdgeDrag.current = null;
                          yardDrag.current = null;
                        }}
                        onLostPointerCapture={() => {
                          showcaseDrag.current = null;
                          roomEdgeDrag.current = null;
                          yardDrag.current = null;
                        }}
                      >
                        {rooms.map((rm) => {
                          const isGlass =
                            rm.exteriorStyle === "glass" ||
                            (zhSc.exterior.facadeSystem === "curtain-wall" &&
                              rm.id !== "garage" &&
                              rm.id !== "stair" &&
                              rm.id !== "pergola" &&
                              rm.exteriorStyle !== "concrete" &&
                              rm.exteriorStyle !== "open");
                          const pts = rm.poly
                            ? rm.poly.map(([px, py]) => `${rm.x + px},${rm.y + py}`).join(" ")
                            : `${rm.x},${rm.y} ${rm.x + rm.w},${rm.y} ${rm.x + rm.w},${rm.y + rm.d} ${rm.x},${rm.y + rm.d}`;
                          const roomSelected = selectedShowcaseRoomId === rm.id;
                          return (
                            <g key={rm.id}>
                              <polygon
                                points={pts}
                                fill={
                                  roomSelected
                                    ? "rgba(56,189,248,0.22)"
                                    : rm.exteriorStyle === "open"
                                      ? "rgba(148,163,184,0.14)"
                                      : "rgba(226,232,240,0.12)"
                                }
                                stroke={roomSelected ? "#38bdf8" : isGlass ? "#34d6c8" : "#cbd5e1"}
                                strokeWidth={roomSelected ? 22 : isGlass ? 18 : 14}
                                strokeDasharray={rm.exteriorStyle === "open" ? "30 20" : undefined}
                                style={{ cursor: "pointer" }}
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setSelectedShowcaseRoomId((prev) => (prev === rm.id ? null : rm.id));
                                }}
                              />
                              {rm.items.map((it, idx) => {
                                const cat = ZHUYAHOME_CATALOG[it.furnitureId];
                                if (
                                  !cat ||
                                  isSkippedShowcaseItem(cat) ||
                                  isBlockedByShowcaseDoor(rm, rooms, it) ||
                                  it.furnitureId === "staircase-u-shaped" ||
                                  it.mountCeiling ||
                                  cat.category === "artwork" ||
                                  cat.category === "range_hood"
                                ) return null;
                                const iw = cat.w * 100 * (it.scaleW ?? 1);
                                const id = cat.d * 100 * (it.scaleD ?? 1);
                                const cx = rm.x + it.x;
                                const cy = rm.y + it.z;
                                const movable = isMovableShowcaseItem(it);
                                const selected = showcaseSelection === it.placementId;
                                return (
                                  <rect
                                    key={`${rm.id}_${idx}`}
                                    x={cx - iw / 2}
                                    y={cy - id / 2}
                                    width={Math.max(18, iw)}
                                    height={Math.max(18, id)}
                                    rx={6}
                                    fill={cat.color || "#94a3b8"}
                                    fillOpacity={cat.category === "rug" ? 0.25 : 0.72}
                                    stroke={selected ? "#facc15" : "rgba(15,23,42,0.7)"}
                                    strokeWidth={selected ? 10 : 5}
                                    transform={`rotate(${it.rotation || 0} ${cx} ${cy})`}
                                    data-furniture-id={movable ? it.placementId : undefined}
                                    tabIndex={movable ? 0 : undefined}
                                    aria-label={movable ? cat.name : undefined}
                                    style={{ cursor: movable ? "grab" : undefined, pointerEvents: movable ? "auto" : "none" }}
                                    onFocus={movable ? () => setShowcaseSelection(it.placementId ?? null) : undefined}
                                    onPointerDown={movable ? (event) => {
                                      if (event.button !== 0) return;
                                      const svg = event.currentTarget.ownerSVGElement!;
                                      const point = pointerOnPlan(svg, event.clientX, event.clientY);
                                      if (!point) return;
                                      showcaseDrag.current = { room: rm, item: it, offsetX: point.x - cx, offsetZ: point.y - cy };
                                      setShowcaseSelection(it.placementId ?? null);
                                      svg.setPointerCapture(event.pointerId);
                                    } : undefined}
                                    onKeyDown={movable ? (event) => {
                                      if ((event.key === "Delete" || event.key === "Backspace") && it.placementId) {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        deleteShowcaseFurniture(it.placementId);
                                        return;
                                      }
                                      const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
                                      if (!delta) return;
                                      event.preventDefault();
                                      event.stopPropagation();
                                      moveShowcaseFurniture(rm, it, it.x + delta[0]!, it.z + delta[1]!);
                                    } : undefined}
                                  ><title>{cat.name}</title></rect>
                                );
                              })}
                              <text
                                x={rm.x + rm.w / 2}
                                y={rm.y + rm.d / 2}
                                textAnchor="middle"
                                fill="#f8fafc"
                                fontSize={Math.max(38, Math.min(64, spanX * 0.022))}
                                fontWeight={700}
                                style={{ pointerEvents: "none" }}
                              >
                                {rm.name}
                              </text>
                              <text
                                x={rm.x + rm.w / 2}
                                y={rm.y + rm.d / 2 + Math.max(46, Math.min(72, spanX * 0.025))}
                                textAnchor="middle"
                                fill="#94a3b8"
                                fontSize={Math.max(28, Math.min(46, spanX * 0.016))}
                                style={{ pointerEvents: "none" }}
                              >
                                {(rm.w / 100).toFixed(1)}×{(rm.d / 100).toFixed(1)}m
                              </text>
                            </g>
                          );
                        })}
                        {/* Editable Courtyard Pool & Pergola on 1F villa floorplan (draggable & 4-way resizable!) */}
                        {fi === 0 && (zhSc.id === "villa_pbr" || zhSc.id === "villa_glass") && (() => {
                          const yard = bp.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
                          const pRect = yard.poolRect ?? { x: b.minXCm, y: b.minYCm + 420, w: 500, d: 340 };
                          const gRect = yard.pergolaRect ?? { x: b.minXCm, y: b.minYCm + 820, w: 360, d: 280 };
                          const yardItems: Array<{
                            kind: "pool" | "pergola";
                            enabled: boolean;
                            rect: { x: number; y: number; w: number; d: number };
                            label: string;
                            fill: string;
                            stroke: string;
                          }> = [
                            { kind: "pool", enabled: yard.pool, rect: pRect, label: "🏊 恒温泳池", fill: "rgba(14,165,233,0.34)", stroke: "#38bdf8" },
                            { kind: "pergola", enabled: yard.pergola, rect: gRect, label: "🪵 庭院凉亭", fill: "rgba(180,83,9,0.28)", stroke: "#f59e0b" },
                          ];
                          return yardItems.filter((y) => y.enabled).map((y) => {
                            const sel = selectedYardKey === y.kind;
                            return (
                              <g key={`yard_${y.kind}`}>
                                <rect
                                  x={y.rect.x}
                                  y={y.rect.y}
                                  width={y.rect.w}
                                  height={y.rect.d}
                                  rx={18}
                                  fill={y.fill}
                                  stroke={sel ? "#fde047" : y.stroke}
                                  strokeWidth={sel ? 20 : 14}
                                  strokeDasharray={y.kind === "pergola" ? "26 16" : undefined}
                                  style={{ cursor: "grab" }}
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setSelectedShowcaseRoomId(null);
                                    setSelectedYardKey(y.kind);
                                  }}
                                  onPointerDown={(event) => {
                                    if (event.button !== 0) return;
                                    event.stopPropagation();
                                    const svg = event.currentTarget.ownerSVGElement!;
                                    const pt = pointerOnPlan(svg, event.clientX, event.clientY);
                                    if (!pt) return;
                                    setSelectedShowcaseRoomId(null);
                                    setSelectedYardKey(y.kind);
                                    yardDrag.current = { kind: y.kind, mode: "move", startX: pt.x, startY: pt.y, base: { ...y.rect } };
                                    svg.setPointerCapture(event.pointerId);
                                  }}
                                />
                                <text
                                  x={y.rect.x + y.rect.w / 2}
                                  y={y.rect.y + y.rect.d / 2}
                                  textAnchor="middle"
                                  fill="#f8fafc"
                                  fontSize={Math.max(34, Math.min(54, spanX * 0.02))}
                                  fontWeight={700}
                                  style={{ pointerEvents: "none" }}
                                >
                                  {y.label}
                                </text>
                                <text
                                  x={y.rect.x + y.rect.w / 2}
                                  y={y.rect.y + y.rect.d / 2 + Math.max(42, Math.min(62, spanX * 0.022))}
                                  textAnchor="middle"
                                  fill="#cbd5e1"
                                  fontSize={Math.max(26, Math.min(40, spanX * 0.015))}
                                  style={{ pointerEvents: "none" }}
                                >
                                  {(y.rect.w / 100).toFixed(1)}×{(y.rect.d / 100).toFixed(1)}m
                                </text>
                                {sel && ([
                                  { mode: "n" as const, x: y.rect.x + y.rect.w / 2 - 48, y: y.rect.y - 18, w: 96, h: 36, cursor: "ns-resize" },
                                  { mode: "s" as const, x: y.rect.x + y.rect.w / 2 - 48, y: y.rect.y + y.rect.d - 18, w: 96, h: 36, cursor: "ns-resize" },
                                  { mode: "w" as const, x: y.rect.x - 18, y: y.rect.y + y.rect.d / 2 - 48, w: 36, h: 96, cursor: "ew-resize" },
                                  { mode: "e" as const, x: y.rect.x + y.rect.w - 18, y: y.rect.y + y.rect.d / 2 - 48, w: 36, h: 96, cursor: "ew-resize" },
                                ]).map((h) => (
                                  <rect
                                    key={h.mode}
                                    x={h.x}
                                    y={h.y}
                                    width={h.w}
                                    height={h.h}
                                    rx={12}
                                    fill="#fde047"
                                    stroke="#0f172a"
                                    strokeWidth={6}
                                    style={{ cursor: h.cursor }}
                                    onClick={(ev) => ev.stopPropagation()}
                                    onPointerDown={(event) => {
                                      if (event.button !== 0) return;
                                      event.stopPropagation();
                                      const svg = event.currentTarget.ownerSVGElement!;
                                      const pt = pointerOnPlan(svg, event.clientX, event.clientY);
                                      if (!pt) return;
                                      yardDrag.current = { kind: y.kind, mode: h.mode, startX: pt.x, startY: pt.y, base: { ...y.rect } };
                                      svg.setPointerCapture(event.pointerId);
                                    }}
                                  />
                                ))}
                              </g>
                            );
                          });
                        })()}
                        {/* Render selected room's 4 directional wall handles on the TOPMOST SVG layer
                            so neighboring rooms (走廊/楼梯间) NEVER block or steal clicks! */}
                        {selectedShowcaseRoomId && (() => {
                          const rm = rooms.find((r) => r.id === selectedShowcaseRoomId);
                          if (!rm) return null;
                          return (
                            <g>
                              {([
                                { edge: "n" as const, x: rm.x + rm.w / 2 - 52, y: rm.y - 20, w: 104, h: 40, cursor: "ns-resize", title: "向上/下拖拽北墙" },
                                { edge: "s" as const, x: rm.x + rm.w / 2 - 52, y: rm.y + rm.d - 20, w: 104, h: 40, cursor: "ns-resize", title: "向上/下拖拽南墙" },
                                { edge: "w" as const, x: rm.x - 20, y: rm.y + rm.d / 2 - 52, w: 40, h: 104, cursor: "ew-resize", title: "向左/右拖拽西墙" },
                                { edge: "e" as const, x: rm.x + rm.w - 20, y: rm.y + rm.d / 2 - 52, w: 40, h: 104, cursor: "ew-resize", title: "向左/右拖拽东墙" },
                              ]).map((h) => (
                                <rect
                                  key={h.edge}
                                  x={h.x}
                                  y={h.y}
                                  width={h.w}
                                  height={h.h}
                                  rx={14}
                                  fill="#38bdf8"
                                  stroke="#0f172a"
                                  strokeWidth={6}
                                  style={{ cursor: h.cursor }}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onPointerDown={(event) => {
                                    if (event.button !== 0) return;
                                    event.stopPropagation();
                                    const svg = event.currentTarget.ownerSVGElement!;
                                    const pt = pointerOnPlan(svg, event.clientX, event.clientY);
                                    if (!pt) return;
                                    const curEdit = bp.showcaseRoomEdits?.[rm.id] ?? { dx: 0, dy: 0, dw: 0, dd: 0 };
                                    roomEdgeDrag.current = {
                                      roomId: rm.id,
                                      edge: h.edge,
                                      startX: pt.x,
                                      startY: pt.y,
                                      base: { ...curEdit },
                                      baseW: rm.w - curEdit.dw,
                                      baseD: rm.d - curEdit.dd,
                                    };
                                    svg.setPointerCapture(event.pointerId);
                                  }}
                                >
                                  <title>{h.title}</title>
                                </rect>
                              ))}
                            </g>
                          );
                        })()}
                      </svg>
                    );
                  })()}
                  {showcase && (() => {
                    const fi = bp.floor === "2F" ? 1 : bp.floor === "rooftop" ? 2 : 0;
                    const rooms = showcase.floors[Math.min(fi, showcase.floors.length - 1)] ?? [];
                    let selRoom: ZhuyahomeRoom | null = null;
                    let selItem: ZhuyahomePlacedItem | null = null;
                    if (showcaseSelection) {
                      for (const rm of rooms) {
                        const hit = rm.items.find((it) => it.placementId === showcaseSelection);
                        if (hit) {
                          selRoom = rm;
                          selItem = hit;
                          break;
                        }
                      }
                    }
                    const selCat = selItem ? ZHUYAHOME_CATALOG[selItem.furnitureId] : null;
                    const activeRoom = selectedShowcaseRoomId ? rooms.find((rm) => rm.id === selectedShowcaseRoomId) ?? null : null;
                    const sx = bp.showcaseScale?.x ?? 1;
                    const sz = bp.showcaseScale?.z ?? 1;
                    const rw = activeRoom ? (bp.showcaseRoomScales?.[activeRoom.id]?.w ?? 1) : 1;
                    const rd = activeRoom ? (bp.showcaseRoomScales?.[activeRoom.id]?.d ?? 1) : 1;
                    const deletedCount = bp.showcaseDeleted?.length ?? 0;
                    return (
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 8, padding: "8px 10px", borderRadius: 10, background: "rgba(15,23,42,0.78)", border: "1px solid rgba(148,163,184,0.22)", fontSize: 11.5 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                          {activeRoom ? (
                            <>
                              <span style={{ color: "#38bdf8", fontWeight: 800 }}>
                                📐 {activeRoom.name} ({(activeRoom.w / 100).toFixed(1)}×{(activeRoom.d / 100).toFixed(1)}m)
                              </span>
                              <label style={{ display: "flex", alignItems: "center", gap: 5, color: "#cbd5e1" }}>
                                <span>↔ 宽</span>
                                <input
                                  type="range"
                                  min={0.65}
                                  max={1.6}
                                  step={0.05}
                                  value={rw}
                                  onChange={(e) => setShowcaseRoomScale(activeRoom.id, "w", parseFloat(e.target.value))}
                                  style={{ width: 76, accentColor: "#38bdf8", cursor: "pointer" }}
                                />
                                <b style={{ color: "#38bdf8", minWidth: 34 }}>{Math.round(rw * 100)}%</b>
                              </label>
                              <label style={{ display: "flex", alignItems: "center", gap: 5, color: "#cbd5e1" }}>
                                <span>↕ 深</span>
                                <input
                                  type="range"
                                  min={0.65}
                                  max={1.6}
                                  step={0.05}
                                  value={rd}
                                  onChange={(e) => setShowcaseRoomScale(activeRoom.id, "d", parseFloat(e.target.value))}
                                  style={{ width: 76, accentColor: "#38bdf8", cursor: "pointer" }}
                                />
                                <b style={{ color: "#38bdf8", minWidth: 34 }}>{Math.round(rd * 100)}%</b>
                              </label>
                              <button
                                type="button"
                                onClick={() => resetShowcaseRoom(activeRoom.id)}
                                style={{ padding: "2px 7px", borderRadius: 6, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(30,41,59,0.7)", color: "#cbd5e1", fontSize: 10.5, cursor: "pointer" }}
                              >
                                ↺ 复位该房间
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedShowcaseRoomId(null)}
                                style={{ padding: "2px 7px", borderRadius: 6, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(30,41,59,0.7)", color: "#cbd5e1", fontSize: 10.5, cursor: "pointer" }}
                              >
                                切回全屋
                              </button>
                            </>
                          ) : (
                            <>
                              <span style={{ color: "#94a3b8", fontWeight: 700 }}>🏠 全屋缩放（点任意房间可单独调大小）</span>
                              <label style={{ display: "flex", alignItems: "center", gap: 5, color: "#cbd5e1" }}>
                                <span>↔ 宽</span>
                                <input
                                  type="range"
                                  min={0.75}
                                  max={1.45}
                                  step={0.05}
                                  value={sx}
                                  onChange={(e) => setShowcaseScale("x", parseFloat(e.target.value))}
                                  style={{ width: 74, accentColor: "#38bdf8", cursor: "pointer" }}
                                />
                                <b style={{ color: "#38bdf8", minWidth: 34 }}>{Math.round(sx * 100)}%</b>
                              </label>
                              <label style={{ display: "flex", alignItems: "center", gap: 5, color: "#cbd5e1" }}>
                                <span>↕ 深</span>
                                <input
                                  type="range"
                                  min={0.75}
                                  max={1.45}
                                  step={0.05}
                                  value={sz}
                                  onChange={(e) => setShowcaseScale("z", parseFloat(e.target.value))}
                                  style={{ width: 74, accentColor: "#38bdf8", cursor: "pointer" }}
                                />
                                <b style={{ color: "#38bdf8", minWidth: 34 }}>{Math.round(sz * 100)}%</b>
                              </label>
                            </>
                          )}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                          {selRoom && selItem && selCat && selItem.placementId ? (
                            <>
                              <span style={{ color: "#fde047", fontWeight: 700 }}>已选：{selCat.name}</span>
                              <button
                                type="button"
                                onClick={() => moveShowcaseFurniture(selRoom!, selItem!, selItem!.x, selItem!.z, ((selItem!.rotation || 0) + 90) % 360)}
                                style={{ padding: "3px 9px", borderRadius: 7, border: "1px solid rgba(56,189,248,0.45)", background: "rgba(14,165,233,0.2)", color: "#e0f2fe", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                              >
                                ↻ 旋转 90°
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteShowcaseFurniture(selItem!.placementId!)}
                                style={{ padding: "3px 9px", borderRadius: 7, border: "1px solid rgba(248,113,113,0.5)", background: "rgba(220,38,38,0.22)", color: "#fecaca", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                              >
                                🗑️ 删除
                              </button>
                            </>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>点击家具可拖动/旋转/删除</span>
                          )}
                          {deletedCount > 0 && (
                            <button
                              type="button"
                              onClick={restoreDeletedShowcaseFurniture}
                              style={{ padding: "3px 8px", borderRadius: 7, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(51,65,85,0.65)", color: "#e2e8f0", fontSize: 11, cursor: "pointer" }}
                            >
                              ↺ 恢复已删 ({deletedCount})
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                  {!getZhuyahomeShowcase(bp.floorplanId) && (
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    onClick={handlePlanClick}
                    style={{ width: "100%", height: "auto", display: "block", cursor: placingItemId ? "crosshair" : "pointer", borderRadius: 10, background: "#0c192c" }}
                  >
                    {/* CAD 1m Grid */}
                    {Array.from({ length: Math.floor(tpl.w) + 1 }, (_, i) => {
                      const gx = toPlanX(-tpl.w / 2 + i);
                      return <line key={`gx_${i}`} x1={gx} y1={toPlanY(-tpl.d / 2)} x2={gx} y2={toPlanY(tpl.d / 2)} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />;
                    })}
                    {Array.from({ length: Math.floor(tpl.d) + 1 }, (_, i) => {
                      const gy = toPlanY(-tpl.d / 2 + i);
                      return <line key={`gy_${i}`} x1={toPlanX(-tpl.w / 2)} y1={gy} x2={toPlanX(tpl.w / 2)} y2={gy} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />;
                    })}
                    {/* Room Zones (synced to active floor: 1F / 2F / rooftop) */}
                    {effectiveFloor.zones.map((z) => (
                      <g key={z.label}>
                        <rect
                          x={toPlanX(z.x - z.w / 2)}
                          y={toPlanY(z.z - z.d / 2)}
                          width={z.w * planScale}
                          height={z.d * planScale}
                          fill={z.tint}
                          rx={4}
                        />
                        <text x={toPlanX(z.x)} y={toPlanY(z.z)} textAnchor="middle" fill="rgba(226,232,240,0.45)" fontSize={11} fontWeight={700}>
                          {z.label}
                        </text>
                      </g>
                    ))}
                    {/* Outer Walls + Exact North Casement Window + Exact South Entry Door */}
                    <rect
                      x={toPlanX(-tpl.w / 2)}
                      y={toPlanY(-tpl.d / 2)}
                      width={tpl.w * planScale}
                      height={tpl.d * planScale}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth={4}
                    />
                    {/* Casement Window (North / Top — exact match to 3D interior cutout) */}
                    <line
                      x1={toPlanX(arch.windowCenterX - arch.windowW / 2)}
                      y1={toPlanY(-tpl.d / 2)}
                      x2={toPlanX(arch.windowCenterX + arch.windowW / 2)}
                      y2={toPlanY(-tpl.d / 2)}
                      stroke="#38bdf8"
                      strokeWidth={5}
                    />
                    {/* Entry Door (South / Bottom — exact match to 3D arch-door & exit trigger) */}
                    <line
                      x1={toPlanX(arch.entryDoorX - 0.8)}
                      y1={toPlanY(arch.entryDoorZ)}
                      x2={toPlanX(arch.entryDoorX + 0.8)}
                      y2={toPlanY(arch.entryDoorZ)}
                      stroke="#f59e0b"
                      strokeWidth={6}
                    />
                    <text x={toPlanX(arch.entryDoorX)} y={toPlanY(arch.entryDoorZ) + 14} textAnchor="middle" fill="#fbbf24" fontSize={10} fontWeight={700}>
                      入户门 ENTRANCE
                    </text>
                    {/* Interior Partition Walls */}
                    {effectiveFloor.partitions.filter((p) => p.enabled).map((p) => (
                      <rect
                        key={p.id}
                        x={toPlanX(p.x - p.w / 2)}
                        y={toPlanY(p.z - p.d / 2)}
                        width={Math.max(4, p.w * planScale)}
                        height={Math.max(4, p.d * planScale)}
                        fill="#e2e8f0"
                      />
                    ))}
                    {/* Placed Furniture Items */}
                    {effectiveFloor.items.map((it) => {
                      const meta = catalogById.get(it.itemId);
                      if (!meta) return null;
                      const rot90 = it.yawDeg === 90 || it.yawDeg === 270;
                      const rw = (rot90 ? meta.d : meta.w) * planScale;
                      const rd = (rot90 ? meta.w : meta.d) * planScale;
                      const sel = it.uid === selectedUid;
                      return (
                        <g
                          key={it.uid}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPlacingItemId(null);
                            setSelectedUid(it.uid);
                          }}
                          style={{ cursor: "pointer" }}
                        >
                          <rect
                            x={toPlanX(it.x) - rw / 2}
                            y={toPlanY(it.z) - rd / 2}
                            width={rw}
                            height={rd}
                            rx={4}
                            fill={meta.planColor}
                            fillOpacity={sel ? 0.88 : 0.62}
                            stroke={sel ? "#facc15" : "#0f172a"}
                            strokeWidth={sel ? 2.5 : 1.2}
                          />
                          <text x={toPlanX(it.x)} y={toPlanY(it.z) + 4} textAnchor="middle" fill="#0f172a" fontSize={11} fontWeight={800}>
                            {meta.emoji}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  )}
                </div>

                {/* Partition Toggles & Selected Item Controls */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {!showcase && effectiveFloor.partitions.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePartition(p.id)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: p.enabled ? "1px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                          background: p.enabled ? "rgba(56,189,248,0.18)" : "rgba(255,255,255,0.04)",
                          color: "#e2e8f0",
                          fontSize: 11.5,
                          cursor: "pointer",
                        }}
                      >
                        {p.enabled ? "🧱" : "▫️"} {p.label}：{p.enabled ? "保留" : "打通"}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {!showcase && selectedItem && (
                      <>
                        <button type="button" onClick={rotateSelected} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid #facc15", background: "rgba(250,204,21,0.16)", color: "#fef08a", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                          ↻ 旋转 90° ({selectedItem.yawDeg}°)
                        </button>
                        <button type="button" onClick={deleteSelected} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid #f87171", background: "rgba(239,68,68,0.16)", color: "#fecaca", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}>
                          🗑 移除
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => switchFloorplan(bp.floorplanId)}
                      style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid rgba(148,163,184,0.28)", background: "rgba(255,255,255,0.06)", color: "#cbd5e1", fontSize: 11.5, cursor: "pointer" }}
                    >
                      重置户型
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: PBR Furniture Catalog */}
              {!showcase && <div style={{ display: "flex", flexDirection: "column", gap: 8, background: "rgba(255,255,255,0.03)", borderRadius: 14, border: "1px solid rgba(148,163,184,0.16)", padding: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: "#e0f2fe" }}>
                  🛋️ 实景 PBR 家具库（{effectiveFloor.floor} 已摆 {effectiveFloor.items.length} 件 · 点击后在蓝图落位）
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, maxHeight: 315, overflowY: "auto" }}>
                  {HOME_FURNITURE_CATALOG.map((item) => {
                    const armed = placingItemId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setPlacingItemId(armed ? null : item.id)}
                        style={{
                          padding: "7px 8px",
                          borderRadius: 9,
                          textAlign: "left",
                          border: armed ? "1.5px solid #22c55e" : "1px solid rgba(148,163,184,0.18)",
                          background: armed ? "rgba(34,197,94,0.22)" : "rgba(255,255,255,0.04)",
                          color: "#f8fafc",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700 }}>{item.emoji} {item.name}</div>
                        <div style={{ fontSize: 10, color: "#94a3b8" }}>{item.w}×{item.d}m</div>
                      </button>
                    );
                  })}
                </div>
              </div>}
            </div>
          )}

          {step === 2 && (
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.65fr) minmax(240px, 0.9fr)", gap: 14 }}>
              {/* Left: Single-Room Zoomed 3D View for zhuyahome showcases (or 2.5D fallback for non-showcase) */}
              {showcase ? (() => {
                const fi = bp.floor === "2F" ? 1 : bp.floor === "rooftop" ? 2 : 0;
                const floorRooms = showcase.floors[Math.min(fi, showcase.floors.length - 1)] ?? [];
                const activeRoomId =
                  (decorRoomId && floorRooms.some((r) => r.id === decorRoomId) ? decorRoomId : null) ??
                  (selectedShowcaseRoomId && floorRooms.some((r) => r.id === selectedShowcaseRoomId) ? selectedShowcaseRoomId : null) ??
                  floorRooms.find((r) => /客厅|大厅|主卧/.test(r.name))?.id ??
                  floorRooms[0]?.id ??
                  null;
                const activeRoom = floorRooms.find((r) => r.id === activeRoomId) ?? floorRooms[0];
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      {floorRooms.map((rm) => {
                        const on = rm.id === activeRoomId;
                        return (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => setDecorRoomId(rm.id)}
                            style={{
                              padding: "5px 10px",
                              borderRadius: 999,
                              border: on ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                              background: on ? "rgba(14,165,233,0.28)" : "rgba(30,41,59,0.6)",
                              color: on ? "#e0f2fe" : "#cbd5e1",
                              fontSize: 11.5,
                              fontWeight: on ? 800 : 600,
                              cursor: "pointer",
                            }}
                          >
                            {rm.name} ({(rm.w / 100).toFixed(1)}×{(rm.d / 100).toFixed(1)}m)
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ flex: 1, minHeight: 400 }}>
                      <HomeStudio3DViewer blueprint={bp} mode="room" focusRoomId={activeRoom?.id ?? null} />
                    </div>
                  </div>
                );
              })() : (
              <div style={{ borderRadius: 14, background: bp.lightingMood === "cinema" ? "#0b1120" : bp.lightingMood === "warm" ? "#1e1b18" : "#132234", border: "1px solid rgba(56,189,248,0.28)", padding: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#e0f2fe", marginBottom: 6 }}>
                  🖼️ 2.5D 室内装潢效果图预览 · {tpl.name} · {stylePreset.name}
                </div>
                <svg viewBox="0 0 560 360" style={{ width: "100%", height: "auto", display: "block", borderRadius: 10 }}>
                  {/* Floor slab */}
                  <polygon
                    points={poly([
                      iso(-tpl.w / 2, 0, -tpl.d / 2),
                      iso(tpl.w / 2, 0, -tpl.d / 2),
                      iso(tpl.w / 2, 0, tpl.d / 2),
                      iso(-tpl.w / 2, 0, tpl.d / 2),
                    ])}
                    fill={stylePreset.floorHex}
                    stroke={stylePreset.trimHex}
                    strokeWidth={1.5}
                  />
                  {/* Back North Wall + Feature Accent + Panoramic Glass */}
                  <polygon
                    points={poly([
                      iso(-tpl.w / 2, 0, -tpl.d / 2),
                      iso(tpl.w / 2, 0, -tpl.d / 2),
                      iso(tpl.w / 2, tpl.h, -tpl.d / 2),
                      iso(-tpl.w / 2, tpl.h, -tpl.d / 2),
                    ])}
                    fill={stylePreset.wallHex}
                    stroke="#94a3b8"
                    strokeWidth={1}
                  />
                  <polygon
                    points={poly([
                      iso(arch.windowCenterX - arch.windowW / 2, 0.72, -tpl.d / 2 + 0.05),
                      iso(arch.windowCenterX + arch.windowW / 2, 0.72, -tpl.d / 2 + 0.05),
                      iso(arch.windowCenterX + arch.windowW / 2, Math.min(tpl.h - 0.26, 2.88), -tpl.d / 2 + 0.05),
                      iso(arch.windowCenterX - arch.windowW / 2, Math.min(tpl.h - 0.26, 2.88), -tpl.d / 2 + 0.05),
                    ])}
                    fill={bp.lightingMood === "cinema" ? "#1e3a5f" : "#7dd3fc"}
                    fillOpacity={0.55}
                    stroke="#38bdf8"
                    strokeWidth={1.2}
                  />
                  {/* Back West Wall */}
                  <polygon
                    points={poly([
                      iso(-tpl.w / 2, 0, -tpl.d / 2),
                      iso(-tpl.w / 2, 0, tpl.d / 2),
                      iso(-tpl.w / 2, tpl.h, tpl.d / 2),
                      iso(-tpl.w / 2, tpl.h, -tpl.d / 2),
                    ])}
                    fill={stylePreset.accentHex}
                    fillOpacity={0.9}
                    stroke="#94a3b8"
                    strokeWidth={1}
                  />
                  {/* Interior Partition Walls */}
                  {effectiveFloor.partitions.filter((p) => p.enabled).map((p) => (
                    <polygon
                      key={p.id}
                      points={poly([
                        iso(p.x - p.w / 2, 0, p.z - p.d / 2),
                        iso(p.x + p.w / 2, 0, p.z + p.d / 2),
                        iso(p.x + p.w / 2, tpl.h * 0.78, p.z + p.d / 2),
                        iso(p.x - p.w / 2, tpl.h * 0.78, p.z - p.d / 2),
                      ])}
                      fill={stylePreset.wallHex}
                      fillOpacity={0.82}
                      stroke={stylePreset.trimHex}
                      strokeWidth={1.2}
                    />
                  ))}
                  {/* 2.5D Isometric Furniture Blocks (depth sorted by x+z) */}
                  {[...effectiveFloor.items].sort((a, b) => (a.x + a.z) - (b.x + b.z)).map((it) => {
                    const meta = catalogById.get(it.itemId);
                    if (!meta) return null;
                    const rot90 = it.yawDeg === 90 || it.yawDeg === 270;
                    const hw = (rot90 ? meta.d : meta.w) * 0.45;
                    const hd = (rot90 ? meta.w : meta.d) * 0.45;
                    const bh = Math.min(1.6, meta.h);
                    const top = poly([
                      iso(it.x - hw, bh, it.z - hd),
                      iso(it.x + hw, bh, it.z - hd),
                      iso(it.x + hw, bh, it.z + hd),
                      iso(it.x - hw, bh, it.z + hd),
                    ]);
                    const [lx, ly] = iso(it.x, bh + 0.15, it.z);
                    return (
                      <g key={it.uid}>
                        <polygon points={top} fill={meta.planColor} fillOpacity={0.85} stroke="#0f172a" strokeWidth={1} />
                        <text x={lx} y={ly} textAnchor="middle" fontSize={11}>{meta.emoji}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              )}

              {/* Right: Style Presets & Lighting Mood */}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#e0f2fe" }}>🎨 5 大精装设计风格</div>
                {STYLE_LIST.map((st) => {
                  const active = st.id === bp.styleId;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setBp((prev) => ({ ...prev, styleId: st.id as HomeStyleId }))}
                      style={{
                        padding: "9px 11px",
                        borderRadius: 11,
                        textAlign: "left",
                        border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                        background: active ? "rgba(14,165,233,0.22)" : "rgba(255,255,255,0.04)",
                        color: "#f8fafc",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <div style={{ display: "flex", gap: 3 }}>
                        <span style={{ width: 14, height: 24, borderRadius: 4, background: st.wallHex, border: "1px solid #475569" }} />
                        <span style={{ width: 14, height: 24, borderRadius: 4, background: st.floorHex, border: "1px solid #475569" }} />
                        <span style={{ width: 14, height: 24, borderRadius: 4, background: st.accentHex, border: "1px solid #475569" }} />
                      </div>
                      <div>
                        <div style={{ fontSize: 12.5, fontWeight: 800 }}>{st.name}</div>
                        <div style={{ fontSize: 11, color: "#94a3b8" }}>{st.subtitle}</div>
                      </div>
                    </button>
                  );
                })}

                <div style={{ fontSize: 13, fontWeight: 800, color: "#e0f2fe", marginTop: 4 }}>💡 室内灯光氛围</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {([
                    ["daylight", "☀️ 日光通透"],
                    ["warm", "🕯️ 暖光温馨"],
                    ["cinema", "🎬 影院氛围"],
                  ] as const).map(([mood, label]) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => setBp((prev) => ({ ...prev, lightingMood: mood as HomeLightingMood }))}
                      style={{
                        padding: "8px 6px",
                        borderRadius: 9,
                        border: bp.lightingMood === mood ? "1.5px solid #facc15" : "1px solid rgba(148,163,184,0.22)",
                        background: bp.lightingMood === mood ? "rgba(250,204,21,0.18)" : "rgba(255,255,255,0.04)",
                        color: "#f8fafc",
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {(tab === "full3d" || tab === "yard" || tab === "exterior") && (
            <div style={{ display: "grid", gridTemplateColumns: tab === "yard" ? "minmax(0, 1.35fr) minmax(300px, 1fr)" : "minmax(0, 1.85fr) minmax(240px, 0.85fr)", gap: 14, alignItems: "stretch" }}>
              <HomeStudio3DViewer blueprint={bp} mode={tab} />
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {tab === "yard" && showcase && (() => {
                  const b = getShowcaseBounds(showcase);
                  const yard = bp.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true };
                  const pRect = yard.poolRect ?? { x: b.minXCm, y: b.minYCm + 420, w: 500, d: 340 };
                  const gRect = yard.pergolaRect ?? { x: b.minXCm, y: b.minYCm + 820, w: 360, d: 280 };
                  const pad = 420;
                  const vx = b.minXCm - pad;
                  const vy = b.minYCm - pad;
                  const vw = b.maxXCm - b.minXCm + pad * 2;
                  const vh = b.maxYCm - b.minYCm + pad * 2;
                  const f0Rooms = showcase.floors[0] ?? [];
                  const yardObjs: Array<{
                    kind: "pool" | "pergola";
                    enabled: boolean;
                    rect: { x: number; y: number; w: number; d: number };
                    label: string;
                    fill: string;
                    stroke: string;
                  }> = [
                    { kind: "pool", enabled: yard.pool, rect: pRect, label: "🏊 泳池", fill: "rgba(14,165,233,0.42)", stroke: "#38bdf8" },
                    { kind: "pergola", enabled: yard.pergola, rect: gRect, label: "🪵 凉亭", fill: "rgba(180,83,9,0.38)", stroke: "#f59e0b" },
                  ];
                  return (
                    <div style={{ borderRadius: 12, padding: 10, background: "rgba(9,19,34,0.92)", border: "1px solid rgba(56,189,248,0.35)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: "#e0f2fe" }}>🗺️ 院子平面图（拖泳池/凉亭实时联动左侧3D）</span>
                        <button
                          type="button"
                          onClick={() =>
                            setBp((prev) => ({
                              ...prev,
                              yard: { ...(prev.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true }), poolRect: undefined, pergolaRect: undefined },
                            }))
                          }
                          style={{ padding: "2px 7px", borderRadius: 6, border: "1px solid rgba(148,163,184,0.35)", background: "rgba(30,41,59,0.75)", color: "#cbd5e1", fontSize: 10.5, cursor: "pointer" }}
                        >
                          ↺ 复位
                        </button>
                      </div>
                      <svg
                        viewBox={`${vx} ${vy} ${vw} ${vh}`}
                        style={{ width: "100%", height: "auto", maxHeight: 240, display: "block", borderRadius: 9, background: "#0d1b2e", touchAction: "none" }}
                        onPointerMove={(event) => {
                          const yDrag = yardDrag.current;
                          if (!yDrag) return;
                          const pt = pointerOnPlan(event.currentTarget, event.clientX, event.clientY);
                          if (!pt) return;
                          const step10 = (v: number) => Math.round(v / 10) * 10;
                          const mx = step10(pt.x - yDrag.startX);
                          const my = step10(pt.y - yDrag.startY);
                          const next = { ...yDrag.base };
                          if (yDrag.mode === "move") {
                            next.x = yDrag.base.x + mx;
                            next.y = yDrag.base.y + my;
                          } else if (yDrag.mode === "e") {
                            next.w = Math.max(180, Math.min(900, yDrag.base.w + mx));
                          } else if (yDrag.mode === "w") {
                            const clamped = Math.max(-400, Math.min(yDrag.base.w - 180, mx));
                            next.x = yDrag.base.x + clamped;
                            next.w = yDrag.base.w - clamped;
                          } else if (yDrag.mode === "s") {
                            next.d = Math.max(160, Math.min(700, yDrag.base.d + my));
                          } else if (yDrag.mode === "n") {
                            const clamped = Math.max(-400, Math.min(yDrag.base.d - 160, my));
                            next.y = yDrag.base.y + clamped;
                            next.d = yDrag.base.d - clamped;
                          }
                          setBp((prev) => ({
                            ...prev,
                            yard: {
                              ...(prev.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true }),
                              ...(yDrag.kind === "pool" ? { poolRect: next } : { pergolaRect: next }),
                            },
                          }));
                        }}
                        onPointerUp={() => { yardDrag.current = null; }}
                        onLostPointerCapture={() => { yardDrag.current = null; }}
                      >
                        {/* Courtyard grass/plaza outline */}
                        <rect x={vx + 40} y={vy + 40} width={vw - 80} height={vh - 80} rx={36} fill="rgba(34,197,94,0.08)" stroke="rgba(148,163,184,0.22)" strokeWidth={16} strokeDasharray="36 24" />
                        {/* 1F Villa & Garage footprint (reference) */}
                        {f0Rooms.map((rm) => (
                          <g key={`ym_${rm.id}`}>
                            <rect x={rm.x} y={rm.y} width={rm.w} height={rm.d} fill="rgba(148,163,184,0.22)" stroke="#94a3b8" strokeWidth={16} />
                            <text x={rm.x + rm.w / 2} y={rm.y + rm.d / 2 + 16} textAnchor="middle" fill="#cbd5e1" fontSize={52} fontWeight={700} style={{ pointerEvents: "none" }}>
                              {rm.name}
                            </text>
                          </g>
                        ))}
                        {/* Draggable & 4-way resizable Pool & Pergola */}
                        {yardObjs.filter((y) => y.enabled).map((y) => {
                          const sel = selectedYardKey === y.kind;
                          return (
                            <g key={`yp_${y.kind}`}>
                              <rect
                                x={y.rect.x}
                                y={y.rect.y}
                                width={y.rect.w}
                                height={y.rect.d}
                                rx={22}
                                fill={y.fill}
                                stroke={sel ? "#fde047" : y.stroke}
                                strokeWidth={sel ? 24 : 18}
                                style={{ cursor: "grab" }}
                                onPointerDown={(event) => {
                                  if (event.button !== 0) return;
                                  event.stopPropagation();
                                  const svg = event.currentTarget.ownerSVGElement!;
                                  const pt = pointerOnPlan(svg, event.clientX, event.clientY);
                                  if (!pt) return;
                                  setSelectedYardKey(y.kind);
                                  yardDrag.current = { kind: y.kind, mode: "move", startX: pt.x, startY: pt.y, base: { ...y.rect } };
                                  svg.setPointerCapture(event.pointerId);
                                }}
                              />
                              <text x={y.rect.x + y.rect.w / 2} y={y.rect.y + y.rect.d / 2} textAnchor="middle" fill="#fff" fontSize={62} fontWeight={800} style={{ pointerEvents: "none" }}>
                                {y.label}
                              </text>
                              <text x={y.rect.x + y.rect.w / 2} y={y.rect.y + y.rect.d / 2 + 68} textAnchor="middle" fill="#e2e8f0" fontSize={44} style={{ pointerEvents: "none" }}>
                                {(y.rect.w / 100).toFixed(1)}×{(y.rect.d / 100).toFixed(1)}m
                              </text>
                              {sel && ([
                                { mode: "n" as const, x: y.rect.x + y.rect.w / 2 - 64, y: y.rect.y - 26, w: 128, h: 52, cursor: "ns-resize" },
                                { mode: "s" as const, x: y.rect.x + y.rect.w / 2 - 64, y: y.rect.y + y.rect.d - 26, w: 128, h: 52, cursor: "ns-resize" },
                                { mode: "w" as const, x: y.rect.x - 26, y: y.rect.y + y.rect.d / 2 - 64, w: 52, h: 128, cursor: "ew-resize" },
                                { mode: "e" as const, x: y.rect.x + y.rect.w - 26, y: y.rect.y + y.rect.d / 2 - 64, w: 52, h: 128, cursor: "ew-resize" },
                              ]).map((h) => (
                                <rect
                                  key={h.mode}
                                  x={h.x}
                                  y={h.y}
                                  width={h.w}
                                  height={h.h}
                                  rx={16}
                                  fill="#fde047"
                                  stroke="#0f172a"
                                  strokeWidth={8}
                                  style={{ cursor: h.cursor }}
                                  onPointerDown={(event) => {
                                    if (event.button !== 0) return;
                                    event.stopPropagation();
                                    const svg = event.currentTarget.ownerSVGElement!;
                                    const pt = pointerOnPlan(svg, event.clientX, event.clientY);
                                    if (!pt) return;
                                    yardDrag.current = { kind: y.kind, mode: h.mode, startX: pt.x, startY: pt.y, base: { ...y.rect } };
                                    svg.setPointerCapture(event.pointerId);
                                  }}
                                />
                              ))}
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })()}
                {tab !== "yard" && (
                <div style={{ borderRadius: 12, padding: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(148,163,184,0.2)" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8 }}>🏡 住宅与商业空间方案（{FLOORPLAN_LIST.length} 套）</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 175, overflowY: "auto" }}>
                    {FLOORPLAN_LIST.map((fp) => {
                      const active = fp.id === bp.floorplanId;
                      return (
                        <button
                          key={fp.id}
                          type="button"
                          onClick={() => switchFloorplan(fp.id)}
                          style={{
                            padding: "7px 10px",
                            borderRadius: 9,
                            textAlign: "left",
                            border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.22)",
                            background: active ? "rgba(14,165,233,0.22)" : "rgba(255,255,255,0.04)",
                            color: "#f8fafc",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {fp.id === "villa_glass" ? "✨ 澄景玻璃宅 · 2F+露台" : fp.badge} ({fp.id === "villa_pbr" || fp.id === "villa_glass" ? 253 : fp.areaSqm}㎡)
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}

                {tab === "exterior" && (
                  <div style={{ borderRadius: 12, padding: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(148,163,184,0.2)" }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8 }}>🏛️ 外立面材质切换</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      {([
                        ["stucco", "🧱 实墙开窗"],
                        ["glass", "🪟 玻璃幕墙"],
                      ] as const).map(([fId, label]) => {
                        const active = (bp.facadeStyle ?? "stucco") === fId;
                        return (
                          <button
                            key={fId}
                            type="button"
                            onClick={() => setFacadeStyle(fId)}
                            style={{
                              padding: "8px 6px",
                              borderRadius: 9,
                              border: active ? "1.5px solid #38bdf8" : "1px solid rgba(148,163,184,0.25)",
                              background: active ? "rgba(14,165,233,0.26)" : "rgba(255,255,255,0.05)",
                              color: "#f8fafc",
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div style={{ borderRadius: 12, padding: 12, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(148,163,184,0.2)" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8 }}>🌳 院子与车库配套</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    {([
                      ["pool", "🏊 恒温泳池"],
                      ["garage", "🚗 独立双车库"],
                      ["pergola", "🪵 庭院凉亭"],
                      ["gardenTrees", "🌲 景观绿植"],
                    ] as const).map(([k, label]) => {
                      const on = (bp.yard ?? { pool: true, garage: true, pergola: true, gardenTrees: true })[k];
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => toggleYard(k)}
                          style={{
                            padding: "7px 6px",
                            borderRadius: 8,
                            border: on ? "1px solid #22c55e" : "1px solid rgba(148,163,184,0.24)",
                            background: on ? "rgba(34,197,94,0.20)" : "rgba(255,255,255,0.04)",
                            color: on ? "#dcfce7" : "#94a3b8",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {on ? "✓ " : ""}{label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ borderRadius: 12, padding: 12, background: "rgba(15,23,42,0.55)", border: "1px solid rgba(56,189,248,0.22)", fontSize: 11.5, color: "#cbd5e1", lineHeight: 1.55 }}>
                  <div><b>当前楼层：</b>{effectiveFloor.floor}（{showcaseFloor?.length ?? effectiveFloor.zones.length} 个功能区）</div>
                  {showcase && (bp.floorplanId === "villa_pbr" || bp.floorplanId === "villa_glass") && !bp.residenceVersion && (
                    <button type="button" onClick={() => switchFloorplan(bp.floorplanId)}>采用原创住宅方案（重置当前户型）</button>
                  )}
                  <div><b>家具与陈设：</b>{furnitureCount} 件</div>
                  <div><b>区域明细：</b>{showcaseFloor ? showcaseFloor.map((r) => r.name).join(" · ") : effectiveFloor.zones.map((z) => z.label).join(" · ")}</div>
                </div>

                <button
                  type="button"
                  onClick={() => onBuildAndEnter(bp)}
                  style={{
                    marginTop: "auto",
                    padding: "11px 16px",
                    borderRadius: 11,
                    border: "1px solid #38bdf8",
                    background: "linear-gradient(135deg, #0284c7, #2563eb)",
                    color: "#ffffff",
                    fontSize: 13.5,
                    fontWeight: 800,
                    cursor: "pointer",
                    boxShadow: "0 10px 24px rgba(2,132,199,0.42)",
                  }}
                >
                  🚀 一键搭建并入住 {effectiveFloor.floor} 实景
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div style={{ padding: "12px 20px", borderTop: "1px solid rgba(148,163,184,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
            当前方案：{showcase?.name ?? tpl.name} ({showcase?.areaSqm ?? tpl.areaSqm}㎡ · {effectiveFloor.floor}) · {stylePreset.name} · {furnitureCount} 件家具与陈设
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => onBuildAndEnter(bp)}
              style={{ padding: "7px 18px", borderRadius: 9, border: "1px solid #22c55e", background: "rgba(34,197,94,0.26)", color: "#dcfce7", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}
            >
              🚀 立即搭建并入住 3D 住宅
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
