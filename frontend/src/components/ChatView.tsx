import { FormEvent, useEffect, useRef, useState } from "react";
import { Loader2, Send, Terminal, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import type { ChatMessage, CitationItem, TodayDashboard } from "../types/api";
import { CitationsAccordion } from "./CitationsAccordion";

const QUICK_PROMPTS = [
  "结合我今日剩余热量预算，晚餐在学校食堂或外卖怎么点最稳妥？",
  "晚上聚餐吃火锅，按我的健康目标和过敏原应该怎么选锅底与食材？",
  "下午嘴馋想吃零食，推荐 3 款高蛋白且避开我过敏原的低卡替代品。",
];

export function ChatView({
  dashboard,
  prefillPrompt,
  activeScanId,
  onConsumePrefill,
}: {
  dashboard: TodayDashboard | null;
  prefillPrompt: string | null;
  activeScanId: number | null;
  onConsumePrefill: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void api
      .getChatHistory()
      .then((rows) => setMessages(rows))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      onConsumePrefill();
    }
  }, [prefillPrompt, onConsumePrefill]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function sendQuestion(text: string) {
    const clean = text.trim();
    if (!clean || streaming) return;

    setError(null);
    setInput("");
    setStreaming(true);

    let activeCitations: CitationItem[] = [];
    setMessages((prev) => [
      ...prev,
      { role: "user", content: clean },
      { role: "assistant", content: "", citations: [] },
    ]);

    await api.streamChat(clean, activeScanId, {
      onCitations: (cits) => {
        activeCitations = cits;
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = { ...last, citations: activeCitations };
          }
          return copy;
        });
      },
      onDelta: (chunk) => {
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant") {
            copy[copy.length - 1] = {
              ...last,
              content: last.content + chunk,
              citations: activeCitations,
            };
          }
          return copy;
        });
      },
      onDone: () => setStreaming(false),
      onError: (msg) => {
        setError(msg);
        setStreaming(false);
        setMessages((prev) => {
          const copy = [...prev];
          const last = copy[copy.length - 1];
          if (last && last.role === "assistant" && !last.content) {
            copy.pop();
          }
          return copy;
        });
      },
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  async function handleClear() {
    if (streaming) return;
    await api.clearChatHistory();
    setMessages([]);
  }

  return (
    <section className="instrument-panel flex flex-col min-h-[640px] max-h-[calc(100vh-116px)] overflow-hidden">
      {/* 顶部实时上下文注入状态栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
        <div>
          <h1 className="text-[19px] font-bold tracking-tight text-carbon">
            注册营养师流式终端
          </h1>
          <p className="mt-0.5 font-mono text-[12px] text-slateink tabular-nums">
            {dashboard
              ? `CONTEXT LOCKED · 已吃 ${Math.round(dashboard.consumed.calories_kcal)} kcal · 剩余 ${Math.round(
                  dashboard.remaining_calories
                )} kcal${
                  dashboard.profile.allergens.length
                    ? ` · 屏蔽 ${dashboard.profile.allergens.join(" / ")}`
                    : ""
                }`
              : "已关联个人档案、今日余量与最新扫描上下文"}
          </p>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            disabled={streaming}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-[6px] border border-hairline px-3 py-1.5 text-[13px] font-medium text-slateink hover:border-lamp-danger hover:text-lamp-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
            清空会话
          </button>
        )}
      </div>

      {/* 流式消息区 */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
        {messages.length === 0 && (
          <div className="mx-auto max-w-xl py-8 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[6px] border border-hairline bg-chassis text-carbon">
              <Terminal className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-[18px] font-bold text-carbon">
              基于你的真实热量缺口直接发问
            </h2>
            <p className="mt-1.5 text-[14px] text-slateink">
              每次提问自动检索中国膳食指南与 GB 2760 知识库，并通过 SSE 实时流式输出可执行搭配方案。
            </p>
            <div className="mt-6 grid grid-cols-1 gap-2 text-left">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendQuestion(q)}
                  className="tactile-btn rounded-[6px] border border-hairline bg-chassis/60 px-4 py-3 text-[14px] font-medium text-carbon hover:border-carbon hover:bg-deck"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => (
          <div
            key={m.id ?? idx}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[88%] rounded-[14px] px-4 py-3 text-[14px] leading-relaxed ${
                m.role === "user"
                  ? "bg-botanical text-white shadow-sm"
                  : "border border-white/85 bg-white/75 text-carbon space-y-3"
              }`}
            >
              <div className="whitespace-pre-wrap break-words">
                {m.content ||
                  (streaming && idx === messages.length - 1
                    ? "正在检索本地膳食指南并流式生成建议..."
                    : "")}
              </div>
              {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                <CitationsAccordion citations={m.citations} />
              )}
            </div>
          </div>
        ))}

        {error && (
          <div
            role="alert"
            className="rounded-[6px] border border-lamp-danger/25 bg-lamp-danger-bg px-4 py-3 text-[13px] font-medium text-lamp-danger"
          >
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* 底部输入栏 */}
      <form onSubmit={handleSubmit} className="border-t border-hairline bg-deck px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={streaming}
            placeholder="输入你的饮食问题，例如：今晚去吃日料或轻食怎么点不超标？"
            className="tactile-input flex-1 rounded-[6px] border border-hairline bg-chassis/50 px-3.5 py-2.5 text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck disabled:opacity-55"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="tactile-btn prism-cta inline-flex items-center gap-2 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white disabled:opacity-45"
          >
            {streaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            发送
          </button>
        </div>
      </form>
    </section>
  );
}
