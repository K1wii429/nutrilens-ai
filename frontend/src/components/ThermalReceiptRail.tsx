import { MessageSquare, Trash2 } from "lucide-react";
import type { MealSlot, TodayDashboard } from "../types/api";
import { CalorieDial } from "./CalorieDial";
import { OdometerNumber } from "./OdometerNumber";

const SLOT_TEXT: Record<MealSlot, string> = {
  breakfast: "早",
  lunch: "午",
  dinner: "晚",
  snack: "加",
};

const GOAL_TEXT: Record<string, string> = {
  fat_loss: "减脂塑形",
  muscle_gain: "增肌高蛋白",
  sugar_control: "控糖低GI",
  balanced: "日常均衡",
};

function MacroChannelBar({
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
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="font-semibold text-carbon">{label}</span>
        <span className="font-mono text-[12px] text-slateink tabular-nums">
          <strong className="font-semibold text-carbon">{Math.round(current)}</strong> / {target}g
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-well/80">
        <div
          className="scale-bar h-full w-full rounded-full"
          style={{ transform: `scaleX(${ratio})`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/**
 * 右侧常驻「今日实时营养仪 & 热敏营养小票」棱光磨砂玻璃面板。
 */
export function ThermalReceiptRail({
  dashboard,
  onDeleteLog,
  onAskNutritionist,
}: {
  dashboard: TodayDashboard | null;
  onDeleteLog: (logId: number) => void;
  onAskNutritionist: (prompt?: string) => void;
}) {
  if (!dashboard) {
    return (
      <aside className="instrument-panel p-5 animate-pulse space-y-4">
        <div className="h-44 rounded-xl bg-well/60" />
        <div className="h-24 rounded-xl bg-well/60" />
        <div className="h-40 rounded-xl bg-well/60" />
      </aside>
    );
  }

  const { profile, consumed, logs, slot_breakdown } = dashboard;

  return (
    <aside className="flex flex-col gap-4">
      <section className="instrument-panel p-5">
        <div className="flex items-center justify-between border-b border-hairline/80 pb-3">
          <div>
            <h2 className="text-[16px] font-bold tracking-tight text-carbon">今日实时营养仪</h2>
            <p className="font-mono text-[12px] text-slateink">
              {dashboard.date} · {GOAL_TEXT[profile.goal] || profile.goal}
            </p>
          </div>
          <span className="rounded-full bg-botanical-soft px-2.5 py-0.5 font-mono text-[12px] font-semibold text-botanical tabular-nums">
            {Math.round(dashboard.progress_pct)}%
          </span>
        </div>

        <div className="mt-3">
          <CalorieDial consumed={consumed.calories_kcal} target={profile.target_calories} />
        </div>

        <div className="mt-2 space-y-3">
          <MacroChannelBar
            label="蛋白质 PRO"
            current={consumed.protein_g}
            target={profile.target_protein_g}
            color="var(--macro-protein)"
          />
          <MacroChannelBar
            label="碳水 CARB"
            current={consumed.carbs_g}
            target={profile.target_carbs_g}
            color="var(--macro-carbs)"
          />
          <MacroChannelBar
            label="脂肪 FAT"
            current={consumed.fat_g}
            target={profile.target_fat_g}
            color="var(--macro-fat)"
          />
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 border-t border-hairline/80 pt-3.5 text-center font-mono">
          {(["breakfast", "lunch", "dinner", "snack"] as MealSlot[]).map((slot) => (
            <div
              key={slot}
              className="rounded-[10px] border border-white/75 bg-white/60 py-1.5"
            >
              <div className="text-[11px] text-slateink">{SLOT_TEXT[slot]}</div>
              <div className="text-[13px] font-bold text-carbon tabular-nums">
                {Math.round(slot_breakdown[slot] || 0)}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between text-[12px] font-mono text-slateink tabular-nums">
          <span>纤维 {Math.round(consumed.fiber_g)}g</span>
          <span>钠 {Math.round(consumed.sodium_mg)} / 2000mg</span>
        </div>
      </section>

      <section className="instrument-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-dashed border-hairline px-5 py-3.5">
          <span className="font-mono text-[12px] font-semibold tracking-wider text-carbon uppercase">
            DAILY RECEIPT · 今日小票
          </span>
          <span className="font-mono text-[12px] text-botanical font-semibold tabular-nums">
            {logs.length} 项
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="px-5 py-7 text-center text-[13px] text-slateink">
            今日尚未入账餐食，在左侧取景台拍照分析后即可一键打印到小票。
          </div>
        ) : (
          <ul className="divide-y divide-dashed divide-hairline px-5">
            {logs.map((log) => (
              <li key={log.id} className="flex items-start justify-between gap-2.5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          log.risk_level === "red"
                            ? "#d13228"
                            : log.risk_level === "yellow"
                              ? "#be6f0c"
                              : "#118257",
                      }}
                    />
                    <span className="truncate text-[14px] font-semibold text-carbon">
                      {log.title}
                    </span>
                  </div>
                  <div className="mt-0.5 pl-4 font-mono text-[12px] text-slateink tabular-nums">
                    [{SLOT_TEXT[log.meal_slot]}] 蛋{Math.round(log.protein_g)} · 碳
                    {Math.round(log.carbs_g)} · 脂{Math.round(log.fat_g)}g
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono text-[13px] font-bold text-carbon tabular-nums">
                    {Math.round(log.total_calories)}
                  </span>
                  <button
                    type="button"
                    aria-label={`删除 ${log.title}`}
                    onClick={() => onDeleteLog(log.id)}
                    className="tactile-btn rounded-[8px] p-1.5 text-slateink hover:bg-lamp-danger-bg hover:text-lamp-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-dashed border-hairline bg-white/55 px-5 py-3.5">
          <div className="flex items-baseline justify-between font-mono text-[13px]">
            <span className="text-slateink">TOTAL INTAKE</span>
            <span className="text-[17px] font-bold text-carbon">
              <OdometerNumber value={Math.round(consumed.calories_kcal)} /> kcal
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onAskNutritionist(
                `我今天已摄入 ${Math.round(consumed.calories_kcal)} kcal，还剩 ${Math.round(
                  dashboard.remaining_calories
                )} kcal 预算，请结合我的档案推荐一份稳妥的下一餐搭配。`
              )
            }
            className="tactile-btn mt-3 flex w-full items-center justify-center gap-1.5 rounded-[11px] border border-botanical/30 bg-botanical-soft/80 px-3 py-2 text-[13px] font-semibold text-botanical hover:bg-botanical hover:text-white"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            基于当前余量问营养师
          </button>
        </div>
      </section>
    </aside>
  );
}
