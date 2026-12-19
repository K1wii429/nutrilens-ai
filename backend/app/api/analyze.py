"""双模式多模态拍照分析、克重确定性重算与扫描历史接口。"""
import json
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.api.profile import ensure_user_profile
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.orm import ScanRecord, User
from app.models.schemas import (
    LabelAnalysisResponse,
    MealAnalysisResponse,
    RecalculateLabelRequest,
    RecalculateLabelResponse,
    RecalculateMealRequest,
    RecalculateMealResponse,
    ScanHistoryItem,
)
from app.services.nutrition_calc import (
    apply_diners_portion,
    check_allergens_and_restrictions,
    evaluate_meal_risk,
    scale_macros,
    scale_meal_item,
    sum_meal_totals,
)
from app.services.pipelines import run_label_analysis_pipeline, run_meal_analysis_pipeline
from app.services.rag_engine import rag_engine


router = APIRouter(prefix="/api/analyze", tags=["Analyze"])
MAX_IMAGE_BYTES = 12 * 1024 * 1024  # 单张上限 12 MB
MAX_IMAGES_PER_SCAN = 6


async def _read_image_uploads(files: list[UploadFile]) -> list[bytes]:
    if not files:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="请至少上传一张图片")
    if len(files) > MAX_IMAGES_PER_SCAN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"单次最多上传 {MAX_IMAGES_PER_SCAN} 张图片，请精简后再试",
        )
    result: list[bytes] = []
    for f in files:
        content = await f.read()
        if not content:
            continue
        if len(content) > MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"图片 {f.filename or ''} 超过 12MB 限制，请压缩后再上传",
            )
        result.append(content)
    if not result:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="上传图片内容为空")
    return result


@router.post("/meal", response_model=MealAnalysisResponse)
async def analyze_meal(
    files: list[UploadFile] = File(...),
    note: str = Form(""),
    diners: Optional[int] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_images = await _read_image_uploads(files)
    profile = ensure_user_profile(current_user, db)
    return await run_meal_analysis_pipeline(
        raw_images=raw_images,
        user_note=note,
        diners_override=diners,
        user=current_user,
        profile=profile,
        db=db,
    )


@router.post("/label", response_model=LabelAnalysisResponse)
async def analyze_label(
    files: list[UploadFile] = File(...),
    portion_g: Optional[float] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_images = await _read_image_uploads(files)
    profile = ensure_user_profile(current_user, db)
    return await run_label_analysis_pipeline(
        raw_images=raw_images,
        portion_g=portion_g,
        user=current_user,
        profile=profile,
        db=db,
    )


@router.post("/recalculate/meal", response_model=RecalculateMealResponse)
def recalculate_meal(
    payload: RecalculateMealRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """前端调整用餐人数、共享/独享状态、修正菜名或微调单品克重后，由后端确定性引擎实时重算。"""
    profile = ensure_user_profile(current_user, db)
    recomputed_items = []

    for it in payload.items:
        current = it
        if payload.recalibrate_names:
            ref = rag_engine.match_food_reference(current.name)
            if ref:
                current = current.model_copy(
                    update={
                        "kcal_per_100g": float(ref["kcal"]),
                        "protein_per_100g": float(ref["protein"]),
                        "carbs_per_100g": float(ref["carbs"]),
                        "fat_per_100g": float(ref["fat"]),
                        "fiber_per_100g": float(ref["fiber"]),
                        "sodium_mg_per_100g": float(ref["sodium_mg"]),
                        "rag_matched_food": ref["name"],
                    }
                )
            else:
                current = current.model_copy(update={"rag_matched_food": None})

        if payload.recompute_from_diners:
            recomputed_items.append(apply_diners_portion(current, payload.diners_count))
        else:
            recomputed_items.append(scale_meal_item(current))

    totals = sum_meal_totals(recomputed_items)

    user_allergens = json.loads(profile.allergens_json or "[]")
    user_restrictions = json.loads(profile.dietary_restrictions_json or "[]")
    candidate_texts = [
        (it.name, f"{it.name} {' '.join(it.ingredients_guessed)}") for it in recomputed_items
    ]
    alerts = check_allergens_and_restrictions(user_allergens, user_restrictions, candidate_texts)
    risk_level, risk_summary, share_pct = evaluate_meal_risk(
        totals=totals,
        target_calories=profile.target_calories,
        goal=profile.goal,
        allergen_alerts=alerts,
    )
    return RecalculateMealResponse(
        diners_count=payload.diners_count,
        items=recomputed_items,
        totals=totals,
        daily_share_pct=share_pct,
        risk_level=risk_level,  # type: ignore[arg-type]
        risk_summary=risk_summary,
        allergen_alerts=alerts,
    )


@router.post("/recalculate/label", response_model=RecalculateLabelResponse)
def recalculate_label(
    payload: RecalculateLabelRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """前端调整食用份量（克）后，确定性按每 100g 营养密度重算份量营养。"""
    profile = ensure_user_profile(current_user, db)
    portion_macros = scale_macros(payload.per_100g_macros, payload.portion_g / 100.0)
    share_pct = round(
        (portion_macros.calories_kcal / max(profile.target_calories, 1)) * 100.0, 1
    )
    return RecalculateLabelResponse(
        portion_g=round(payload.portion_g, 1),
        portion_macros=portion_macros,
        daily_share_pct=share_pct,
    )


@router.get("/history", response_model=list[ScanHistoryItem])
def list_scan_history(
    limit: int = 20,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = (
        db.query(ScanRecord)
        .filter(ScanRecord.user_id == current_user.id)
        .order_by(ScanRecord.created_at.desc())
        .limit(min(max(limit, 1), 50))
        .all()
    )
    output: list[ScanHistoryItem] = []
    for r in records:
        try:
            parsed = json.loads(r.result_json)
        except json.JSONDecodeError:
            parsed = {}
        output.append(
            ScanHistoryItem(
                id=r.id,
                scan_type=r.scan_type,
                title=r.title,
                risk_level=r.risk_level,
                image_thumbnail=r.image_thumbnail,
                created_at=r.created_at,
                result=parsed,
            )
        )
    return output


@router.delete("/history/{scan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scan_record(
    scan_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = (
        db.query(ScanRecord)
        .filter(ScanRecord.id == scan_id, ScanRecord.user_id == current_user.id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="扫描记录不存在")
    db.delete(record)
    db.commit()


@router.get("/knowledge-stats")
def knowledge_stats():
    """展示当前 RAG 知识库与检索引擎运行状态（用于架构可视化展示）。"""
    return rag_engine.get_stats()
