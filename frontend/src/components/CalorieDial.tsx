import { useEffect, useState } from "react";
import { OdometerNumber } from "./OdometerNumber";

/**
 * 240 度晨光棱镜热量表盘：
 * - 初次挂载时顺势从 0 充能至今日实时进度（配合液态玻璃幕帘入场与滚轮数字翻滚）；
 * - 鲜翠植绿到阳光蜜橘的活力渐变弧线，超标自动切换警示红。
 */
export function CalorieDial({
  consumed,
  target,
}: {
  consumed: number;
  target: number;
}) {
  const [mountedRatio, setMountedRatio] = useState(0);
  const safeTarget = Math.max(target, 1);
  const actualRatio = Math.min(consumed / safeTarget, 1);
  const over = consumed > safeTarget;
  const remaining = Math.abs(Math.round(safeTarget - consumed));

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setMountedRatio(actualRatio);
    });
    return () => cancelAnimationFrame(id);
  }, [actualRatio]);

  const size = 192;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const dashOffset = arcLength * (1 - mountedRatio);

  const ticks = Array.from({ length: 25 }, (_, i) => {
    const angleDeg = 150 + (i / 24) * 240;
    const rad = (angleDeg * Math.PI) / 180;
    const major = i % 6 === 0;
    const r1 = radius + 10;
    const r2 = radius + (major ? 16 : 13);
    return {
      x1: cx + r1 * Math.cos(rad),
      y1: cy + r1 * Math.sin(rad),
      x2: cx + r2 * Math.cos(rad),
      y2: cy + r2 * Math.sin(rad),
      major,
      passed: i / 24 <= mountedRatio + 0.01,
    };
  });

  return (
    <div className="relative mx-auto flex items-center justify-center" style={{ width: size, height: 172 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
        <defs>
          <linearGradient id="citrusVitalArc" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#169265" />
            <stop offset="55%" stopColor="#35bf95" />
            <stop offset="100%" stopColor="#f07228" />
          </linearGradient>
        </defs>

        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.passed ? (over ? "#d13228" : "#158059") : "#c9d9cf"}
            strokeWidth={t.major ? 1.6 : 1}
            strokeLinecap="round"
          />
        ))}

        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="rgba(21, 128, 89, 0.12)"
          strokeWidth={11}
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
          transform={`rotate(150 ${cx} ${cy})`}
        />

        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={over ? "#d13228" : "url(#citrusVitalArc)"}
          strokeWidth={11}
          strokeLinecap="round"
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={dashOffset}
          transform={`rotate(150 ${cx} ${cy})`}
          className="dial-arc"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center pt-2 text-center">
        <span className="text-[12px] font-medium text-slateink">
          {over ? "超出今日预算" : "今日还可摄入"}
        </span>
        <div
          className="mt-0.5 font-mono text-[33px] font-bold leading-none tracking-tight"
          style={{ color: over ? "var(--lamp-danger)" : "var(--ink-primary)" }}
        >
          <OdometerNumber value={remaining} />
        </div>
        <span className="mt-1.5 font-mono text-[12px] text-slateink tabular-nums">
          {Math.round(consumed)} / {safeTarget} kcal
        </span>
      </div>
    </div>
  );
}
