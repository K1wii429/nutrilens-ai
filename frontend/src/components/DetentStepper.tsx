import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { OdometerNumber } from "./OdometerNumber";

/**
 * 机械档位步进器（借鉴 DawnUI Detent Stepper 物理概念）：
 * - 点按 ±step；长按 420ms 自动换入 5 倍加速档；
 * - 触达上下限时数字产生机械限位回弹，而非无声失效；
 * - 支持键盘 ↑ / ↓ 与 Shift 加速。
 */
export function DetentStepper({
  value,
  min,
  max,
  step = 1,
  fastStep,
  unit = "",
  label,
  onChange,
  compact = false,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  fastStep?: number;
  unit?: string;
  label: string;
  onChange: (next: number) => void;
  compact?: boolean;
}) {
  const [kick, setKick] = useState<"up" | "down" | null>(null);
  const [gearFast, setGearFast] = useState(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  const holdTimer = useRef<number | null>(null);
  const holdInterval = useRef<number | null>(null);
  const gearTimer = useRef<number | null>(null);

  const effectiveFast = fastStep ?? step * 5;

  function triggerKick(dir: "up" | "down") {
    setKick(null);
    requestAnimationFrame(() => {
      setKick(dir);
      window.setTimeout(() => setKick(null), 240);
    });
  }

  function stepOnce(dir: 1 | -1, useFast = false) {
    const delta = useFast ? effectiveFast : step;
    const cur = valueRef.current;
    let next = cur + dir * delta;
    if (useFast && cur % delta !== 0) {
      next = dir > 0 ? Math.ceil(cur / delta) * delta : Math.floor(cur / delta) * delta;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(next)));
    if (clamped === cur) {
      triggerKick(dir > 0 ? "up" : "down");
      return false;
    }
    valueRef.current = clamped;
    onChange(clamped);
    return true;
  }

  function stopHold() {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    if (holdInterval.current) window.clearInterval(holdInterval.current);
    if (gearTimer.current) window.clearTimeout(gearTimer.current);
    holdTimer.current = null;
    holdInterval.current = null;
    gearTimer.current = null;
    setGearFast(false);
  }

  function startHold(dir: 1 | -1) {
    stopHold();
    if (!stepOnce(dir, false)) return;
    let fastMode = false;

    holdTimer.current = window.setTimeout(() => {
      holdInterval.current = window.setInterval(() => {
        if (!stepOnce(dir, fastMode)) {
          stopHold();
        }
      }, 115);

      gearTimer.current = window.setTimeout(() => {
        fastMode = true;
        setGearFast(true);
      }, 650);
    }, 340);
  }

  useEffect(() => stopHold, []);

  return (
    <div
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowRight") {
          e.preventDefault();
          stepOnce(1, e.shiftKey);
        } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
          e.preventDefault();
          stepOnce(-1, e.shiftKey);
        }
      }}
      className={`inline-flex items-center rounded-[6px] border border-hairline bg-deck select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal ${
        compact ? "h-8" : "h-9"
      }`}
    >
      <button
        type="button"
        aria-label={`减少${label}`}
        onPointerDown={() => startHold(-1)}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        className={`tactile-btn flex h-full items-center justify-center border-r border-hairline text-slateink hover:bg-well hover:text-carbon ${
          compact ? "w-7" : "w-8"
        } ${value <= min ? "opacity-40" : ""}`}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <div
        className={`relative flex items-center justify-center font-mono font-semibold text-carbon ${
          compact ? "min-w-[54px] px-2 text-[13px]" : "min-w-[68px] px-3 text-[14px]"
        } ${kick === "up" ? "detent-kick-up" : kick === "down" ? "detent-kick-down" : ""}`}
      >
        <OdometerNumber value={value} />
        {unit && <span className="ml-0.5 text-[12px] font-normal text-slateink">{unit}</span>}
        {gearFast && (
          <span
            className="absolute -top-2.5 right-0.5 rounded bg-signal px-1 text-[10px] font-semibold leading-tight text-white"
            aria-hidden="true"
          >
            ×5
          </span>
        )}
      </div>

      <button
        type="button"
        aria-label={`增加${label}`}
        onPointerDown={() => startHold(1)}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onPointerCancel={stopHold}
        className={`tactile-btn flex h-full items-center justify-center border-l border-hairline text-slateink hover:bg-well hover:text-carbon ${
          compact ? "w-7" : "w-8"
        } ${value >= max ? "opacity-40" : ""}`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
