import { useRef, useState } from "react";
import { LogOut, type LucideIcon } from "lucide-react";

export interface NavItemDef<T extends string> {
  key: T;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

function BrandBotanicalAperture() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="22"
        height="22"
        rx="7"
        fill="url(#nlBrandBg)"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.2"
      />
      <circle cx="13" cy="13" r="5.2" stroke="#ffffff" strokeWidth="1.8" />
      <circle cx="13" cy="13" r="2" fill="#ffe184" />
      <path d="M13 5.2V7.2M13 18.8V20.8M5.2 13H7.2M18.8 13H20.8" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
      <defs>
        <linearGradient id="nlBrandBg" x1="2" y1="2" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1b9468" />
          <stop offset="1" stopColor="#e86428" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/**
 * DawnUI 磁吸果冻导航轨（借鉴 Magnetic Dock 邻近吸引与液态滑块物理）：
 * - 激活项由独立液态玻璃滑块顺滑垂直滑入定位；
 * - 指针靠近导航图标时产生柔和磁吸抬升与微缩放；
 * - 全程纯 transform 硬件加速，兼容键盘聚焦与减少动态效果。
 */
export function MagneticNavRail<T extends string>({
  items,
  activeKey,
  userNickname,
  onSelect,
  onLogout,
}: {
  items: Array<NavItemDef<T>>;
  activeKey: T;
  userNickname: string;
  onSelect: (key: T) => void;
  onLogout: () => void;
}) {
  const navRef = useRef<HTMLDivElement>(null);
  const [pointerY, setPointerY] = useState<number | null>(null);
  const activeIndex = Math.max(
    0,
    items.findIndex((x) => x.key === activeKey)
  );

  // 每个按钮高度 56px + 间距 6px = 62px 步距
  const ITEM_STRIDE = 62;

  return (
    <aside className="hidden lg:flex lg:w-[88px] lg:shrink-0 lg:flex-col lg:justify-between border-r prism-rail-glass sticky top-0 h-screen py-5 z-20">
      <div className="flex flex-col items-center gap-7">
        <button
          type="button"
          onClick={() => onSelect(items[0].key)}
          className="tactile-btn flex flex-col items-center gap-1.5 text-carbon"
          title="食光镜 NutriLens"
        >
          <BrandBotanicalAperture />
          <span className="text-[12px] font-bold tracking-tight">食光镜</span>
        </button>

        <nav
          ref={navRef}
          aria-label="磁吸主导航轨"
          onPointerMove={(e) => {
            const rect = navRef.current?.getBoundingClientRect();
            if (rect) setPointerY(e.clientY - rect.top);
          }}
          onPointerLeave={() => setPointerY(null)}
          className="relative w-full px-2.5"
        >
          {/* 滑动液态棱光指示胶囊 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 right-2.5 top-0 h-[56px] rounded-[14px] border border-white/90"
            style={{
              transform: `translateY(${activeIndex * ITEM_STRIDE}px)`,
              transition: "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
              background:
                "linear-gradient(135deg, rgba(255, 240, 230, 0.92) 0%, rgba(230, 248, 239, 0.9) 100%)",
              boxShadow:
                "0 8px 18px -8px rgba(232, 92, 36, 0.35), inset 0 1px 0 rgba(255,255,255,0.95)",
            }}
          />

          <div className="relative flex flex-col gap-[6px]">
            {items.map(({ key, label, shortLabel, icon: Icon }, idx) => {
              const active = key === activeKey;
              const centerY = idx * ITEM_STRIDE + 28;
              const dist = pointerY === null ? 999 : Math.abs(pointerY - centerY);
              const pull = dist < 78 ? Math.cos((dist / 78) * (Math.PI / 2)) : 0;
              const scale = 1 + pull * 0.1;
              const shiftX = pull * 2.5;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelect(key)}
                  title={label}
                  style={{
                    transform: `translateX(${shiftX.toFixed(2)}px) scale(${scale.toFixed(3)})`,
                    transition:
                      "transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 150ms ease-out",
                  }}
                  className={`relative z-10 flex h-[56px] w-full flex-col items-center justify-center gap-1 rounded-[14px] text-[12px] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-signal ${
                    active ? "text-signal" : "text-slateink hover:text-carbon"
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.1 : 1.85} />
                  <span>{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <div className="flex flex-col items-center gap-3 px-2">
        <div
          title={userNickname}
          className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-white/85 bg-botanical-soft font-semibold text-[14px] text-botanical shadow-sm"
        >
          {userNickname.slice(0, 1)}
        </div>
        <button
          type="button"
          onClick={onLogout}
          title="退出登录"
          aria-label="退出登录"
          className="tactile-btn flex h-9 w-9 items-center justify-center rounded-[10px] text-slateink hover:bg-lamp-danger-bg hover:text-lamp-danger"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
