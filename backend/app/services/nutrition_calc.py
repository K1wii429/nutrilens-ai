"""确定性营养计算与过敏原/风控规则引擎。

设计原则（反算术幻觉 & 安全红线）：
- 所有能量换算（kJ -> kcal）、BMR/TDEE、克重缩放、热量加总、过敏原硬规则匹配
  全部由本模块确定性执行，绝不依赖大模型心算或口头承诺。
"""
import json
from pathlib import Path
from typing import Iterable, Optional

from app.models.schemas import (
    AllergenAlert,
    AnalyzedMealItem,
    HealthProfileUpdate,
    MacroTotals,
    RawNutritionFact,
)


KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "knowledge"
KJ_TO_KCAL = 4.184

ACTIVITY_MULTIPLIERS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
}

# 各目标对应的热量调节系数与宏量营养素供能占比 (蛋白, 碳水, 脂肪)
GOAL_CONFIG = {
    "fat_loss": {"cal_delta": -350, "min_cal": 1200, "ratios": (0.28, 0.44, 0.28)},
    "muscle_gain": {"cal_delta": 300, "min_cal": 1600, "ratios": (0.30, 0.48, 0.22)},
    "sugar_control": {"cal_delta": -150, "min_cal": 1300, "ratios": (0.28, 0.40, 0.32)},
    "balanced": {"cal_delta": 0, "min_cal": 1300, "ratios": (0.22, 0.52, 0.26)},
}


def _load_allergen_catalog() -> list[dict]:
    path = KNOWLEDGE_DIR / "allergens_cn.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def compute_profile_targets(profile: HealthProfileUpdate) -> dict[str, int]:
    """使用 Mifflin-St Jeor 公式确定性计算 BMR、TDEE 与每日三大营养素克数目标。"""
    base = 10.0 * profile.weight_kg + 6.25 * profile.height_cm - 5.0 * profile.age
    bmr = base + 5.0 if profile.gender == "male" else base - 161.0
    tdee = bmr * ACTIVITY_MULTIPLIERS.get(profile.activity_level, 1.375)

    cfg = GOAL_CONFIG.get(profile.goal, GOAL_CONFIG["balanced"])
    target_calories = max(cfg["min_cal"], round(tdee + cfg["cal_delta"]))

    p_ratio, c_ratio, f_ratio = cfg["ratios"]
    target_protein_g = round((target_calories * p_ratio) / 4.0)
    target_carbs_g = round((target_calories * c_ratio) / 4.0)
    target_fat_g = round((target_calories * f_ratio) / 9.0)

    return {
        "bmr_kcal": round(bmr),
        "tdee_kcal": round(tdee),
        "target_calories": int(target_calories),
        "target_protein_g": int(target_protein_g),
        "target_carbs_g": int(target_carbs_g),
        "target_fat_g": int(target_fat_g),
    }


def kj_to_kcal(kj: float) -> float:
    return round(max(0.0, kj) / KJ_TO_KCAL, 1)


def apply_diners_portion(item: AnalyzedMealItem, diners_count: int) -> AnalyzedMealItem:
    """按用餐人数确定性折算单道菜品的个人实际摄入克重：
    - 共享菜品（is_shared=True）：个人克重 = 整盘克重 / 用餐人数
    - 个人份（is_shared=False，如自己的一碗饭/单杯饮料）：个人克重 = 整份克重
    """
    diners = max(1, int(diners_count))
    personal_grams = round(item.table_grams / diners, 1) if item.is_shared else round(item.table_grams, 1)
    return scale_meal_item(item.model_copy(update={"grams": personal_grams}))


def scale_meal_item(item: AnalyzedMealItem) -> AnalyzedMealItem:
    """根据克重与每 100g 密度确定性重算单道菜品的营养值。"""
    factor = max(0.0, item.grams) / 100.0
    return item.model_copy(
        update={
            "calories_kcal": round(item.kcal_per_100g * factor, 1),
            "protein_g": round(item.protein_per_100g * factor, 1),
            "carbs_g": round(item.carbs_per_100g * factor, 1),
            "fat_g": round(item.fat_per_100g * factor, 1),
            "fiber_g": round(item.fiber_per_100g * factor, 1),
            "sodium_mg": round(item.sodium_mg_per_100g * factor, 1),
        }
    )


