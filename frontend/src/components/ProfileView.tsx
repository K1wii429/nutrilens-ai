import { FormEvent, useEffect, useState } from "react";
import { Check, Cpu, Plus, ShieldAlert } from "lucide-react";
import { api } from "../lib/api";
import type {
  ActivityType,
  GenderType,
  GoalType,
  HealthProfile,
  HealthStatus,
} from "../types/api";
import { OdometerNumber } from "./OdometerNumber";

const PRESET_ALLERGENS = [
  "乳制品/乳糖",
  "花生",
  "坚果",
  "麸质/小麦",
  "大豆",
  "蛋类",
  "海鲜/甲壳类",
  "芝麻",
];

const PRESET_RESTRICTIONS = ["辛辣", "咖啡因", "猪肉", "高糖饮料", "油炸食品"];

const ACTIVITY_OPTIONS: Array<{ value: ActivityType; label: string; desc: string }> = [
  { value: "sedentary", label: "久坐办公", desc: "极少规律运动" },
  { value: "light", label: "轻度活动", desc: "每周运动 1-3 次" },
  { value: "moderate", label: "中度活动", desc: "每周运动 3-5 次" },
  { value: "active", label: "高频运动", desc: "每周高强度训练 6-7 次" },
];

const GOAL_OPTIONS: Array<{ value: GoalType; label: string; desc: string }> = [
  { value: "fat_loss", label: "减脂塑形", desc: "温和热量缺口 -350 kcal" },
  { value: "sugar_control", label: "控糖低GI", desc: "控制精制碳水与游离糖" },
  { value: "muscle_gain", label: "增肌高蛋白", desc: "热量盈余 +300 kcal，高蛋白" },
  { value: "balanced", label: "日常均衡", desc: "维持健康体重与饮食结构" },
];

