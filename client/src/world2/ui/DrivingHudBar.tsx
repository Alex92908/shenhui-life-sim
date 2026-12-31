import React from "react";

// Only the speedometer and L4 display subscribe to frequent telemetry.
// Mounting either display mid-drive reads the current value immediately.
export function createDrivingInstruments() {
  let reading = { speed: 0, remaining: 0 };
  const listeners = new Set<() => void>();
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => reading,
    publish(speed: number, remaining: number) {
      if (reading.speed === speed && reading.remaining === remaining) return;
      reading = { speed, remaining };
      for (const notify of listeners) notify();
    },
  };
}

type DrivingInstruments = ReturnType<typeof createDrivingInstruments>;

export function SpeedReadout({ instruments, navigation = false }: {
  instruments: DrivingInstruments; navigation?: boolean;
}) {
  const { speed, remaining } = React.useSyncExternalStore(instruments.subscribe, instruments.snapshot);
  if (!navigation) return <>{speed} km/h</>;
  return <>
    <span>⚡ {speed} km/h</span>
    {remaining > 0 && <span>📍 剩余 {remaining} m</span>}
  </>;
}

export interface DrivingHudBarProps {
  instruments: DrivingInstruments;
  autopilot: boolean;
  autopilotKey: string;
  driveBoost: boolean;
  vehicleName: string;
  cockpitControlsOpen: boolean;
  onToggleAutopilot: () => void;
  onToggleBoost: () => void;
  onToggleCockpitControls: () => void;
}

const TWO_WHEELER_RE = /^(自行车|电助力自行车|滑板车|滑板|轮滑|电动车|踏板摩托|摩托车)$/;

export const DrivingHudBar: React.FC<DrivingHudBarProps> = ({
  instruments,
  autopilot,
  autopilotKey,
  driveBoost,
  vehicleName,
  cockpitControlsOpen,
  onToggleAutopilot,
  onToggleBoost,
  onToggleCockpitControls,
}) => {
  const isTwoWheeler = TWO_WHEELER_RE.test(vehicleName);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "5px 7px",
        borderRadius: 999,
        background: "rgba(8,13,20,0.8)",
        border: "1px solid rgba(255,255,255,0.16)",
        }}
    >
      <span
        style={{
          padding: "5px 10px",
          borderRadius: 999,
          background: "rgba(15,23,42,0.92)",
          border: "1px solid rgba(56,189,248,0.32)",
          color: "#7dd3fc",
          fontSize: 12,
          fontWeight: 900,
          fontVariantNumeric: "tabular-nums",
          whiteSpace: "nowrap",
        }}
      >
        <SpeedReadout instruments={instruments} />
      </span>
      <button
        type="button"
        title={`L4 自动驾驶 (${autopilotKey})`}
        onClick={onToggleAutopilot}
        style={{
          padding: "6px 11px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.18)",
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 800,
          background: autopilot ? "#00acc1" : "rgba(30,41,59,0.9)",
          color: "#fff",
        }}
      >
        🤖 {autopilot ? "智驾中" : "智驾"} <kbd>{autopilotKey}</kbd>
      </button>
      <button
        type="button"
        title="涡轮加速 (Shift)"
        onClick={onToggleBoost}
        style={{
          padding: "6px 11px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.18)",
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 800,
          background: driveBoost ? "#146b4e" : "rgba(30,41,59,0.9)",
          color: "#fff",
        }}
      >
        ⚡ 氮气 <kbd>Shift</kbd>
      </button>
      {!isTwoWheeler && (
        <button
          type="button"
          title="展开/收起车灯、雨刮、车门、喇叭"
          onClick={onToggleCockpitControls}
          style={{
            padding: "6px 10px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.18)",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 800,
            background: cockpitControlsOpen ? "#334155" : "rgba(30,41,59,0.9)",
            color: "#e2e8f0",
          }}
        >
          🎛️ 车控 {cockpitControlsOpen ? "▴" : "▾"}
        </button>
      )}
    </div>
  );
};
