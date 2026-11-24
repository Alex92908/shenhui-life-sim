import { useState, type MutableRefObject } from "react";

/** 2.0 的方向摇杆。画面、按钮和玩法都是 1.0 的，走路只留这一只。 */
export function World2Stick({ stick }: { stick: MutableRefObject<{ x: number; y: number }> }) {
  const [k, setK] = useState({ x: 0, y: 0 });
  const R = 36;
  const update = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    let x = e.clientX - cx;
    let y = e.clientY - cy;
    const m = Math.hypot(x, y);
    if (m > R) {
      x = (x / m) * R;
      y = (y / m) * R;
    }
    setK({ x, y });
    stick.current.x = x / R;
    stick.current.y = -y / R;
  };
  const release = () => {
    setK({ x: 0, y: 0 });
    stick.current.x = 0;
    stick.current.y = 0;
  };
  return (
    <div
      aria-label="方向摇杆：按住拖动走路，推到底跑"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        update(e);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        release();
      }}
      onPointerCancel={release}
      onLostPointerCapture={release}
      className="pointer-events-auto absolute bottom-44 left-6 z-20 h-[112px] w-[112px] touch-none select-none"
    >
      <div className="pointer-events-none absolute inset-0 rounded-full border border-white/45 bg-black/30 shadow-[inset_0_0_0_12px_rgba(255,255,255,0.07)] backdrop-blur-[2px]" />
      <div
        className="pointer-events-none absolute h-[54px] w-[54px] rounded-full border border-white/80 bg-white/88 shadow-[0_6px_16px_rgba(0,0,0,0.35)]"
        style={{ left: `calc(50% + ${k.x}px)`, top: `calc(50% + ${k.y}px)`, transform: "translate(-50%, -50%)" }}
      />
    </div>
  );
}
