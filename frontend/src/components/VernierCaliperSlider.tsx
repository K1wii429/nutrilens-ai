import { useRef, useState } from "react";
import { OdometerNumber } from "./OdometerNumber";

/**
 * 游标卡尺克重滑块（借鉴 DawnUI Vernier Slider 物理交互）：
 * - 水平拖动按 1x 正常调值；
 * - 拖动时手指/鼠标垂直离开轨道 > 28px 自动进入 0.25x 游标精调档，精确到 1g；
 * - 带精密刻度尺、信号朱橙指针线与完整键盘无障碍操作。
 */
export function VernierCaliperSlider({
  value,
  min,
  max,
  step = 5,
  unit = "g",
  label,
  onChange,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label: string;
  onChange: (next: number) => void;
  onCommit?: (next: number) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fineMode, setFineMode] = useState(false);

  const dragState = useRef<{
    active: boolean;
    lastX: number;
    rawVal: number;
    trackY: number;
  }>({ active: false, lastX: 0, rawVal: value, trackY: 0 });

  const span = Math.max(1, max - min);
  const clampedVal = Math.max(min, Math.min(max, value));
  const pct = ((clampedVal - min) / span) * 100;

  // 生成 21 个精密刻度线
  const tickCount = 20;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => i);

  function clampRound(v: number, precisionStep: number) {
    const snapped = Math.round(v / precisionStep) * precisionStep;
    return Math.max(min, Math.min(max, snapped));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const el = trackRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const initial = clampRound(min + clickRatio * span, step);

    dragState.current = {
      active: true,
      lastX: e.clientX,
      rawVal: initial,
      trackY: rect.top + rect.height / 2,
    };
    setDragging(true);
    setFineMode(false);
    onChange(initial);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState.current.active || !trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const dx = e.clientX - dragState.current.lastX;
    dragState.current.lastX = e.clientX;

    const dy = Math.abs(e.clientY - dragState.current.trackY);
    const isFine = dy > 28;
    setFineMode(isFine);

    const rate = isFine ? 0.25 : 1.0;
    const deltaVal = (dx / Math.max(rect.width, 1)) * span * rate;
    dragState.current.rawVal = Math.max(min, Math.min(max, dragState.current.rawVal + deltaVal));

    const next = clampRound(dragState.current.rawVal, isFine ? 1 : step);
    if (next !== value) {
      onChange(next);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    setDragging(false);
    setFineMode(false);
    try {
      trackRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const finalVal = clampRound(dragState.current.rawVal, 1);
    onCommit?.(finalVal);
  }

  return (
    <div className="space-y-2 select-none">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="font-medium text-carbon">{label}</span>
        <div className="flex items-center gap-2 font-mono">
          {dragging && (
            <span
              className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                fineMode ? "bg-signal text-white" : "bg-well text-slateink"
              }`}
            >
              {fineMode ? "游标精调 0.25×" : "标准 1× · 下拉精调"}
            </span>
          )}
          <span className="text-[15px] font-semibold text-carbon">
            <OdometerNumber value={clampedVal} />
            <span className="ml-0.5 text-[12px] font-normal text-slateink">{unit}</span>
          </span>
        </div>
      </div>

      {/* 游标轨道与精密刻度 */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clampedVal}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(e) => {
          const st = e.altKey ? 1 : e.shiftKey ? step * 4 : step;
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            const n = Math.min(max, clampedVal + st);
            onChange(n);
            onCommit?.(n);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            const n = Math.max(min, clampedVal - st);
            onChange(n);
            onCommit?.(n);
          }
        }}
        className="relative h-11 cursor-ew-resize touch-none rounded-[6px] border border-hairline bg-chassis px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal"
      >
        {/* 刻度线行 */}
        <div className="relative flex h-3 items-end justify-between" aria-hidden="true">
          {ticks.map((i) => {
            const isMajor = i % 5 === 0;
            const tickPct = (i / tickCount) * 100;
            const passed = tickPct <= pct + 0.5;
            return (
              <span
                key={i}
                className="w-[1px]"
                style={{
                  height: isMajor ? "10px" : "5px",
                  backgroundColor: passed ? "#111317" : "#b8bec8",
                }}
              />
            );
          })}
        </div>

        {/* 主标尺槽与填充条 */}
        <div className="relative mt-1.5 h-1.5 w-full rounded-[2px] bg-[#d8dce3]">
          <div
            className="scale-bar h-full w-full rounded-[2px] bg-carbon"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
          {/* 信号朱橙游标指针滑块 */}
          <div
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${pct}%` }}
          >
            <div
              className={`flex h-5 w-3.5 items-center justify-center rounded-[3px] border bg-deck shadow-sm ${
                dragging ? "border-signal scale-110" : "border-carbon"
              }`}
              style={{
                transition: "transform 120ms cubic-bezier(0.22, 1, 0.36, 1), border-color 120ms",
              }}
            >
              <span className="h-2.5 w-[2px] bg-signal" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-between font-mono text-[11px] text-slateink tabular-nums">
        <span>
          {min}
          {unit}
        </span>
        <span>
          {Math.round(min + span / 2)}
          {unit}
        </span>
        <span>
          {max}
          {unit}
        </span>
      </div>
    </div>
  );
}
