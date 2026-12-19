import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  MessageSquare,
  ScanBarcode,
  Trash2,
  Users,
  Utensils,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  AnalyzedMealItem,
  LabelAnalysisResponse,
  MealAnalysisResponse,
  MealSlot,
  ScanHistoryItem,
} from "../types/api";
import { CitationsAccordion } from "./CitationsAccordion";
import { DetentStepper } from "./DetentStepper";
import { OdometerNumber } from "./OdometerNumber";
import { OpticalViewfinder, type StagedPhoto } from "./OpticalViewfinder";
import { SignalLamp } from "./SignalLamp";
import { VernierCaliperSlider } from "./VernierCaliperSlider";

const MAX_IMAGES = 6;

const SLOT_OPTIONS: Array<{ value: MealSlot; label: string }> = [
  { value: "breakfast", label: "早餐" },
  { value: "lunch", label: "午餐" },
  { value: "dinner", label: "晚餐" },
  { value: "snack", label: "加餐" },
];

const DINERS_PRESETS: Array<{ value: number | null; label: string }> = [
  { value: null, label: "自动" },
  { value: 1, label: "1人" },
  { value: 2, label: "2人" },
  { value: 3, label: "3人" },
  { value: 4, label: "4人" },
  { value: 6, label: "6人" },
];

