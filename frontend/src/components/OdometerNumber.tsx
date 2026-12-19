/**
 * 机械滚轮数字计数器（借鉴 DawnUI Odometer 物理概念，纯 GPU translateY 滚动）。
 */
export function OdometerNumber({
  value,
  decimals = 0,
  className = "",
}: {
  value: number;
  decimals?: number;
  className?: string;
}) {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = decimals > 0 ? safe.toFixed(decimals) : String(Math.round(safe));
  const chars = formatted.split("");

  return (
    <span
      className={`inline-flex items-baseline tabular-nums ${className}`}
      aria-label={formatted}
    >
      {chars.map((ch, idx) => {
        if (ch >= "0" && ch <= "9") {
          const digit = Number(ch);
          return (
            <span key={`${chars.length - idx}`} className="odometer-col" aria-hidden="true">
              <span
                className="odometer-reel"
                style={{ transform: `translateY(-${digit * 1.15}em)` }}
              >
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <span key={d} className="block h-[1.15em] text-center">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={`sym-${idx}`} className="inline-block" aria-hidden="true">
            {ch}
          </span>
        );
      })}
    </span>
  );
}
