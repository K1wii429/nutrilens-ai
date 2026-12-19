import { Camera, MessageSquare, ScanBarcode, Trash2, Utensils } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  MealSlot,
  ScanHistoryItem,
  TodayDashboard,
  TrendPoint,
} from "../types/api";
import { CalorieDial } from "./CalorieDial";
import { OdometerNumber } from "./OdometerNumber";
import { SignalLamp } from "./SignalLamp";

const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: "早餐",
  lunch: "午餐",
  dinner: "晚餐",
  snack: "加餐",
};

const GOAL_LABELS: Record<string, string> = {
  fat_loss: "减脂塑形",
  muscle_gain: "增肌高蛋白",
  sugar_control: "控糖低GI",
  balanced: "日常均衡",
};

function MacroProgressRow({
  label,
  current,
  target,
  color,
}: {
  label: string;
  current: number;
  target: number;
  color: string;
}) {
  const ratio = Math.min(1, current / Math.max(target, 1));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="font-semibold text-carbon">{label}</span>
        <span className="font-mono text-[12px] text-slateink tabular-nums">
          <strong className="text-carbon">{Math.round(current)}</strong> / {target} g
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-[2px] bg-well">
        <div
          className="scale-bar h-full w-full rounded-[2px]"
          style={{ transform: `scaleX(${ratio})`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function DashboardView({
  dashboard,
  trend,
  scanHistory,
  loading,
  onDeleteLog,
  onGoScanner,
  onInspectScan,
  onAskNutritionist,
}: {
  dashboard: TodayDashboard | null;
  trend: TrendPoint[];
  scanHistory: ScanHistoryItem[];
  loading: boolean;
  onDeleteLog: (logId: number) => void;
  onGoScanner: (mode: "meal" | "label") => void;
  onInspectScan: (scan: ScanHistoryItem) => void;
  onAskNutritionist: (prompt?: string, scanId?: number) => void;
}) {
  if (loading || !dashboard) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-5 instrument-panel h-80" />
        <div className="lg:col-span-7 instrument-panel h-80" />
        <div className="lg:col-span-7 instrument-panel h-64" />
        <div className="lg:col-span-5 instrument-panel h-64" />
      </div>
    );
  }

  const { profile, consumed, logs, slot_breakdown } = dashboard;
  const avg7d =
    trend.length > 0
      ? Math.round(trend.reduce((acc, p) => acc + p.calories, 0) / trend.length)
      : 0;

  return (
    <div className="space-y-5">
      {/* 顶部双联精密仪表盘：今日刻度总览 + 近 7 天热量标尺图 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 instrument-panel p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 border-b border-hairline pb-4">
            <div>
              <h1 className="text-[20px] font-bold tracking-tight text-carbon">今日营养总览</h1>
              <p className="mt-0.5 font-mono text-[12px] text-slateink">
                {dashboard.date} · {GOAL_LABELS[profile.goal] || profile.goal}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGoScanner("meal")}
              className="tactile-btn prism-cta shrink-0 inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold text-white"
            >
              <Camera className="h-3.5 w-3.5" />
              去拍照记录
            </button>
          </div>

          <div className="mt-4">
            <CalorieDial consumed={consumed.calories_kcal} target={profile.target_calories} />
          </div>

          <div className="mt-3 space-y-3">
            <MacroProgressRow
              label="蛋白质 PRO"
              current={consumed.protein_g}
              target={profile.target_protein_g}
              color="var(--macro-protein)"
            />
            <MacroProgressRow
              label="碳水化合物 CARB"
              current={consumed.carbs_g}
              target={profile.target_carbs_g}
              color="var(--macro-carbs)"
            />
            <MacroProgressRow
              label="脂肪 FAT"
              current={consumed.fat_g}
              target={profile.target_fat_g}
              color="var(--macro-fat)"
            />
          </div>

          <div className="mt-5 grid grid-cols-4 gap-2 border-t border-hairline pt-4 font-mono">
            {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((slot) => (
              <div key={slot} className="rounded-[4px] border border-hairline bg-chassis/70 px-2 py-2 text-center">
                <div className="text-[11px] text-slateink">{SLOT_LABELS[slot]}</div>
                <div className="mt-0.5 text-[15px] font-bold text-carbon tabular-nums">
                  {Math.round(slot_breakdown[slot] || 0)}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 近 7 天热量趋势刻度柱图 */}
        <section className="lg:col-span-7 instrument-panel p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
            <div>
              <h2 className="text-[20px] font-bold tracking-tight text-carbon">近 7 天摄入标尺</h2>
              <p className="mt-0.5 font-mono text-[12px] text-slateink tabular-nums">
                红色虚线为每日目标 {profile.target_calories} kcal · 7日均摄入{" "}
                <strong className="text-carbon">{avg7d} kcal</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onGoScanner("label")}
              className="tactile-btn inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-chassis px-3 py-1.5 text-[13px] font-semibold text-carbon hover:border-carbon"
            >
              <ScanBarcode className="h-3.5 w-3.5" />
              配料表体检
            </button>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 14, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 3" stroke="#d8dce3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#545b67", fontSize: 12, fontFamily: "IBM Plex Mono, monospace" }}
                  axisLine={{ stroke: "#d6dae2" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#545b67", fontSize: 12, fontFamily: "IBM Plex Mono, monospace" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#e8eaee" }}
                  contentStyle={{
                    borderRadius: 6,
                    border: "1px solid #181b20",
                    backgroundColor: "#ffffff",
                    fontSize: 13,
                    fontFamily: "IBM Plex Mono, monospace",
                  }}
                  formatter={(value: number) => [`${Math.round(value)} kcal`, "当日摄入"]}
                />
                <ReferenceLine
                  y={profile.target_calories}
                  stroke="#e5481f"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Bar dataKey="calories" radius={[6, 6, 0, 0]} maxBarSize={36}>
                  {trend.map((entry, idx) => {
                    const isOver = entry.calories > profile.target_calories;
                    const isToday = idx === trend.length - 1;
                    return (
                      <Cell
                        key={entry.date}
                        fill={isOver ? "#d13228" : isToday ? "#e85c24" : "#158059"}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <div className="font-mono text-[13px] text-slateink tabular-nums">
              今日剩余预算{" "}
              <strong className="text-[15px] text-carbon">
                <OdometerNumber value={Math.round(dashboard.remaining_calories)} /> kcal
              </strong>
            </div>
            <button
              type="button"
              onClick={() =>
                onAskNutritionist(
                  `我近 7 天平均每天摄入 ${avg7d} kcal，今天还剩 ${Math.round(
                    dashboard.remaining_calories
                  )} kcal，请帮我复盘一下饮食结构并推荐下一餐。`
                )
              }
              className="tactile-btn inline-flex items-center gap-1.5 text-[13px] font-semibold text-signal hover:text-signal-hover"
            >
              <MessageSquare className="h-4 w-4" />
              让营养师复盘本周趋势
            </button>
          </div>
        </section>
      </div>

      {/* 下半区：今日饮食明细账本 + 光学扫描历史底片墙 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 instrument-panel p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3.5">
            <h2 className="text-[18px] font-bold tracking-tight text-carbon">今日饮食账本</h2>
            <span className="font-mono text-[12px] text-slateink tabular-nums">
              {logs.length} ENTRIES
            </span>
          </div>

          {logs.length === 0 ? (
            <div className="mt-5 rounded-[6px] border border-dashed border-hairline bg-chassis/60 px-6 py-10 text-center">
              <Utensils className="mx-auto h-6 w-6 text-slateink" />
              <p className="mt-3 text-[15px] font-semibold text-carbon">今日尚无入账餐食</p>
              <p className="mt-1 text-[13px] text-slateink">
                前往光学扫描台拍下餐食或包装配料表，确认克重后即可记入账本。
              </p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {logs.map((log) => (
                <li key={log.id} className="flex items-start gap-3.5 py-3.5">
                  {log.image_thumbnail ? (
                    <img
                      src={log.image_thumbnail}
                      alt={log.title}
                      className="h-14 w-14 rounded-[6px] border border-hairline object-cover shrink-0"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[6px] border border-hairline bg-chassis text-carbon">
                      {log.source_type === "label" ? (
                        <ScanBarcode className="h-5 w-5" />
                      ) : (
                        <Utensils className="h-5 w-5" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-[15px] font-semibold text-carbon">
                          {log.title}
                        </span>
                        <span className="font-mono text-[12px] text-slateink shrink-0">
                          [{SLOT_LABELS[log.meal_slot] || log.meal_slot}]
                        </span>
                      </div>
                      <SignalLamp compact level={log.risk_level} />
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 font-mono text-[12px] text-slateink tabular-nums">
                      <span className="font-semibold text-carbon">
                        {Math.round(log.total_calories)} kcal
                      </span>
                      <span>PRO {log.protein_g}g</span>
                      <span>CARB {log.carbs_g}g</span>
                      <span>FAT {log.fat_g}g</span>
                    </div>

                    {log.notes && (
                      <p className="mt-1 text-[13px] text-slateink line-clamp-1">{log.notes}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={`删除 ${log.title}`}
                    onClick={() => onDeleteLog(log.id)}
                    className="tactile-btn rounded-[6px] p-2 text-slateink hover:bg-lamp-danger-bg hover:text-lamp-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 instrument-panel p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-hairline pb-3.5">
            <h2 className="text-[18px] font-bold tracking-tight text-carbon">扫描底片档案</h2>
            <span className="font-mono text-[12px] text-slateink tabular-nums">
              {scanHistory.length} RECORDS
            </span>
          </div>

          {scanHistory.length === 0 ? (
            <div className="mt-5 rounded-[6px] border border-dashed border-hairline bg-chassis/60 px-6 py-10 text-center">
              <Camera className="mx-auto h-6 w-6 text-slateink" />
              <p className="mt-3 text-[15px] font-semibold text-carbon">暂无历史扫描档案</p>
              <p className="mt-1 text-[13px] text-slateink">
                每次视觉识别与国标 RAG 溯源均自动归档，点击可随时调回光学台复查。
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {scanHistory.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onInspectScan(item)}
                    className="tactile-btn flex w-full items-center gap-3 rounded-[6px] border border-hairline bg-chassis/50 p-2.5 text-left hover:border-carbon hover:bg-deck"
                  >
                    {item.image_thumbnail ? (
                      <img
                        src={item.image_thumbnail}
                        alt={item.title}
                        className="h-12 w-12 rounded-[4px] border border-hairline object-cover shrink-0"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[4px] border border-hairline bg-deck text-carbon">
                        {item.scan_type === "label" ? (
                          <ScanBarcode className="h-4 w-4" />
                        ) : (
                          <Utensils className="h-4 w-4" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-semibold text-carbon">
                        {item.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slateink">
                        {item.scan_type === "meal" ? "MEAL" : "LABEL"} ·{" "}
                        {new Date(item.created_at).toLocaleString("zh-CN", {
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </div>
                    <SignalLamp compact level={item.risk_level} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
