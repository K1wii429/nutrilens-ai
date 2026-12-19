import { FormEvent, useState } from "react";
import { ArrowRight, Crosshair, Database, ShieldCheck } from "lucide-react";
import { api, setStoredToken } from "../lib/api";
import type { UserPublic } from "../types/api";

function SunlitApertureLogo() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="22"
        height="22"
        rx="7"
        fill="url(#authLogoGrad)"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.2"
      />
      <circle cx="13" cy="13" r="5" stroke="#ffffff" strokeWidth="1.8" />
      <circle cx="13" cy="13" r="2" fill="#ffe184" />
      <path d="M13 5.2V7.2M13 18.8V20.8M5.2 13H7.2M18.8 13H20.8" stroke="#ffffff" strokeWidth="1.4" strokeLinecap="round" />
      <defs>
        <linearGradient id="authLogoGrad" x1="2" y1="2" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1b9468" />
          <stop offset="1" stopColor="#e86428" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function AuthView({
  exiting = false,
  onAuthenticated,
}: {
  exiting?: boolean;
  onAuthenticated: (user: UserPublic) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("demo_fit");
  const [password, setPassword] = useState("demo123456");
  const [nickname, setNickname] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "login"
          ? await api.login(username.trim(), password)
          : await api.register(username.trim(), password, nickname.trim() || username.trim());
      setStoredToken(res.access_token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "账号认证失败，请核对用户名和密码后重试");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(user: string) {
    setMode("login");
    setUsername(user);
    setPassword("demo123456");
    setError(null);
  }

  return (
    <div
      className={`relative z-10 min-h-screen px-4 py-8 sm:px-6 flex items-center justify-center ${
        exiting ? "auth-exiting" : ""
      }`}
    >
      <div className="w-full max-w-[1040px] grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 左侧：OJO 编辑级晨光果蔬棱镜主视觉 */}
        <section className="lg:col-span-7 relative min-h-[440px] lg:min-h-[600px] overflow-hidden rounded-[22px] border border-white/85 shadow-[0_20px_50px_-18px_rgba(21,64,46,0.22)]">
          <img
            src="/images/auth-citrus-prism.jpg"
            alt="晨光透过玻璃花房洒在血橙、柠檬、牛油果、迷迭香与透明棱镜上的静物摄影"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />

          {/* 顶部轻盈玻璃品牌栏 */}
          <div className="relative z-10 flex items-center justify-between p-5 sm:p-6">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-white/80 bg-white/75 px-3.5 py-2 backdrop-blur-md shadow-sm">
              <SunlitApertureLogo />
              <span className="text-[16px] font-bold tracking-tight text-carbon">
                食光镜 NutriLens
              </span>
            </div>
            <span className="rounded-full border border-white/75 bg-white/70 px-3 py-1 font-mono text-[11px] font-semibold text-carbon backdrop-blur-md">
              GB 2760 · MULTIMODAL
            </span>
          </div>

          {/* 底部悬浮磨砂棱光宣言卡（高可读暗字，不破坏中央果蔬与棱镜焦散） */}
          <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6 z-10 rounded-[18px] border border-white/90 bg-white/86 p-5 sm:p-6 backdrop-blur-xl shadow-[0_12px_32px_-12px_rgba(21,58,42,0.18)]">
            <h1 className="text-[26px] sm:text-[32px] font-bold leading-[1.18] tracking-tight text-carbon">
              拍下餐桌与配料，折光看清每一口生机与风险
            </h1>
            <p className="mt-2.5 text-[14px] leading-relaxed text-carbon/80">
              支持多图聚餐自动按人数折算、GB 2760 添加剂混合检索溯源与确定性热量换算，让日常饮食管理像晨光一样清晰自然。
            </p>

            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-carbon/10 pt-3.5">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-carbon">
                <Crosshair className="h-4 w-4 text-signal shrink-0" />
                <span>多图多人折算</span>
              </div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-carbon">
                <Database className="h-4 w-4 text-botanical shrink-0" />
                <span>国标混合 RAG</span>
              </div>
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-carbon">
                <ShieldCheck className="h-4 w-4 text-dew shrink-0" />
                <span>红线硬核校验</span>
              </div>
            </div>
          </div>
        </section>

        {/* 右侧：晨光磨砂棱光登录面板 */}
        <section className="lg:col-span-5 instrument-panel p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="mb-5">
              <h2 className="text-[22px] font-bold tracking-tight text-carbon">
                {mode === "login" ? "欢迎回到食光镜" : "创建你的健康档案"}
              </h2>
              <p className="mt-1 text-[14px] text-slateink">
                {mode === "login"
                  ? "登录后立即进入光学扫描台与今日实时营养小票"
                  : "注册后自动按身体参数生成每日热量与过敏原红线"}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="账号认证方式"
              className="grid grid-cols-2 rounded-[12px] border border-white/80 bg-well/70 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`tactile-btn rounded-[9px] py-2 text-[14px] font-semibold ${
                  mode === "login"
                    ? "bg-deck text-carbon shadow-sm"
                    : "text-slateink hover:text-carbon"
                }`}
              >
                账号登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  setMode("register");
                  setUsername("");
                  setPassword("");
                  setError(null);
                }}
                className={`tactile-btn rounded-[9px] py-2 text-[14px] font-semibold ${
                  mode === "register"
                    ? "bg-deck text-carbon shadow-sm"
                    : "text-slateink hover:text-carbon"
                }`}
              >
                注册新账号
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="auth-username" className="block text-[13px] font-semibold text-carbon">
                  用户名
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="字母、数字或下划线（如 demo_fit）"
                  className="tactile-input mt-1.5 w-full rounded-[11px] border border-hairline bg-white/75 px-3.5 py-2.5 text-[14px] text-carbon outline-none focus:border-botanical focus:bg-white"
                />
              </div>

              {mode === "register" && (
                <div>
                  <label htmlFor="auth-nickname" className="block text-[13px] font-semibold text-carbon">
                    显示昵称
                  </label>
                  <input
                    id="auth-nickname"
                    type="text"
                    required
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="例如：林清禾"
                    className="tactile-input mt-1.5 w-full rounded-[11px] border border-hairline bg-white/75 px-3.5 py-2.5 text-[14px] text-carbon outline-none focus:border-botanical focus:bg-white"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-password" className="block text-[13px] font-semibold text-carbon">
                  密码
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位字符"
                  className="tactile-input mt-1.5 w-full rounded-[11px] border border-hairline bg-white/75 px-3.5 py-2.5 text-[14px] text-carbon outline-none focus:border-botanical focus:bg-white"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-[10px] border border-lamp-danger/25 bg-lamp-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-lamp-danger"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="tactile-btn prism-cta w-full inline-flex items-center justify-center gap-2 rounded-[12px] px-4 py-3 text-[15px] font-semibold text-white disabled:opacity-55"
              >
                {loading ? "正在开启工作台..." : mode === "login" ? "进入食光镜工作台" : "创建账号并进入"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          <div className="mt-6 border-t border-hairline pt-5">
            <div className="flex items-center justify-between text-[12px] text-slateink">
              <span className="font-semibold text-carbon">预置演示账号（一键填入）</span>
              <span className="font-mono">demo123456</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => fillDemo("demo_fit")}
                className="tactile-btn rounded-[12px] border border-white/85 bg-botanical-soft/75 px-3 py-2.5 text-left hover:border-botanical hover:bg-botanical-soft"
              >
                <div className="text-[13px] font-semibold text-carbon">减脂演示号</div>
                <div className="mt-0.5 text-[12px] text-botanical">乳糖 · 花生红线</div>
              </button>
              <button
                type="button"
                onClick={() => fillDemo("demo_sugar")}
                className="tactile-btn rounded-[12px] border border-white/85 bg-signal-soft/80 px-3 py-2.5 text-left hover:border-signal hover:bg-signal-soft"
              >
                <div className="text-[13px] font-semibold text-carbon">控糖演示号</div>
                <div className="mt-0.5 text-[12px] text-signal">海鲜 · 控咖啡因</div>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