def sum_meal_totals(items: Iterable[AnalyzedMealItem]) -> MacroTotals:
    """确定性汇总一组菜品的总热量与宏量营养素。"""
    cal = pro = carb = fat = fib = sod = 0.0
    for it in items:
        cal += it.calories_kcal
        pro += it.protein_g
        carb += it.carbs_g
        fat += it.fat_g
        fib += it.fiber_g
        sod += it.sodium_mg
    return MacroTotals(
        calories_kcal=round(cal, 1),
        protein_g=round(pro, 1),
        carbs_g=round(carb, 1),
        fat_g=round(fat, 1),
        fiber_g=round(fib, 1),
        sodium_mg=round(sod, 1),
    )


def compute_label_macros(
    fact: RawNutritionFact,
    net_weight_g: Optional[float],
    portion_g: Optional[float] = None,
) -> tuple[MacroTotals, MacroTotals, float, float, str]:
    """将营养成分表确定性换算为每 100g 与单次食用份量，并给出 kJ->kcal 换算说明。"""
    resolved_net = float(net_weight_g) if net_weight_g and net_weight_g > 0 else 100.0
    resolved_portion = float(portion_g) if portion_g and portion_g > 0 else min(resolved_net, 100.0)

    # 计算从标签基准到每 100g 的换算系数
    scale_to_100 = 1.0
    if fact.basis_unit == "per_serving" and fact.serving_size_g and fact.serving_size_g > 0:
        scale_to_100 = 100.0 / fact.serving_size_g

    # 优先用 kJ 确定性换算 kcal（中国 GB 28050 强制标注 kJ）
    conversion_note = "营养表热量依据国标能量换算规则校验"
    if fact.energy_kj is not None and fact.energy_kj >= 0:
        base_kcal = kj_to_kcal(fact.energy_kj)
        conversion_note = f"原始标注能量 {round(fact.energy_kj, 1)} kJ ÷ 4.184 = {base_kcal} kcal（确定性换算）"
    elif fact.energy_kcal is not None and fact.energy_kcal >= 0:
        base_kcal = round(fact.energy_kcal, 1)
        conversion_note = f"直接采用标签标注 {base_kcal} kcal"
    else:
        # 使用 4-4-9 宏量供能公式兜底估算
        p = fact.protein_g or 0.0
        c = fact.carbs_g or 0.0
        f = fact.fat_g or 0.0
        base_kcal = round(p * 4.0 + c * 4.0 + f * 9.0, 1)
        conversion_note = f"标签未清晰标出能量，由三大营养素按 4-4-9 公式确定性推算为 {base_kcal} kcal"

    per_100 = MacroTotals(
        calories_kcal=round(base_kcal * scale_to_100, 1),
        protein_g=round((fact.protein_g or 0.0) * scale_to_100, 1),
        carbs_g=round((fact.carbs_g or 0.0) * scale_to_100, 1),
        fat_g=round((fact.fat_g or 0.0) * scale_to_100, 1),
        fiber_g=round((fact.fiber_g or 0.0) * scale_to_100, 1),
        sodium_mg=round((fact.sodium_mg or 0.0) * scale_to_100, 1),
    )

    portion_factor = resolved_portion / 100.0
    portion_macros = scale_macros(per_100, portion_factor)
    return per_100, portion_macros, round(resolved_net, 1), round(resolved_portion, 1), conversion_note


def scale_macros(per_100g: MacroTotals, factor: float) -> MacroTotals:
    f = max(0.0, factor)
    return MacroTotals(
        calories_kcal=round(per_100g.calories_kcal * f, 1),
        protein_g=round(per_100g.protein_g * f, 1),
        carbs_g=round(per_100g.carbs_g * f, 1),
        fat_g=round(per_100g.fat_g * f, 1),
        fiber_g=round(per_100g.fiber_g * f, 1),
        sodium_mg=round(per_100g.sodium_mg * f, 1),
    )