export function ProfileView({
  profile,
  healthStatus,
  onProfileUpdated,
}: {
  profile: HealthProfile;
  healthStatus: HealthStatus | null;
  onProfileUpdated: (next: HealthProfile) => void;
}) {
  const [gender, setGender] = useState<GenderType>(profile.gender);
  const [age, setAge] = useState(profile.age);
  const [heightCm, setHeightCm] = useState(profile.height_cm);
  const [weightKg, setWeightKg] = useState(profile.weight_kg);
  const [activityLevel, setActivityLevel] = useState<ActivityType>(profile.activity_level);
  const [goal, setGoal] = useState<GoalType>(profile.goal);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [restrictions, setRestrictions] = useState<string[]>(profile.dietary_restrictions);
  const [customAllergen, setCustomAllergen] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setGender(profile.gender);
    setAge(profile.age);
    setHeightCm(profile.height_cm);
    setWeightKg(profile.weight_kg);
    setActivityLevel(profile.activity_level);
    setGoal(profile.goal);
    setAllergens(profile.allergens);
    setRestrictions(profile.dietary_restrictions);
  }, [profile]);

  function toggleItem(list: string[], setter: (v: string[]) => void, item: string) {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function addCustomAllergen() {
    const clean = customAllergen.trim();
    if (!clean) return;
    if (!allergens.includes(clean)) setAllergens([...allergens, clean]);
    setCustomAllergen("");
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const updated = await api.updateProfile({
        gender,
        age: Number(age),
        height_cm: Number(heightCm),
        weight_kg: Number(weightKg),
        activity_level: activityLevel,
        goal,
        allergens,
        dietary_restrictions: restrictions,
      });
      onProfileUpdated(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存档案失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <form onSubmit={handleSave} className="lg:col-span-8 instrument-panel p-5 sm:p-7 space-y-6">
        <div className="border-b border-hairline pb-4">
          <h1 className="text-[20px] font-bold tracking-tight text-carbon">
            个人健康参数与红线校准
          </h1>
          <p className="mt-1 text-[14px] text-slateink">
            保存后立即用 Mifflin-St Jeor 确定性公式重算每日热量目标，并同步更新扫码过敏原硬拦截规则。
          </p>
        </div>

        {/* 身体基础参数 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <span className="block text-[13px] font-semibold text-carbon">生理性别</span>
            <div className="mt-1.5 grid grid-cols-2 rounded-[6px] border border-hairline bg-chassis p-1">
              {(["female", "male"] as GenderType[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGender(g)}
                  className={`tactile-btn rounded-[6px] py-1.5 text-[13px] font-semibold ${
                    gender === g ? "bg-botanical text-white shadow-sm" : "text-slateink"
                  }`}
                >
                  {g === "female" ? "女" : "男"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="p-age" className="block text-[13px] font-semibold text-carbon">
              年龄（岁）
            </label>
            <input
              id="p-age"
              type="number"
              min={12}
              max={100}
              value={age}
              onChange={(e) => setAge(Number(e.target.value))}
              className="tactile-input tabular-nums mt-1.5 w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2 font-mono text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
            />
          </div>

          <div>
            <label htmlFor="p-height" className="block text-[13px] font-semibold text-carbon">
              身高（cm）
            </label>
            <input
              id="p-height"
              type="number"
              step="0.5"
              min={100}
              max={240}
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value))}
              className="tactile-input tabular-nums mt-1.5 w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2 font-mono text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
            />
          </div>

          <div>
            <label htmlFor="p-weight" className="block text-[13px] font-semibold text-carbon">
              体重（kg）
            </label>
            <input
              id="p-weight"
              type="number"
              step="0.5"
              min={30}
              max={250}
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value))}
              className="tactile-input tabular-nums mt-1.5 w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2 font-mono text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
            />
          </div>
        </div>

        {/* 活动系数与目标 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-hairline pt-5">
          <div>
            <label htmlFor="p-activity" className="block text-[13px] font-semibold text-carbon">
              活动水平系数
            </label>
            <select
              id="p-activity"
              value={activityLevel}
              onChange={(e) => setActivityLevel(e.target.value as ActivityType)}
              className="tactile-input mt-1.5 w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2.5 text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
            >
              {ACTIVITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}（{opt.desc}）
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="p-goal" className="block text-[13px] font-semibold text-carbon">
              核心管理目标
            </label>
            <select
              id="p-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value as GoalType)}
              className="tactile-input mt-1.5 w-full rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2.5 text-[14px] text-carbon outline-none focus:border-carbon focus:bg-deck"
            >
              {GOAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}（{opt.desc}）
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 过敏原红线 */}
        <div className="border-t border-hairline pt-5">
          <div className="flex items-center gap-2 text-[14px] font-bold text-carbon">
            <ShieldAlert className="h-4 w-4 text-lamp-danger" />
            过敏原红线（扫码命中即一票红灯拦截）
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {Array.from(new Set([...PRESET_ALLERGENS, ...allergens])).map((item) => {
              const active = allergens.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleItem(allergens, setAllergens, item)}
                  className={`tactile-btn rounded-[5px] border px-3 py-1.5 text-[13px] font-semibold ${
                    active
                      ? "border-lamp-danger bg-lamp-danger-bg text-lamp-danger"
                      : "border-hairline bg-deck text-slateink hover:border-carbon hover:text-carbon"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2 max-w-md">
            <input
              type="text"
              value={customAllergen}
              onChange={(e) => setCustomAllergen(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomAllergen();
                }
              }}
              placeholder="补充自定义过敏成分（如 芒果、蚕豆）"
              className="tactile-input flex-1 rounded-[6px] border border-hairline bg-chassis/50 px-3 py-2 text-[13px] outline-none focus:border-carbon focus:bg-deck"
            />
            <button
              type="button"
              onClick={addCustomAllergen}
              className="tactile-btn inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-chassis px-3 py-2 text-[13px] font-semibold text-carbon hover:border-carbon"
            >
              <Plus className="h-3.5 w-3.5" />
              添加
            </button>
          </div>
        </div>

        {/* 忌口偏好 */}
        <div className="border-t border-hairline pt-5">
          <div className="text-[14px] font-bold text-carbon">个人忌口提示</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESET_RESTRICTIONS.map((item) => {
              const active = restrictions.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleItem(restrictions, setRestrictions, item)}
                  className={`tactile-btn rounded-[8px] border px-3 py-1.5 text-[13px] font-semibold ${
                    active
                      ? "border-botanical bg-botanical text-white"
                      : "border-hairline bg-white/75 text-slateink hover:border-botanical hover:text-carbon"
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="rounded-[6px] border border-lamp-danger/25 bg-lamp-danger-bg px-4 py-2.5 text-[13px] text-lamp-danger">
            {error}
          </div>
        )}

        <div className="flex items-center gap-4 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="tactile-btn prism-cta inline-flex items-center gap-2 rounded-[11px] px-5 py-2.5 text-[14px] font-semibold text-white disabled:opacity-55"
          >
            {saving ? "保存并重算中..." : "保存并校准参数"}
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-lamp-safe">
              <Check className="h-4 w-4" />
              目标热量与红线已同步更新
            </span>
          )}
        </div>
      </form>

      {/* 右侧：确定性校准输出 + 引擎遥测 */}
      <div className="lg:col-span-4 space-y-5">
        <section className="instrument-panel p-5">
          <h2 className="text-[16px] font-bold text-carbon">确定性校准输出</h2>
          <p className="mt-0.5 font-mono text-[12px] text-slateink">MIFFLIN-ST JEOR ENGINE</p>

          <dl className="mt-4 divide-y divide-hairline font-mono text-[14px] tabular-nums">
            <div className="flex justify-between py-2.5">
              <dt className="text-slateink">基础代谢 BMR</dt>
              <dd className="font-semibold text-carbon">
                <OdometerNumber value={profile.bmr_kcal} /> kcal
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slateink">每日总耗 TDEE</dt>
              <dd className="font-semibold text-carbon">
                <OdometerNumber value={profile.tdee_kcal} /> kcal
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slateink">推荐摄入目标</dt>
              <dd className="font-bold text-signal">
                <OdometerNumber value={profile.target_calories} /> kcal
              </dd>
            </div>
            <div className="flex justify-between pt-2.5">
              <dt className="text-slateink">宏量配比 蛋/碳/脂</dt>
              <dd className="font-semibold text-carbon">
                {profile.target_protein_g}g / {profile.target_carbs_g}g / {profile.target_fat_g}g
              </dd>
            </div>
          </dl>
        </section>

        {healthStatus && (
          <section className="instrument-panel p-5">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-signal" />
              <h2 className="text-[16px] font-bold text-carbon">光学与 RAG 引擎遥测</h2>
            </div>

            <dl className="mt-4 space-y-2.5 font-mono text-[12px]">
              <div className="flex justify-between gap-3">
                <dt className="text-slateink">CHAT MODEL</dt>
                <dd className="font-semibold text-carbon text-right">{healthStatus.model}</dd>
              </div>
              {healthStatus.vision_model && healthStatus.vision_model !== healthStatus.model && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slateink">VISION MODEL</dt>
                  <dd className="font-semibold text-carbon text-right">
                    {healthStatus.vision_model}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slateink">API STATUS</dt>
                <dd
                  className="font-semibold"
                  style={{
                    color: healthStatus.llm_configured
                      ? "var(--lamp-safe)"
                      : "var(--lamp-warn)",
                  }}
                >
                  {healthStatus.llm_configured ? "ONLINE" : "KEY MISSING"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slateink">RETRIEVAL</dt>
                <dd className="font-semibold text-carbon text-right">
                  {healthStatus.rag.vector_store} + BM25 + RRF
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slateink">EMBEDDING</dt>
                <dd className="font-semibold text-carbon text-right">
                  {healthStatus.rag.embedding_mode}
                </dd>
              </div>
              <div className="flex justify-between gap-3 tabular-nums">
                <dt className="text-slateink">CORPUS</dt>
                <dd className="font-semibold text-carbon text-right">
                  {healthStatus.rag.total_documents} DOCS（添加剂 {healthStatus.rag.additives_count} ·
                  食物 {healthStatus.rag.foods_count} · 指南 {healthStatus.rag.guidelines_count}）
                </dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}
