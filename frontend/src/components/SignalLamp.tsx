import type { RiskLevel } from "../types/api";

const LAMP_META: Record<
  RiskLevel,
  { label: string; code: string; color: string; bg: string; dot: string }
> = {
  green: {
    label: "安全推荐",
    code: "PASS",
    color: "var(--lamp-safe)",
    bg: "var(--lamp-safe-bg)",
    dot: "#0e8057",
  },
  yellow: {
    label: "适量注意",
    code: "WARN",
    color: "var(--lamp-warn)",
    bg: "var(--lamp-warn-bg)",
    dot: "#b56c0a",
  },
  red: {
    label: "红线警惕",
    code: "ALERT",
    color: "var(--lamp-danger)",
    bg: "var(--lamp-danger-bg)",
    dot: "#cf2e23",
  },
};

/** 精密光学食安状态信号灯 */
export function SignalLamp({
  level,
  labelOverride,
  compact = false,
}: {
  level: RiskLevel;
  labelOverride?: string;
  compact?: boolean;
}) {
  const meta = LAMP_META[level] || LAMP_META.green;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[4px] border font-medium whitespace-nowrap ${
        compact ? "px-2 py-0.5 text-[12px]" : "px-2.5 py-1 text-[13px]"
      }`}
      style={{
        color: meta.color,
        backgroundColor: meta.bg,
        borderColor: "rgba(17, 19, 23, 0.08)",
      }}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: meta.dot }}
        aria-hidden="true"
      />
      <span>{labelOverride || meta.label}</span>
    </span>
  );
}