def check_allergens_and_restrictions(
    user_allergens: list[str],
    user_restrictions: list[str],
    candidate_texts: list[tuple[str, str]],
) -> list[AllergenAlert]:
    """硬规则过敏原与忌口红线拦截。

    candidate_texts: [(来源项名称, 待检查文本), ...]
    """
    catalog = _load_allergen_catalog()
    alias_map: dict[str, list[str]] = {}
    for entry in catalog:
        canonical = entry["name"]
        aliases = [canonical] + entry.get("aliases", [])
        alias_map[canonical] = aliases
        for al in aliases:
            alias_map.setdefault(al, aliases)

    alerts: list[AllergenAlert] = []
    seen_keys: set[tuple[str, str, str]] = set()

    def _scan_group(targets: list[str], severity: str, prefix: str) -> None:
        for target in targets:
            t_clean = target.strip()
            if not t_clean:
                continue
            keywords = alias_map.get(t_clean, [t_clean])
            for source_item, text in candidate_texts:
                haystack = text.lower()
                for kw in keywords:
                    kw_clean = kw.strip().lower()
                    if not kw_clean:
                        continue
                    if kw_clean in haystack:
                        dedup = (t_clean, kw, source_item)
                        if dedup in seen_keys:
                            continue
                        seen_keys.add(dedup)
                        alerts.append(
                            AllergenAlert(
                                allergen=t_clean,
                                matched_term=kw,
                                source_item=source_item,
                                severity="high" if severity == "high" else "medium",
                                message=f"{prefix}命中「{t_clean}」（在「{source_item}」中检出关键词「{kw}」）",
                            )
                        )
                        break

    _scan_group(user_allergens, "high", "过敏原红线")
    _scan_group(user_restrictions, "medium", "个人忌口提示")
    return alerts


def evaluate_meal_risk(
    totals: MacroTotals,
    target_calories: int,
    goal: str,
    allergen_alerts: list[AllergenAlert],
) -> tuple[str, str, float]:
    """基于个人目标、热量占比与过敏原红线评估本餐交通灯等级。"""
    share_pct = round((totals.calories_kcal / max(target_calories, 1)) * 100.0, 1)

    if any(a.severity == "high" for a in allergen_alerts):
        return "red", f"检出 {len(allergen_alerts)} 项个人过敏原/忌口预警，建议避免食用或核实配料", share_pct

    reasons: list[str] = []
    level = "green"

    if share_pct >= 55:
        level = "red"
        reasons.append(f"单餐热量占全天目标 {share_pct}%，明显偏高")
    elif share_pct >= 42:
        level = "yellow"
        reasons.append(f"单餐热量占全天目标 {share_pct}%，建议下一餐适当清淡")

    if totals.sodium_mg >= 1200:
        level = "red" if level == "red" or totals.sodium_mg >= 1600 else "yellow"
        reasons.append(f"钠估算约 {round(totals.sodium_mg)}mg，偏咸需注意控盐")

    if goal == "sugar_control" and totals.carbs_g >= 75:
        level = "yellow" if level == "green" else level
        reasons.append(f"碳水 {totals.carbs_g}g，控糖人群建议搭配绿叶菜并控制精制主食")

    if goal == "fat_loss" and totals.fat_g >= 30:
        level = "yellow" if level == "green" else level
        reasons.append(f"脂肪 {totals.fat_g}g，减脂期建议减少烹调油或酱汁")

    if allergen_alerts and level == "green":
        level = "yellow"
        reasons.append("命中个人忌口提醒")

    if not reasons:
        summary = f"营养结构均衡，占今日目标热量 {share_pct}%，适合当前目标"
    else:
        summary = "；".join(reasons)
    return level, summary, share_pct


