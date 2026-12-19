"""双模式多模态分析编排管线：Vision 结构化抽取 -> RAG 混合检索校准 -> 确定性计算与风控校验。"""
from __future__ import annotations

import json
from typing import Optional

from sqlalchemy.orm import Session

from app.models.orm import HealthProfile, ScanRecord, User
from app.models.schemas import (
    AnalyzedMealItem,
    LabelAnalysisResponse,
    LabelVisionOutput,
    MealAnalysisResponse,
    MealVisionOutput,
)
from app.services.llm_client import llm_client, prepare_multi_image_assets
from app.services.nutrition_calc import (
    apply_diners_portion,
    check_allergens_and_restrictions,
    compute_label_macros,
    evaluate_label_risk,
    evaluate_meal_risk,
    sum_meal_totals,
)
from app.services.rag_engine import rag_engine


GOAL_LABELS = {
    "fat_loss": "减脂塑形",
    "muscle_gain": "增肌高蛋白",
    "sugar_control": "控糖低GI",
    "balanced": "日常均衡健康",
}


def _profile_context_text(profile: HealthProfile) -> str:
    allergens = json.loads(profile.allergens_json or "[]")
    restrictions = json.loads(profile.dietary_restrictions_json or "[]")
    return (
        f"健康目标：{GOAL_LABELS.get(profile.goal, profile.goal)}；"
        f"每日目标热量：{profile.target_calories} kcal（蛋白 {profile.target_protein_g}g / 碳水 {profile.target_carbs_g}g / 脂肪 {profile.target_fat_g}g）；"
        f"过敏原：{('、'.join(allergens) if allergens else '无')}；"
        f"个人忌口：{('、'.join(restrictions) if restrictions else '无')}。"
    )


MEAL_SYSTEM_PROMPT = """你是专业注册营养师与中餐视觉膳食分析引擎。
请仔细观察用户上传的一张或多张餐食照片，识别本餐所有菜品、主食或饮品，估算每道菜品整盘/整份的可食部克重与每 100g 营养密度。

重要约束：
1. 必须严格输出一个合法 JSON 对象，禁止输出任何 JSON 之外的说明文字；所有中文字段值内部禁止出现英文双引号 "（如需强调请用「」），并保持每条 visual_evidence 精简在 25 字以内。
2. 【多图去重规则】如果用户上传了多张图片（如整桌全景 + 单道菜特写、不同角度拍摄），务必跨图比对合并，同一道菜绝对不要重复计数！
3. 【先看细节再命名（防识别不准）】对每道菜必须先在 visual_evidence 中客观描述可见食材、颜色、切法与酱汁形态（如“红亮汤汁中见白豆腐块与牛肉末、表面撒青蒜”），再据此给出最准确的中国常见菜名，不要仅凭模糊印象胡乱套用高频菜名。
4. 【自动判断用餐人数与共享范围】仔细观察画面里的米饭碗数、筷子/勺子副数、茶杯/饮品杯数、菜盘规格及总菜量：
   - 若明显是多人桌餐/聚餐（例如 3 碗饭、多双筷子、3 道以上大盘共享炒菜或火锅），请在 detected_diners 中填写真实推测的用餐人数（1~12），并在 diners_reasoning 中说明视觉依据；若只有单人餐盘/盖浇饭/单人轻食碗则为 1。
   - 若用户在提示中已明确说明用餐人数，请严格采纳用户指定人数。
   - 对每道菜：estimated_grams 一律填写「画面中该菜品整盘/整份的总克重」（不要自行除以人数，由后端确定性引擎按人数均摊）；同时用 is_shared 标明该项是多人共享大菜（true）还是单人独享份（false，例如单独拍到自己面前的一碗米饭或自己喝的一杯饮品；注意若桌上有 3 碗米饭并合并记为 1 项总克重，则 is_shared 应为 true）。
5. ingredients_guessed 中请列出该菜品常见隐含原料（如“花生”“牛奶”“鸡蛋”“小麦粉”“酱油”等），便于后端过敏原红线引擎校验。
6. JSON 必须符合以下字段结构：
{
  "meal_title": "本餐简短概括名称，如 两人桌餐：宫保鸡丁配番茄炒蛋",
  "meal_slot_guess": "breakfast | lunch | dinner | snack",
  "detected_diners": 2,
  "diners_reasoning": "画面中可见 2 碗米饭、2 双筷子及 3 道中盘热菜，判断为 2 人共享桌餐",
  "items": [
    {
      "visual_evidence": "浅色瓷盘盛装切丁鸡肉、花生仁、黄瓜丁与干辣椒段，表面有红亮糖醋汁",
      "name": "宫保鸡丁",
      "estimated_grams": 280,
      "is_shared": true,
      "kcal_per_100g": 182,
      "protein_per_100g": 12.8,
      "carbs_per_100g": 9.4,
      "fat_per_100g": 10.6,
      "fiber_per_100g": 1.2,
      "sodium_mg_per_100g": 680,
      "cooking_method": "爆炒",
      "ingredients_guessed": ["鸡肉", "花生", "黄瓜", "干辣椒", "植物油"],
      "confidence": 0.9
    }
  ],
  "visual_notes": "对整体烹调油量、蔬菜占比与单人份量的一句话观察",
  "dietary_advice": ["结合用户健康目标和单人实际摄入量给出 2-3 条可执行建议"]
}"""