export function ScannerView({
  initialMode,
  inspectedScan,
  onClearInspected,
  onLoggedSuccess,
  onAskAboutScan,
}: {
  initialMode: "meal" | "label";
  inspectedScan: ScanHistoryItem | null;
  onClearInspected: () => void;
  onLoggedSuccess: () => void;
  onAskAboutScan: (prompt: string, scanId: number) => void;
}) {
  const [mode, setMode] = useState<"meal" | "label">(initialMode);
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [historyThumbUrl, setHistoryThumbUrl] = useState<string>("");
  const [mealNote, setMealNote] = useState("");
  const [dinersChoice, setDinersChoice] = useState<number | null>(null);
  const [customPortionInput, setCustomPortionInput] = useState<string>("");

  const [analyzing, setAnalyzing] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [logging, setLogging] = useState(false);
  const [loggedBanner, setLoggedBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [mealResult, setMealResult] = useState<MealAnalysisResponse | null>(null);
  const [mealSlot, setMealSlot] = useState<MealSlot>("lunch");

  const [labelResult, setLabelResult] = useState<LabelAnalysisResponse | null>(null);
  const [labelPortionG, setLabelPortionG] = useState<number>(100);
  const [labelDailyShare, setLabelDailyShare] = useState<number | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!inspectedScan) return;
    setError(null);
    setLoggedBanner(null);
    setPhotos([]);
    setHistoryThumbUrl(inspectedScan.image_thumbnail || "");
    if (inspectedScan.scan_type === "meal") {
      const res = inspectedScan.result as MealAnalysisResponse;
      setMode("meal");
      setMealResult(res);
      setMealSlot(res.meal_slot || "lunch");
      setLabelResult(null);
    } else {
      const res = inspectedScan.result as LabelAnalysisResponse;
      setMode("label");
      setLabelResult(res);
      setLabelPortionG(res.portion_g || 100);
      setMealResult(null);
    }
    onClearInspected();
  }, [inspectedScan, onClearInspected]);

  function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (incoming.length === 0) return;

    setError(null);
    setLoggedBanner(null);
    setHistoryThumbUrl("");

    setPhotos((prev) => {
      const remaining = Math.max(0, MAX_IMAGES - prev.length);
      if (remaining === 0) {
        setError(`单次最多上传 ${MAX_IMAGES} 张底片，请先移除部分图片再添加。`);
        return prev;
      }
      const sliced = incoming.slice(0, remaining);
      if (incoming.length > remaining) {
        setError(`已自动保留前 ${MAX_IMAGES} 张图片（单次上限 ${MAX_IMAGES} 张）。`);
      }
      const mapped: StagedPhoto[] = sliced.map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return [...prev, ...mapped];
    });
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  }

  function clearPhotos() {
    photos.forEach((x) => URL.revokeObjectURL(x.previewUrl));
    setPhotos([]);
    setHistoryThumbUrl("");
  }

  async function handleAnalyze() {
    if (photos.length === 0) {
      setError("请先在取景台添加至少一张清晰照片。");
      return;
    }
    setAnalyzing(true);
    setError(null);
    setLoggedBanner(null);
    try {
      const files = photos.map((p) => p.file);
      if (mode === "meal") {
        const res = await api.analyzeMeal(files, mealNote, dinersChoice);
        setMealResult(res);
        setMealSlot(res.meal_slot);
        setLabelResult(null);
      } else {
        const portionNum = Number(customPortionInput);
        const res = await api.analyzeLabel(
          files,
          Number.isFinite(portionNum) && portionNum > 0 ? portionNum : undefined
        );
        setLabelResult(res);
        setLabelPortionG(res.portion_g);
        setLabelDailyShare(null);
        setMealResult(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "多模态解析失败，请检查网络连接或稍后重试。");
    } finally {
      setAnalyzing(false);
    }
  }

  async function applyMealUpdate(
    nextItems: AnalyzedMealItem[],
    nextDiners: number,
    options: { recomputeFromDiners?: boolean; recalibrateNames?: boolean } = {}
  ) {
    if (!mealResult) return;
    setMealResult({ ...mealResult, items: nextItems, diners_count: nextDiners });
    setRecalcBusy(true);
    try {
      const updated = await api.recalculateMeal(nextItems, nextDiners, options);
      setMealResult((prev) =>
        prev
          ? {
              ...prev,
              diners_count: updated.diners_count,
              items: updated.items,
              totals: updated.totals,
              daily_share_pct: updated.daily_share_pct,
              risk_level: updated.risk_level,
              risk_summary: updated.risk_summary,
              allergen_alerts: updated.allergen_alerts,
            }
          : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "确定性重算失败");
    } finally {
      setRecalcBusy(false);
    }
  }

  function adjustDiners(nextDiners: number) {
    if (!mealResult) return;
    const clamped = Math.max(1, Math.min(20, Math.round(nextDiners)));
    const nextItems = mealResult.items.map((it) => ({
      ...it,
      table_grams: it.table_grams ?? it.grams,
      is_shared: clamped > 1 ? (it.is_shared ?? true) : false,
    }));
    void applyMealUpdate(nextItems, clamped, { recomputeFromDiners: true });
  }

  function toggleItemShared(idx: number) {
    if (!mealResult) return;
    const diners = Math.max(1, mealResult.diners_count ?? 1);
    const nextItems = mealResult.items.map((it, i) => {
      if (i !== idx) return it;
      return {
        ...it,
        table_grams: it.table_grams ?? it.grams,
        is_shared: !(it.is_shared ?? false),
      };
    });
    void applyMealUpdate(nextItems, diners, { recomputeFromDiners: true });
  }

  function adjustMealGrams(idx: number, nextGrams: number) {
    if (!mealResult) return;
    const diners = Math.max(1, mealResult.diners_count ?? 1);
    const clamped = Math.max(0, Math.min(2500, Math.round(nextGrams)));
    const nextItems = mealResult.items.map((it, i) =>
      i === idx
        ? {
            ...it,
            grams: clamped,
            table_grams: it.is_shared ? Math.round(clamped * diners) : clamped,
          }
        : it
    );
    void applyMealUpdate(nextItems, diners, { recomputeFromDiners: false });
  }

  function updateItemNameLocal(idx: number, nextName: string) {
    if (!mealResult) return;
    setMealResult({
      ...mealResult,
      items: mealResult.items.map((it, i) => (i === idx ? { ...it, name: nextName } : it)),
    });
  }

  function commitItemNameRecalibrate() {
    if (!mealResult) return;
    const diners = Math.max(1, mealResult.diners_count ?? 1);
    void applyMealUpdate(mealResult.items, diners, {
      recomputeFromDiners: false,
      recalibrateNames: true,
    });
  }

  function removeMealItem(idx: number) {
    if (!mealResult) return;
    const diners = Math.max(1, mealResult.diners_count ?? 1);
    const nextItems = mealResult.items.filter((_, i) => i !== idx);
    void applyMealUpdate(nextItems, diners, { recomputeFromDiners: false });
  }

  async function syncLabelPortion(nextPortion: number) {
    if (!labelResult) return;
    const clamped = Math.max(5, Math.min(3000, Math.round(nextPortion)));
    setLabelPortionG(clamped);
    // 先本地即刻线性缩放，保证游标拖动 60fps 零卡顿，松手再与后端确定性对齐
    const factor = clamped / 100;
    setLabelResult((prev) =>
      prev
        ? {
            ...prev,
            portion_g: clamped,
            portion_macros: {
              calories_kcal: Math.round(prev.per_100g_macros.calories_kcal * factor * 10) / 10,
              protein_g: Math.round(prev.per_100g_macros.protein_g * factor * 10) / 10,
              carbs_g: Math.round(prev.per_100g_macros.carbs_g * factor * 10) / 10,
              fat_g: Math.round(prev.per_100g_macros.fat_g * factor * 10) / 10,
              fiber_g: Math.round(prev.per_100g_macros.fiber_g * factor * 10) / 10,
              sodium_mg: Math.round(prev.per_100g_macros.sodium_mg * factor * 10) / 10,
            },
          }
        : null
    );
  }

  async function commitLabelPortion(finalPortion: number) {
    if (!labelResult) return;
    setRecalcBusy(true);
    try {
      const res = await api.recalculateLabel(finalPortion, labelResult.per_100g_macros);
      setLabelResult((prev) =>
        prev
          ? {
              ...prev,
              portion_g: res.portion_g,
              portion_macros: res.portion_macros,
            }
          : null
      );
      setLabelDailyShare(res.daily_share_pct);
    } catch {
      // ignore transient error
    } finally {
      setRecalcBusy(false);
    }
  }

  async function handleLogMeal() {
    if (!mealResult) return;
    setLogging(true);
    setError(null);
    try {
      const diners = mealResult.diners_count ?? 1;
      await api.createMealLog({
        title: mealResult.meal_title,
        source_type: "meal",
        meal_slot: mealSlot,
        total_calories: mealResult.totals.calories_kcal,
        protein_g: mealResult.totals.protein_g,
        carbs_g: mealResult.totals.carbs_g,
        fat_g: mealResult.totals.fat_g,
        fiber_g: mealResult.totals.fiber_g,
        sodium_mg: mealResult.totals.sodium_mg,
        risk_level: mealResult.risk_level,
        items: mealResult.items.map((x) => ({
          name: x.name,
          grams: x.grams,
          calories_kcal: x.calories_kcal,
        })),
        notes:
          diners > 1
            ? `按 ${diners} 人用餐折算本人份 · ${mealResult.risk_summary}`
            : mealResult.risk_summary,
        image_thumbnail: mealResult.image_thumbnail,
      });
      setLoggedBanner("已打印入账至右侧今日小票，热量仪表已同步更新。");
      onLoggedSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "记账失败");
    } finally {
      setLogging(false);
    }
  }

  async function handleLogLabel() {
    if (!labelResult) return;
    setLogging(true);
    setError(null);
    try {
      await api.createMealLog({
        title: `${labelResult.product_name}（${labelResult.portion_g}g）`,
        source_type: "label",
        meal_slot: "snack",
        total_calories: labelResult.portion_macros.calories_kcal,
        protein_g: labelResult.portion_macros.protein_g,
        carbs_g: labelResult.portion_macros.carbs_g,
        fat_g: labelResult.portion_macros.fat_g,
        fiber_g: labelResult.portion_macros.fiber_g,
        sodium_mg: labelResult.portion_macros.sodium_mg,
        risk_level: labelResult.risk_level,
        items: [{ name: labelResult.product_name, grams: labelResult.portion_g }],
        notes: `健康分 ${labelResult.risk_score}/100 · ${labelResult.risk_summary}`,
        image_thumbnail: labelResult.image_thumbnail,
      });
      setLoggedBanner("已按当前游标份量打印入账至右侧今日小票。");
      onLoggedSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "记账失败");
    } finally {
      setLogging(false);
    }
  }

  const currentDiners = mealResult?.diners_count ?? 1;

  return (
    <div className="space-y-5">
      {/* 顶层光学取景与参数控制操作台 */}
      <section className="instrument-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-carbon">
              光学食检取景台
            </h1>
            <p className="mt-0.5 text-[14px] text-slateink">
              支持多图去重解析、多人桌餐自动折算与 GB 2760 添加剂溯源
            </p>
          </div>

          {/* 精密双模式拨档切换器 */}
          <div
            role="tablist"
            aria-label="检测模式切换"
            className="inline-grid grid-cols-2 rounded-[12px] border border-white/85 bg-well/75 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "meal"}
              onClick={() => {
                setMode("meal");
                setError(null);
                setLoggedBanner(null);
              }}
              className={`tactile-btn inline-flex items-center justify-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[13px] font-semibold ${
                mode === "meal"
                  ? "bg-white text-botanical shadow-sm"
                  : "text-slateink hover:text-carbon"
              }`}
            >
              <Utensils className="h-3.5 w-3.5" />
              餐食识别
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "label"}
              onClick={() => {
                setMode("label");
                setError(null);
                setLoggedBanner(null);
              }}
              className={`tactile-btn inline-flex items-center justify-center gap-1.5 rounded-[9px] px-3.5 py-1.5 text-[13px] font-semibold ${
                mode === "label"
                  ? "bg-white text-botanical shadow-sm"
                  : "text-slateink hover:text-carbon"
              }`}
            >
              <ScanBarcode className="h-3.5 w-3.5" />
              配料表体检
            </button>
          </div>
        </div>

        {/* 光学取景器（支持最多 6 张图 + AF Scanner 对焦动效） */}
        <OpticalViewfinder
          mode={mode}
          photos={photos}
          historyThumbUrl={historyThumbUrl}
          analyzing={analyzing}
          onAddFiles={addFiles}
          onRemovePhoto={removePhoto}
          onClearAll={clearPhotos}
        />

        {/* 参数控制栏与快门主按钮 */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end border-t border-hairline pt-4">
          {mode === "meal" ? (
            <>
              <div className="md:col-span-5">
                <span className="block text-[13px] font-semibold text-carbon">
                  用餐人数（默认自动看餐具判断）
                </span>
                <div className="mt-1.5 grid grid-cols-6 gap-1 rounded-[10px] border border-white/80 bg-well/70 p-1">
                  {DINERS_PRESETS.map((opt) => {
                    const active = dinersChoice === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDinersChoice(opt.value)}
                        className={`tactile-btn rounded-[7px] py-1.5 font-mono text-[12px] font-semibold ${
                          active
                            ? "bg-botanical text-white shadow-sm"
                            : "text-slateink hover:bg-white/80 hover:text-carbon"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-4">
                <label htmlFor="meal-note" className="block text-[13px] font-semibold text-carbon">
                  补充提示（可选）
                </label>
                <input
                  id="meal-note"
                  type="text"
                  value={mealNote}
                  onChange={(e) => setMealNote(e.target.value)}
                  placeholder="如：川菜馆3人、中间那盘是鱼香肉丝"
                  className="tactile-input mt-1.5 h-[38px] w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 text-[13px] text-carbon outline-none focus:border-carbon focus:bg-deck"
                />
              </div>
            </>
          ) : (
            <div className="md:col-span-9">
              <label htmlFor="label-portion" className="block text-[13px] font-semibold text-carbon">
                计划食用份量 / 克（留空默认按净含量推算，分析后可用游标尺精调）
              </label>
              <input
                id="label-portion"
                type="number"
                min={5}
                max={2000}
                value={customPortionInput}
                onChange={(e) => setCustomPortionInput(e.target.value)}
                placeholder="例如：50"
                className="tactile-input tabular-nums mt-1.5 h-[38px] w-full max-w-xs rounded-[6px] border border-hairline bg-chassis/50 px-3 font-mono text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
              />
            </div>
          )}

          <div className="md:col-span-3">
            <button
              type="button"
              disabled={analyzing || photos.length === 0}
              onClick={handleAnalyze}
              className="tactile-btn prism-cta h-[40px] w-full inline-flex items-center justify-center gap-2 rounded-[11px] px-4 text-[14px] font-semibold text-white disabled:opacity-45"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  解析中...
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" />
                  {mode === "meal" ? "开始识别" : "开始体检"}
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[6px] border border-lamp-danger/25 bg-lamp-danger-bg px-4 py-3 text-[13px] font-medium text-lamp-danger"
          >
            {error}
          </div>
        )}
      </section>

      {/* 模式 A：餐食结构化分析报告板 */}
      {mealResult && (
        <section className="instrument-panel deck-enter p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-bold tracking-tight text-carbon">
                {mealResult.meal_title}
              </h2>
              <p className="mt-1 text-[14px] text-slateink">{mealResult.risk_summary}</p>
            </div>
            <SignalLamp level={mealResult.risk_level} />
          </div>

          {/* 用餐人数 Detent 档位步进控制条 */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-hairline bg-chassis/75 px-4 py-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <Users className="h-4 w-4 text-signal shrink-0 mt-0.5" />
              <div>
                <div className="text-[14px] font-semibold text-carbon">
                  按 {currentDiners} 人用餐折算你本人的实际摄入
                </div>
                {mealResult.diners_reasoning && (
                  <p className="mt-0.5 text-[13px] text-slateink">{mealResult.diners_reasoning}</p>
                )}
              </div>
            </div>
            <DetentStepper
              label="用餐人数"
              value={currentDiners}
              min={1}
              max={20}
              step={1}
              fastStep={2}
              unit="人"
              onChange={adjustDiners}
            />
          </div>

          {/* 过敏原红线警报 */}
          {mealResult.allergen_alerts.length > 0 && (
            <div
              role="alert"
              className="rounded-[6px] border border-lamp-danger/30 bg-lamp-danger-bg px-4 py-3 text-lamp-danger space-y-1"
            >
              <div className="flex items-center gap-2 text-[14px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                触发个人过敏原与忌口硬规则拦截
              </div>
              <ul className="list-disc pl-5 text-[13px] space-y-0.5">
                {mealResult.allergen_alerts.map((a, idx) => (
                  <li key={idx}>{a.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 4 格精密营养读数条（Odometer 滚轮数字） */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3.5">
              <div className="text-[11px] text-slateink">本人预计摄入</div>
              <div className="mt-1 text-[24px] font-bold leading-none text-carbon">
                <OdometerNumber value={Math.round(mealResult.totals.calories_kcal)} />
                <span className="ml-1 text-[12px] font-normal text-slateink">kcal</span>
              </div>
              <div className="mt-1 text-[12px] font-medium text-signal">
                占今日目标 {mealResult.daily_share_pct}%
              </div>
            </div>

            <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3.5">
              <div className="text-[11px] text-slateink">蛋白质 PRO</div>
              <div className="mt-1 text-[22px] font-bold leading-none text-carbon">
                <OdometerNumber value={mealResult.totals.protein_g} decimals={1} />
                <span className="ml-0.5 text-[12px] font-normal text-slateink">g</span>
              </div>
            </div>

            <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3.5">
              <div className="text-[11px] text-slateink">碳水 CARB</div>
              <div className="mt-1 text-[22px] font-bold leading-none text-carbon">
                <OdometerNumber value={mealResult.totals.carbs_g} decimals={1} />
                <span className="ml-0.5 text-[12px] font-normal text-slateink">g</span>
              </div>
            </div>

            <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3.5">
              <div className="text-[11px] text-slateink">脂肪 FAT / 钠</div>
              <div className="mt-1 text-[20px] font-bold leading-none text-carbon">
                <OdometerNumber value={mealResult.totals.fat_g} decimals={1} />
                <span className="ml-0.5 text-[12px] font-normal text-slateink">g</span>
              </div>
              <div className="mt-1 text-[12px] text-slateink">
                钠 {Math.round(mealResult.totals.sodium_mg)} mg
              </div>
            </div>
          </div>

          {/* 菜品纠偏与 Detent 克重微调表 */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-carbon">
                单菜纠偏与克重校准（点击菜名可修改并重查营养库，长按 ± 加速调克重）
              </h3>
              {recalcBusy && (
                <span className="font-mono text-[12px] text-signal">RECALCULATING...</span>
              )}
            </div>

            <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
              {mealResult.items.map((item, idx) => {
                const shared = Boolean(item.is_shared) && currentDiners > 1;
                const tableG = Math.round(item.table_grams ?? item.grams);
                return (
                  <li key={idx} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItemNameLocal(idx, e.target.value)}
                          onBlur={commitItemNameRecalibrate}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          aria-label="编辑菜品名称"
                          className="tactile-input w-40 sm:w-44 rounded-[4px] border border-transparent bg-transparent px-1.5 py-0.5 text-[15px] font-semibold text-carbon hover:border-hairline focus:border-carbon focus:bg-chassis/50 outline-none"
                        />

                        {currentDiners > 1 && (
                          <button
                            type="button"
                            onClick={() => toggleItemShared(idx)}
                            className={`tactile-btn rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              shared
                                ? "border-signal/35 bg-signal-soft text-signal"
                                : "border-hairline bg-chassis text-slateink hover:text-carbon"
                            }`}
                          >
                            {shared
                              ? `共享均摊 ${tableG}g÷${currentDiners}`
                              : "本人独享"}
                          </button>
                        )}
                      </div>

                      <div className="pl-1.5 font-mono text-[12px] text-slateink tabular-nums">
                        本人 {Math.round(item.calories_kcal)} kcal · 蛋 {item.protein_g}g / 碳{" "}
                        {item.carbs_g}g / 脂 {item.fat_g}g
                        {item.rag_matched_food ? ` · 校准「${item.rag_matched_food}」` : ""}
                      </div>

                      {item.visual_evidence && (
                        <div className="pl-1.5 text-[12px] text-slateink">
                          特征：{item.visual_evidence}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <DetentStepper
                        compact
                        label={`${item.name}克重`}
                        value={Math.round(item.grams)}
                        min={0}
                        max={2500}
                        step={10}
                        fastStep={50}
                        unit="g"
                        onChange={(v) => adjustMealGrams(idx, v)}
                      />
                      <button
                        type="button"
                        aria-label={`删除 ${item.name}`}
                        onClick={() => removeMealItem(idx)}
                        className="tactile-btn rounded-[6px] p-2 text-slateink hover:bg-lamp-danger-bg hover:text-lamp-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 建议列表 */}
          {(mealResult.visual_notes || mealResult.dietary_advice.length > 0) && (
            <div className="space-y-1.5">
              <h3 className="text-[15px] font-bold text-carbon">营养师点评与改进</h3>
              {mealResult.visual_notes && (
                <p className="text-[14px] text-slateink">{mealResult.visual_notes}</p>
              )}
              <ul className="list-disc pl-5 space-y-1 text-[14px] text-carbon">
                {mealResult.dietary_advice.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 入账操作条 */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <div className="flex items-center gap-2">
              <label htmlFor="meal-slot-select" className="text-[13px] font-semibold text-carbon">
                入账餐次
              </label>
              <select
                id="meal-slot-select"
                value={mealSlot}
                onChange={(e) => setMealSlot(e.target.value as MealSlot)}
                className="tactile-input rounded-[6px] border border-hairline bg-chassis px-3 py-1.5 text-[13px] font-semibold text-carbon outline-none"
              >
                {SLOT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onAskAboutScan(
                    `我刚拍了「${mealResult.meal_title}」（本人折算约 ${Math.round(
                      mealResult.totals.calories_kcal
                    )} kcal），请结合我今天的剩余热量给出下一餐的搭配建议。`,
                    mealResult.scan_id
                  )
                }
                className="tactile-btn inline-flex items-center gap-1.5 rounded-[6px] border border-hairline px-3 py-2 text-[13px] font-semibold text-carbon hover:border-carbon"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                追问下一餐
              </button>
              <button
                type="button"
                disabled={logging}
                onClick={handleLogMeal}
                className="tactile-btn prism-cta inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-55"
              >
                <Check className="h-4 w-4" />
                {logging ? "入账中..." : "确认记入今日小票"}
              </button>
            </div>
          </div>

          {loggedBanner && (
            <div className="rounded-[6px] border border-lamp-safe/25 bg-lamp-safe-bg px-4 py-2.5 text-[13px] font-medium text-lamp-safe">
              {loggedBanner}
            </div>
          )}

          <CitationsAccordion citations={mealResult.citations} />
        </section>
      )}

      {/* 模式 B：配料表与营养成分表体检报告板 */}
      {labelResult && (
        <section className="instrument-panel deck-enter p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-bold tracking-tight text-carbon">
                {labelResult.product_name}
              </h2>
              <p className="mt-1 text-[14px] text-slateink">{labelResult.risk_summary}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right font-mono">
                <div className="text-[11px] text-slateink">HEALTH SCORE</div>
                <div className="text-[24px] font-bold leading-none text-carbon">
                  <OdometerNumber value={labelResult.risk_score} />
                  <span className="text-[12px] font-normal text-slateink">/100</span>
                </div>
              </div>
              <SignalLamp level={labelResult.risk_level} />
            </div>
          </div>

          {labelResult.allergen_alerts.length > 0 && (
            <div
              role="alert"
              className="rounded-[6px] border border-lamp-danger/30 bg-lamp-danger-bg px-4 py-3 text-lamp-danger space-y-1"
            >
              <div className="flex items-center gap-2 text-[14px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                过敏原红线硬规则拦截
              </div>
              <ul className="list-disc pl-5 text-[13px] space-y-0.5">
                {labelResult.allergen_alerts.map((a, idx) => (
                  <li key={idx}>{a.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 确定性换算标尺条 */}
          <div className="rounded-[6px] border border-hairline bg-chassis/75 px-4 py-3 text-[13px]">
            <div className="font-mono text-carbon">
              <span className="font-semibold text-signal">GB 28050 换算核验：</span>
              {labelResult.energy_conversion_note}
            </div>
            {labelResult.flags.length > 0 && (
              <div className="mt-1 text-slateink">特征标记：{labelResult.flags.join(" · ")}</div>
            )}
          </div>

          {/* DawnUI Vernier 游标卡尺食用份量调节器 */}
          <div className="space-y-4">
            <VernierCaliperSlider
              label={`按实际食用份量校准（包装参考 ${labelResult.net_weight_g}g）`}
              value={labelPortionG}
              min={10}
              max={Math.max(300, Math.round(labelResult.net_weight_g))}
              step={5}
              unit="g"
              onChange={(v) => void syncLabelPortion(v)}
              onCommit={(v) => void commitLabelPortion(v)}
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
              <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3">
                <div className="text-[11px] text-slateink">本次摄入热量</div>
                <div className="mt-1 text-[22px] font-bold leading-none text-carbon">
                  <OdometerNumber value={Math.round(labelResult.portion_macros.calories_kcal)} />
                  <span className="ml-0.5 text-[12px] font-normal text-slateink">kcal</span>
                </div>
                {labelDailyShare !== null && (
                  <div className="mt-1 text-[12px] text-signal">占今日目标 {labelDailyShare}%</div>
                )}
              </div>
              <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3">
                <div className="text-[11px] text-slateink">蛋白 / 碳水</div>
                <div className="mt-1 text-[18px] font-bold text-carbon tabular-nums">
                  {labelResult.portion_macros.protein_g}g / {labelResult.portion_macros.carbs_g}g
                </div>
              </div>
              <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3">
                <div className="text-[11px] text-slateink">脂肪 FAT</div>
                <div className="mt-1 text-[18px] font-bold text-carbon tabular-nums">
                  {labelResult.portion_macros.fat_g} g
                </div>
              </div>
              <div className="rounded-[6px] border border-hairline bg-chassis/60 p-3">
                <div className="text-[11px] text-slateink">钠 SODIUM</div>
                <div className="mt-1 text-[18px] font-bold text-carbon tabular-nums">
                  {Math.round(labelResult.portion_macros.sodium_mg)} mg
                </div>
              </div>
            </div>
          </div>

          {/* GB 2760 添加剂检出清单 */}
          <div>
            <h3 className="text-[15px] font-bold text-carbon">
              GB 2760 添加剂与重点配料检出（{labelResult.additive_findings.length} 项）
            </h3>
            {labelResult.additive_findings.length === 0 ? (
              <p className="mt-2 text-[14px] text-slateink">
                未检出内置国标库重点关注添加剂，配料结构较简洁。
              </p>
            ) : (
              <ul className="mt-2.5 divide-y divide-hairline border-y border-hairline">
                {labelResult.additive_findings.map((add, i) => (
                  <li key={i} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[14px] font-semibold text-carbon">{add.name}</span>
                        <span className="ml-2 font-mono text-[12px] text-slateink">
                          {add.category} · {add.gb_code}
                        </span>
                      </div>
                      <SignalLamp
                        compact
                        level={add.risk_level}
                        labelOverride={
                          add.risk_level === "red"
                            ? "重点回避"
                            : add.risk_level === "yellow"
                              ? "控制频次"
                              : "合规安心"
                        }
                      />
                    </div>
                    <p className="mt-1 text-[13px] text-slateink">{add.explanation}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {labelResult.ingredients_raw.length > 0 && (
            <div>
              <h3 className="text-[15px] font-bold text-carbon">配料表原文（含量降序）</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-slateink">
                {labelResult.ingredients_raw.join("、")}
              </p>
            </div>
          )}

          {labelResult.summary_advice.length > 0 && (
            <div>
              <h3 className="text-[15px] font-bold text-carbon">选购与替代建议</h3>
              <ul className="mt-1.5 list-disc pl-5 space-y-1 text-[14px] text-carbon">
                {labelResult.summary_advice.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() =>
                onAskAboutScan(
                  `刚才扫了「${labelResult.product_name}」（健康分 ${labelResult.risk_score}/100），请结合我的健康目标推荐 3 款更健康的低卡替代品。`,
                  labelResult.scan_id
                )
              }
              className="tactile-btn inline-flex items-center gap-1.5 rounded-[6px] border border-hairline px-3 py-2 text-[13px] font-semibold text-carbon hover:border-carbon"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              问营养师低卡替代
            </button>
            <button
              type="button"
              disabled={logging}
              onClick={handleLogLabel}
              className="tactile-btn prism-cta inline-flex items-center gap-2 rounded-[10px] px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-55"
            >
              <Check className="h-4 w-4" />
              {logging ? "入账中..." : `按 ${labelResult.portion_g}g 记入今日小票`}
            </button>
          </div>

          {loggedBanner && (
            <div className="rounded-[6px] border border-lamp-safe/25 bg-lamp-safe-bg px-4 py-2.5 text-[13px] font-medium text-lamp-safe">
              {loggedBanner}
            </div>
          )}

          <CitationsAccordion citations={labelResult.citations} defaultOpen />
        </section>
      )}
    </div>
  );
}