def evaluate_label_risk(
    per_100g: MacroTotals,
    fact: RawNutritionFact,
    ingredients_raw: list[str],
    goal: str,
    allergen_alerts: list[AllergenAlert],
    additive_risks: list[str],
) -> tuple[str, int, str, list[str]]:
    """综合营养密度、反式脂肪/高糖/高钠、添加剂与过敏原计算配料表红黄绿灯及 0-100 健康分。"""
    score = 92
    flags: list[str] = []
    joined_ing = " ".join(ingredients_raw)

    # 1. 过敏原一票红灯
    high_allergen = any(a.severity == "high" for a in allergen_alerts)
    if high_allergen:
        score -= 45
        flags.append("命中个人过敏原红线")

    # 2. 反式脂肪/氢化油检测
    trans_keywords = ["氢化植物油", "植脂末", "人造奶油", "代可可脂", "起酥油", "精炼植物油(部分氢化)"]
    has_trans_kw = any(kw in joined_ing for kw in trans_keywords)
    if (fact.trans_fat_g and fact.trans_fat_g > 0) or has_trans_kw:
        score -= 22
        flags.append("含反式脂肪或氢化油脂风险成分")

    # 3. 高钠判断（参考 GB 28050 与营养素参考值，>=600mg/100g 属于高钠）
    if per_100g.sodium_mg >= 800:
        score -= 18
        flags.append(f"高钠食品（{round(per_100g.sodium_mg)}mg/100g）")
    elif per_100g.sodium_mg >= 500:
        score -= 10
        flags.append(f"钠偏高（{round(per_100g.sodium_mg)}mg/100g）")

    # 4. 高糖/精制糖判断
    sugar_g = fact.sugar_g if fact.sugar_g is not None else 0.0
    front_ingredients = " ".join(ingredients_raw[:3])
    sugar_front = any(k in front_ingredients for k in ["白砂糖", "果葡糖浆", "麦芽糖浆", "冰糖", "红糖"])
    if sugar_g >= 15 or sugar_front:
        penalty = 22 if goal in ("sugar_control", "fat_loss") else 14
        score -= penalty
        flags.append("游离糖/添加糖偏高" if not sugar_front else "配料表前三位含添加糖")
    elif sugar_g >= 8:
        score -= 8
        flags.append(f"含一定添加糖（约 {round(sugar_g, 1)}g/100g）")

    # 5. 高热量/高脂肪密度
    if per_100g.calories_kcal >= 450:
        score -= 12 if goal == "fat_loss" else 7
        flags.append(f"高能量密度（{round(per_100g.calories_kcal)} kcal/100g）")
    if per_100g.fat_g >= 25:
        score -= 10
        flags.append(f"高脂肪（{round(per_100g.fat_g, 1)}g/100g）")

    # 6. 添加剂风险扣分
    red_add = sum(1 for r in additive_risks if r == "red")
    yellow_add = sum(1 for r in additive_risks if r == "yellow")
    if red_add:
        score -= min(24, red_add * 12)
        flags.append(f"检出 {red_add} 项需重点关注添加剂")
    if yellow_add:
        score -= min(15, yellow_add * 5)

    # 7. 高蛋白 / 高膳食纤维加分
    if per_100g.protein_g >= 12:
        score += 6
        flags.append("高蛋白亮点")
    if per_100g.fiber_g >= 6:
        score += 6
        flags.append("高膳食纤维亮点")

    score = max(10, min(98, score))

    if high_allergen or score < 55:
        level = "red"
    elif score < 76 or allergen_alerts:
        level = "yellow"
    else:
        level = "green"

    if high_allergen:
        summary = "存在个人过敏原红线成分，不建议食用"
    elif level == "red":
        summary = "综合健康分偏低，含多项高糖/高钠/高脂或争议添加剂风险，建议少量尝鲜或更换替代品"
    elif level == "yellow":
        summary = "整体可适量食用，但需控制单次食用份量并留意配料中的糖钠或添加剂"
    else:
        summary = "配料表相对干净，营养密度友好，适合纳入日常膳食"

    return level, score, summary, flags