LABEL_SYSTEM_PROMPT = """你是专业食品安全与营养标签视觉解析引擎（熟悉中国 GB 28050 与 GB 7718 规范）。
请准确读取一张或多张图片中的食品包装名称、净含量、配料表全文（按配料表先后顺序拆分为中文数组）以及营养成分表数据。

重要约束：
1. 必须严格输出一个合法 JSON 对象，禁止输出额外解释文字；中文字段值内部禁止使用英文双引号 "（请改用「」）。
2. 【多图信息融合】如果用户上传了多张图片（如正面包装品名净含量 + 背面配料表 + 侧面营养成分表），请综合所有图片补全完整字段，不要遗漏任何一张图中的关键数据。
3. 营养成分表中的 energy_kj / energy_kcal 请严格照抄图片原文数字，不要自行心算换算（kJ 到 kcal 的换算由后端确定性引擎完成）。若某项图片中未标注或看不清，请填 null。
4. ingredients_raw 必须尽量完整保留配料表中的原词（包括括号内的添加剂名称与过敏原成分），确保后端国标 RAG 引擎和过敏原红线引擎能准确检索。
5. JSON 必须符合以下字段结构：
{
  "product_name": "食品名称（看不清时按品类概括）",
  "net_weight_g": 120,
  "ingredients_raw": ["小麦粉", "白砂糖", "植物油", "全脂乳粉", "碳酸氢钠"],
  "nutrition_fact": {
    "basis_unit": "per_100g | per_100ml | per_serving",
    "serving_size_g": null,
    "energy_kj": 2050,
    "energy_kcal": null,
    "protein_g": 7.5,
    "fat_g": 21.0,
    "trans_fat_g": 0.0,
    "carbs_g": 65.0,
    "sugar_g": 18.0,
    "sodium_mg": 420,
    "fiber_g": 2.5
  },
  "label_claims": ["标签上醒目的宣传语，如 0反式脂肪、高蛋白、低糖"],
  "summary_advice": ["结合用户健康目标给出 2-3 条选购或食用建议"]
}"""


