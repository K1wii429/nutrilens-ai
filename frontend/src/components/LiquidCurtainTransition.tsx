/**
 * 登录 -> 主工作台的「液态玻璃幕帘上滑揭幕」过渡层。
 * 半透明磨砂玻璃幕帘携柔和棱镜光带自下而上轻盈扫过，时长 860ms 后自动卸载。
 */
export function LiquidCurtainTransition({ active }: { active: boolean }) {
  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <div
        className="liquid-curtain-wave absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.0) 0%, rgba(255, 245, 232, 0.86) 14%, rgba(235, 250, 242, 0.92) 52%, rgba(226, 246, 244, 0.88) 86%, rgba(255,255,255,0.0) 100%)",
          backdropFilter: "blur(28px) saturate(165%)",
          WebkitBackdropFilter: "blur(28px) saturate(165%)",
          borderTop: "2px solid rgba(255, 255, 255, 0.92)",
          boxShadow:
            "0 -24px 60px rgba(232, 92, 36, 0.16), 0 24px 60px rgba(21, 128, 89, 0.14)",
        }}
      >
        <div
          className="absolute inset-x-0 top-0 h-24 opacity-60"
          style={{
            background:
              "linear-gradient(90deg, rgba(118,227,110,0.28) 0%, rgba(255,161,74,0.34) 50%, rgba(66,214,195,0.30) 100%)",
          }}
        />
      </div>
    </div>
  );
}
