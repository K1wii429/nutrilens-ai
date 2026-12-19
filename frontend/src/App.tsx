import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Crosshair,
  LogOut,
  MessageSquare,
  SlidersHorizontal,
} from "lucide-react";
import { api, getStoredToken, setStoredToken } from "./lib/api";
import type {
  HealthProfile,
  HealthStatus,
  ScanHistoryItem,
  TodayDashboard,
  TrendPoint,
  UserPublic,
} from "./types/api";
import { AuthView } from "./components/AuthView";
import { ChatView } from "./components/ChatView";
import { DashboardView } from "./components/DashboardView";
import { LiquidCurtainTransition } from "./components/LiquidCurtainTransition";
import { MagneticNavRail, type NavItemDef } from "./components/MagneticNavRail";
import { PrismaticBackdrop } from "./components/PrismaticBackdrop";
import { ProfileView } from "./components/ProfileView";
import { ScannerView } from "./components/ScannerView";
import { ThermalReceiptRail } from "./components/ThermalReceiptRail";

type TabKey = "scanner" | "trends" | "chat" | "profile";

const NAV_ITEMS: Array<NavItemDef<TabKey>> = [
  { key: "scanner", label: "光学扫描台", shortLabel: "扫描", icon: Crosshair },
  { key: "trends", label: "趋势与账本", shortLabel: "趋势", icon: Activity },
  { key: "chat", label: "营养师终端", shortLabel: "对话", icon: MessageSquare },
  { key: "profile", label: "档案与校准", shortLabel: "档案", icon: SlidersHorizontal },
];

function MobileBrandMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="22" height="22" rx="7" fill="url(#mbLogoGrad)" />
      <circle cx="13" cy="13" r="5" stroke="#ffffff" strokeWidth="1.8" />
      <circle cx="13" cy="13" r="2" fill="#ffe184" />
      <defs>
        <linearGradient id="mbLogoGrad" x1="2" y1="2" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1b9468" />
          <stop offset="1" stopColor="#e86428" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserPublic | null>(null);
  const [authExiting, setAuthExiting] = useState(false);
  const [curtainActive, setCurtainActive] = useState(false);
  const [justEntered, setJustEntered] = useState(false);
  const transitionTimers = useRef<number[]>([]);

  const [activeTab, setActiveTab] = useState<TabKey>("scanner");
  const [dashboard, setDashboard] = useState<TodayDashboard | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [healthStatus, setHealthStatus] = useState<HealthStatus | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [scannerMode, setScannerMode] = useState<"meal" | "label">("meal");
  const [inspectedScan, setInspectedScan] = useState<ScanHistoryItem | null>(null);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [activeScanId, setActiveScanId] = useState<number | null>(null);

  const refreshWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dash, tr, hist, hlth] = await Promise.all([
        api.getTodayDashboard(),
        api.getTrend(7),
        api.listScanHistory(16),
        api.health(),
      ]);
      setDashboard(dash);
      setTrend(tr);
      setScanHistory(hist);
      setHealthStatus(hlth);
    } catch {
      // ignore transient errors; 401 handled in api helper
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    async function bootstrap() {
      const token = getStoredToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const me = await api.me();
        setUser(me);
      } catch {
        setStoredToken(null);
      } finally {
        setBooting(false);
      }
    }
    void bootstrap();
    return () => {
      transitionTimers.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  useEffect(() => {
    if (user) {
      void refreshWorkspace();
    }
  }, [user, refreshWorkspace]);

  function handleAuthenticatedWithCurtain(authedUser: UserPublic) {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setUser(authedUser);
      return;
    }

    // 1. 触发登录卡轻盈上浮融散 + 液态玻璃幕帘自下而上揭幕
    setAuthExiting(true);
    setCurtainActive(true);
    // 后台提前预拉取数据，幕帘揭开瞬间直接呈现完整实时数字
    void refreshWorkspace();

    const t1 = window.setTimeout(() => {
      setUser(authedUser);
      setAuthExiting(false);
      setJustEntered(true);
    }, 340);

    const t2 = window.setTimeout(() => {
      setCurtainActive(false);
    }, 880);

    const t3 = window.setTimeout(() => {
      setJustEntered(false);
    }, 1150);

    transitionTimers.current.push(t1, t2, t3);
  }

  function handleLogout() {
    setStoredToken(null);
    setUser(null);
    setDashboard(null);
    setTrend([]);
    setScanHistory([]);
    setActiveTab("scanner");
  }

  async function handleDeleteLog(logId: number) {
    await api.deleteMealLog(logId);
    await refreshWorkspace();
  }

  function handleProfileUpdated(nextProfile: HealthProfile) {
    setDashboard((prev) =>
      prev
        ? {
            ...prev,
            profile: nextProfile,
            remaining_calories:
              Math.round((nextProfile.target_calories - prev.consumed.calories_kcal) * 10) / 10,
          }
        : prev
    );
    void refreshWorkspace();
  }

  const showRightReceiptRail = activeTab === "scanner" || activeTab === "chat";

  return (
    <div className="relative min-h-screen">
      {/* 全站底层 WebGL 晨光果园棱光玻璃流体背景 */}
      <PrismaticBackdrop />
      {/* 登录 -> 工作台 液态玻璃幕帘上滑揭幕过渡层 */}
      <LiquidCurtainTransition active={curtainActive} />

      {booting ? (
        <div className="relative z-10 min-h-screen flex items-center justify-center font-mono text-[14px] text-slateink">
          正在唤醒食光镜棱光工作台...
        </div>
      ) : !user ? (
        <AuthView exiting={authExiting} onAuthenticated={handleAuthenticatedWithCurtain} />
      ) : (
        <div className="relative z-10 min-h-screen flex flex-col lg:flex-row">
          {/* 桌面端左侧 DawnUI Magnetic Dock 磁吸棱光导航轨 */}
          <MagneticNavRail
            items={NAV_ITEMS}
            activeKey={activeTab}
            userNickname={user.nickname}
            onSelect={setActiveTab}
            onLogout={handleLogout}
          />

          {/* 移动端顶部磨砂玻璃导航栏 */}
          <header className="lg:hidden sticky top-0 z-30 border-b border-white/75 bg-white/80 backdrop-blur-xl">
            <div className="flex h-14 items-center justify-between px-4">
              <div className="flex items-center gap-2 text-carbon">
                <MobileBrandMark />
                <span className="text-[17px] font-bold tracking-tight">食光镜</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="max-w-[140px] truncate text-[13px] font-medium text-slateink">
                  {user.nickname}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="tactile-btn inline-flex items-center gap-1 rounded-[10px] border border-hairline bg-white/80 px-2.5 py-1 text-[13px] font-medium text-carbon"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出
                </button>
              </div>
            </div>
            <nav
              aria-label="移动端主导航"
              className="grid grid-cols-4 gap-1 border-t border-white/70 bg-well/45 p-1.5"
            >
              {NAV_ITEMS.map(({ key, shortLabel, icon: Icon }) => {
                const active = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveTab(key)}
                    className={`tactile-btn flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[13px] font-semibold ${
                      active ? "bg-white text-signal shadow-sm" : "text-slateink"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{shortLabel}</span>
                  </button>
                );
              })}
            </nav>
          </header>

          {/* 右侧主舞台 */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* 桌面端磨砂玻璃顶部遥测栏 */}
            <div
              className={`hidden lg:flex h-14 items-center justify-between border-b border-white/75 bg-white/65 px-6 backdrop-blur-xl text-[13px] ${
                justEntered ? "workspace-enter" : ""
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="text-[15px] font-bold text-carbon">
                  {NAV_ITEMS.find((n) => n.key === activeTab)?.label}
                </span>
                <span className="h-3.5 w-[1px] bg-hairline" />
                <span className="truncate font-mono text-[12px] text-slateink">
                  {healthStatus
                    ? `${healthStatus.vision_model || healthStatus.model} · RAG ${healthStatus.rag.total_documents} 条国标库`
                    : "连接引擎中..."}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[13px] font-semibold text-carbon">{user.nickname}</span>
                {dashboard?.profile.allergens.length ? (
                  <span className="rounded-full border border-lamp-danger/20 bg-lamp-danger-bg/90 px-3 py-0.5 text-[12px] font-semibold text-lamp-danger">
                    过敏红线：{dashboard.profile.allergens.join(" · ")}
                  </span>
                ) : null}
              </div>
            </div>

            {healthStatus && !healthStatus.llm_configured && (
              <div className="border-b border-lamp-warn/20 bg-lamp-warn-bg/90 px-4 py-2 text-center text-[13px] font-medium text-lamp-warn backdrop-blur">
                提示：尚未在 backend/.env 配置 LLM_API_KEY，配置并重启后端后即可开启拍照识别与流式对话。
              </div>
            )}

            <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
              <div
                className={
                  showRightReceiptRail
                    ? "grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
                    : "block"
                }
              >
                <div
                  className={`${showRightReceiptRail ? "xl:col-span-8 min-w-0" : "min-w-0"} ${
                    justEntered ? "workspace-enter-delay-1" : ""
                  }`}
                >
                  {activeTab === "scanner" && (
                    <ScannerView
                      initialMode={scannerMode}
                      inspectedScan={inspectedScan}
                      onClearInspected={() => setInspectedScan(null)}
                      onLoggedSuccess={() => void refreshWorkspace()}
                      onAskAboutScan={(prompt, scanId) => {
                        setChatPrefill(prompt);
                        setActiveScanId(scanId);
                        setActiveTab("chat");
                      }}
                    />
                  )}

                  {activeTab === "trends" && (
                    <DashboardView
                      dashboard={dashboard}
                      trend={trend}
                      scanHistory={scanHistory}
                      loading={loadingData && !dashboard}
                      onDeleteLog={handleDeleteLog}
                      onGoScanner={(m) => {
                        setScannerMode(m);
                        setActiveTab("scanner");
                      }}
                      onInspectScan={(scan) => {
                        setInspectedScan(scan);
                        setActiveTab("scanner");
                      }}
                      onAskNutritionist={(prompt, scanId) => {
                        if (prompt) setChatPrefill(prompt);
                        if (scanId) setActiveScanId(scanId);
                        setActiveTab("chat");
                      }}
                    />
                  )}

                  {activeTab === "chat" && (
                    <ChatView
                      dashboard={dashboard}
                      prefillPrompt={chatPrefill}
                      activeScanId={activeScanId}
                      onConsumePrefill={() => setChatPrefill(null)}
                    />
                  )}

                  {activeTab === "profile" && dashboard && (
                    <ProfileView
                      profile={dashboard.profile}
                      healthStatus={healthStatus}
                      onProfileUpdated={handleProfileUpdated}
                    />
                  )}
                </div>

                {showRightReceiptRail && (
                  <div
                    className={`xl:col-span-4 min-w-0 xl:sticky xl:top-6 ${
                      justEntered ? "workspace-enter-delay-2" : ""
                    }`}
                  >
                    <ThermalReceiptRail
                      dashboard={dashboard}
                      onDeleteLog={handleDeleteLog}
                      onAskNutritionist={(prompt) => {
                        if (prompt) setChatPrefill(prompt);
                        setActiveTab("chat");
                      }}
                    />
                  </div>
                )}
              </div>
            </main>
          </div>
        </div>
      )}
    </div>
  );
}