async def run_meal_analysis_pipeline(
    raw_images: list[bytes],
    user_note: str,
    diners_override: Optional[int],
    user: User,
    profile: HealthProfile,
    db: Session,
) -> MealAnalysisResponse:
    """模式 A 完整编排：多图预处理 -> 视觉抽取与人数判断 -> 食物库校准 -> 确定性人均折算与风控 -> 入库。"""
    main_data_urls, thumb_data_url = prepare_multi_image_assets(raw_images)

    diners_hint = (
        f"用户已手动指定本次共 {diners_override} 人共同用餐（请严格按 {diners_override} 人判断 is_shared）。"
        if diners_override and diners_override >= 1
        else "用户未指定用餐人数，请根据画面中的饭碗、筷子、杯具、餐盘大小与菜量自动判断用餐人数（detected_diners）。"
    )

    user_prompt = (
        f"用户信息：{_profile_context_text(profile)}\n"
        f"本次共上传 {len(main_data_urls)} 张餐食图片（如有多角度/特写请合并去重，切勿重复计算同一道菜）。\n"
        f"用餐人数提示：{diners_hint}\n"
        f"用户补充说明：{user_note.strip() or '无'}\n"
        "请仔细观察所有图片并输出结构化 JSON。"
    )

    vision: MealVisionOutput = await llm_client.vision_structured_extract(
        image_data_urls=main_data_urls,
        system_prompt=MEAL_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=MealVisionOutput,
    )

    # 若用户提前指定了人数则强制采纳，否则采用多模态模型根据餐具/菜量推断的人数
    effective_diners = (
        max(1, min(20, int(diners_override)))
        if diners_override and diners_override >= 1
        else max(1, min(20, int(vision.detected_diners)))
    )
    diners_reasoning = (
        f"已按你指定的 {effective_diners} 人用餐均摊共享菜品"
        if diners_override and diners_override >= 1
        else (vision.diners_reasoning or f"根据画面餐具与菜量自动推测为 {effective_diners} 人用餐")
    )

    # 结合本地中国食物成分表校准每 100g 密度，并用确定性引擎按人数折算单人真实营养值
    analyzed_items: list[AnalyzedMealItem] = []
    candidate_texts: list[tuple[str, str]] = []
    dish_names: list[str] = []

    for raw_item in vision.items:
        dish_names.append(raw_item.name)
        ref = rag_engine.match_food_reference(raw_item.name)
        if ref:
            kcal_100 = round(ref["kcal"] * 0.7 + raw_item.kcal_per_100g * 0.3, 1)
            pro_100 = round(ref["protein"] * 0.7 + raw_item.protein_per_100g * 0.3, 1)
            carb_100 = round(ref["carbs"] * 0.7 + raw_item.carbs_per_100g * 0.3, 1)
            fat_100 = round(ref["fat"] * 0.7 + raw_item.fat_per_100g * 0.3, 1)
            fib_100 = round(ref["fiber"] * 0.7 + raw_item.fiber_per_100g * 0.3, 1)
            sod_100 = round(ref["sodium_mg"] * 0.7 + raw_item.sodium_mg_per_100g * 0.3, 1)
            matched_food_name: Optional[str] = ref["name"]
        else:
            kcal_100 = raw_item.kcal_per_100g
            pro_100 = raw_item.protein_per_100g
            carb_100 = raw_item.carbs_per_100g
            fat_100 = raw_item.fat_per_100g
            fib_100 = raw_item.fiber_per_100g
            sod_100 = raw_item.sodium_mg_per_100g
            matched_food_name = None

        table_grams = round(raw_item.estimated_grams, 1)
        is_shared = bool(raw_item.is_shared) if effective_diners > 1 else False

        draft = AnalyzedMealItem(
            name=raw_item.name,
            visual_evidence=raw_item.visual_evidence,
            table_grams=table_grams,
            is_shared=is_shared,
            grams=table_grams,
            kcal_per_100g=kcal_100,
            protein_per_100g=pro_100,
            carbs_per_100g=carb_100,
            fat_per_100g=fat_100,
            fiber_per_100g=fib_100,
            sodium_mg_per_100g=sod_100,
            calories_kcal=0.0,
            protein_g=0.0,
            carbs_g=0.0,
            fat_g=0.0,
            fiber_g=0.0,
            sodium_mg=0.0,
            cooking_method=raw_item.cooking_method,
            ingredients_guessed=raw_item.ingredients_guessed,
            rag_matched_food=matched_food_name,
            confidence=raw_item.confidence,
        )
        analyzed_items.append(apply_diners_portion(draft, effective_diners))
        candidate_texts.append(
            (raw_item.name, f"{raw_item.name} {' '.join(raw_item.ingredients_guessed)}")
        )

    totals = sum_meal_totals(analyzed_items)
    user_allergens = json.loads(profile.allergens_json or "[]")
    user_restrictions = json.loads(profile.dietary_restrictions_json or "[]")
    allergen_alerts = check_allergens_and_restrictions(
        user_allergens, user_restrictions, candidate_texts
    )

    risk_level, risk_summary, daily_share_pct = evaluate_meal_risk(
        totals=totals,
        target_calories=profile.target_calories,
        goal=profile.goal,
        allergen_alerts=allergen_alerts,
    )

    rag_query = f"{' '.join(dish_names)} {GOAL_LABELS.get(profile.goal, '')} 控油 控盐"
    citations = rag_engine.hybrid_search(
        query=rag_query,
        top_k=5,
        categories={"food_nutrition", "dietary_guideline"},
    )

    payload_dict = {
        "scan_id": 0,
        "meal_title": vision.meal_title or "餐食分析",
        "meal_slot": vision.meal_slot_guess,
        "image_count": len(main_data_urls),
        "detected_diners": vision.detected_diners,
        "diners_count": effective_diners,
        "diners_reasoning": diners_reasoning,
        "risk_level": risk_level,
        "risk_summary": risk_summary,
        "items": [it.model_dump() for it in analyzed_items],
        "totals": totals.model_dump(),
        "daily_share_pct": daily_share_pct,
        "allergen_alerts": [a.model_dump() for a in allergen_alerts],
        "visual_notes": vision.visual_notes,
        "dietary_advice": vision.dietary_advice,
        "citations": [c.model_dump() for c in citations],
        "image_thumbnail": thumb_data_url,
    }

    record = ScanRecord(
        user_id=user.id,
        scan_type="meal",
        title=payload_dict["meal_title"],
        risk_level=risk_level,
        result_json=json.dumps(payload_dict, ensure_ascii=False),
        image_thumbnail=thumb_data_url,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    payload_dict["scan_id"] = record.id
    record.result_json = json.dumps(payload_dict, ensure_ascii=False)
    db.commit()

    return MealAnalysisResponse.model_validate(payload_dict)


async def run_label_analysis_pipeline(
    raw_images: list[bytes],
    portion_g: Optional[float],
    user: User,
    profile: HealthProfile,
    db: Session,
) -> LabelAnalysisResponse:
    """模式 B 完整编排：多图融合识读配料表与营养表 -> GB 2760 RAG 检索 -> 确定性换算 & 过敏原拦截 -> 入库。"""
    main_data_urls, thumb_data_url = prepare_multi_image_assets(raw_images)

    user_prompt = (
        f"用户信息：{_profile_context_text(profile)}\n"
        f"本次共上传 {len(main_data_urls)} 张食品包装图片（可能分别包含正面品名净含量、背面配料表、侧面营养成分表），"
        "请跨图综合提取完整信息并输出结构化 JSON。"
    )

    vision: LabelVisionOutput = await llm_client.vision_structured_extract(
        image_data_urls=main_data_urls,
        system_prompt=LABEL_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=LabelVisionOutput,
    )

    per_100g, portion_macros, resolved_net, resolved_portion, conversion_note = compute_label_macros(
        fact=vision.nutrition_fact,
        net_weight_g=vision.net_weight_g,
        portion_g=portion_g,
    )

    additive_findings, citations = rag_engine.match_additives_in_ingredients(vision.ingredients_raw)

    user_allergens = json.loads(profile.allergens_json or "[]")
    user_restrictions = json.loads(profile.dietary_restrictions_json or "[]")
    candidate_texts = [(ing, ing) for ing in vision.ingredients_raw]
    candidate_texts.append((vision.product_name, vision.product_name))
    allergen_alerts = check_allergens_and_restrictions(
        user_allergens, user_restrictions, candidate_texts
    )

    risk_level, risk_score, risk_summary, flags = evaluate_label_risk(
        per_100g=per_100g,
        fact=vision.nutrition_fact,
        ingredients_raw=vision.ingredients_raw,
        goal=profile.goal,
        allergen_alerts=allergen_alerts,
        additive_risks=[a.risk_level for a in additive_findings],
    )

    payload_dict = {
        "scan_id": 0,
        "product_name": vision.product_name or "预包装食品",
        "image_count": len(main_data_urls),
        "net_weight_g": resolved_net,
        "portion_g": resolved_portion,
        "risk_level": risk_level,
        "risk_score": risk_score,
        "risk_summary": risk_summary,
        "ingredients_raw": vision.ingredients_raw,
        "per_100g_macros": per_100g.model_dump(),
        "portion_macros": portion_macros.model_dump(),
        "energy_conversion_note": conversion_note,
        "flags": flags,
        "additive_findings": [a.model_dump() for a in additive_findings],
        "allergen_alerts": [a.model_dump() for a in allergen_alerts],
        "summary_advice": vision.summary_advice,
        "citations": [c.model_dump() for c in citations],
        "image_thumbnail": thumb_data_url,
    }

    record = ScanRecord(
        user_id=user.id,
        scan_type="label",
        title=payload_dict["product_name"],
        risk_level=risk_level,
        result_json=json.dumps(payload_dict, ensure_ascii=False),
        image_thumbnail=thumb_data_url,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    payload_dict["scan_id"] = record.id
    record.result_json = json.dumps(payload_dict, ensure_ascii=False)
    db.commit()

    return LabelAnalysisResponse.model_validate(payload_dict)
