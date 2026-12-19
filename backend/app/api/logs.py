"""饮食日志记账、今日营养看板与近 7 天热量趋势接口。"""
from datetime import date, timedelta
import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.profile import ensure_user_profile, serialize_profile
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.orm import MealLog, User
from app.models.schemas import (
    MacroTotals,
    MealLogCreate,
    MealLogResponse,
    TodayDashboardResponse,
    TrendPoint,
)


router = APIRouter(prefix="/api/logs", tags=["Logs"])


def _serialize_log(log: MealLog) -> MealLogResponse:
    try:
        items = json.loads(log.items_json or "[]")
    except json.JSONDecodeError:
        items = []
    return MealLogResponse(
        id=log.id,
        title=log.title,
        source_type=log.source_type,
        meal_slot=log.meal_slot,
        log_date=log.log_date,
        total_calories=round(log.total_calories, 1),
        protein_g=round(log.protein_g, 1),
        carbs_g=round(log.carbs_g, 1),
        fat_g=round(log.fat_g, 1),
        fiber_g=round(log.fiber_g, 1),
        sodium_mg=round(log.sodium_mg, 1),
        risk_level=log.risk_level,
        items=items,
        notes=log.notes,
        image_thumbnail=log.image_thumbnail,
        created_at=log.created_at,
    )


@router.post("", response_model=MealLogResponse, status_code=status.HTTP_201_CREATED)
def create_meal_log(
    payload: MealLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target_date = payload.log_date or date.today().isoformat()
    log = MealLog(
        user_id=current_user.id,
        title=payload.title.strip(),
        source_type=payload.source_type,
        meal_slot=payload.meal_slot,
        log_date=target_date,
        total_calories=round(payload.total_calories, 1),
        protein_g=round(payload.protein_g, 1),
        carbs_g=round(payload.carbs_g, 1),
        fat_g=round(payload.fat_g, 1),
        fiber_g=round(payload.fiber_g, 1),
        sodium_mg=round(payload.sodium_mg, 1),
        risk_level=payload.risk_level,
        items_json=json.dumps(payload.items, ensure_ascii=False),
        notes=payload.notes.strip(),
        image_thumbnail=payload.image_thumbnail,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return _serialize_log(log)


@router.get("/today", response_model=TodayDashboardResponse)
def get_today_dashboard(
    target_date: Optional[str] = Query(None, description="YYYY-MM-DD，默认今天"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    day_str = target_date or date.today().isoformat()
    profile = ensure_user_profile(current_user, db)
    logs = (
        db.query(MealLog)
        .filter(MealLog.user_id == current_user.id, MealLog.log_date == day_str)
        .order_by(MealLog.created_at.desc())
        .all()
    )

    consumed = MacroTotals(
        calories_kcal=round(sum(x.total_calories for x in logs), 1),
        protein_g=round(sum(x.protein_g for x in logs), 1),
        carbs_g=round(sum(x.carbs_g for x in logs), 1),
        fat_g=round(sum(x.fat_g for x in logs), 1),
        fiber_g=round(sum(x.fiber_g for x in logs), 1),
        sodium_mg=round(sum(x.sodium_mg for x in logs), 1),
    )

    slot_breakdown = {"breakfast": 0.0, "lunch": 0.0, "dinner": 0.0, "snack": 0.0}
    for x in logs:
        key = x.meal_slot if x.meal_slot in slot_breakdown else "snack"
        slot_breakdown[key] = round(slot_breakdown[key] + x.total_calories, 1)

    remaining = round(profile.target_calories - consumed.calories_kcal, 1)
    progress_pct = round((consumed.calories_kcal / max(profile.target_calories, 1)) * 100.0, 1)

    return TodayDashboardResponse(
        date=day_str,
        profile=serialize_profile(profile),
        consumed=consumed,
        remaining_calories=remaining,
        progress_pct=progress_pct,
        slot_breakdown=slot_breakdown,
        logs=[_serialize_log(x) for x in logs],
    )


@router.get("/trend", response_model=list[TrendPoint])
def get_calorie_trend(
    days: int = Query(7, ge=3, le=30),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = ensure_user_profile(current_user, db)
    today = date.today()
    start_day = today - timedelta(days=days - 1)
    day_list = [start_day + timedelta(days=i) for i in range(days)]
    day_strs = [d.isoformat() for d in day_list]

    logs = (
        db.query(MealLog)
        .filter(
            MealLog.user_id == current_user.id,
            MealLog.log_date >= day_strs[0],
            MealLog.log_date <= day_strs[-1],
        )
        .all()
    )

    agg: dict[str, dict[str, float]] = {
        ds: {"cal": 0.0, "pro": 0.0, "carb": 0.0, "fat": 0.0} for ds in day_strs
    }
    for x in logs:
        if x.log_date in agg:
            agg[x.log_date]["cal"] += x.total_calories
            agg[x.log_date]["pro"] += x.protein_g
            agg[x.log_date]["carb"] += x.carbs_g
            agg[x.log_date]["fat"] += x.fat_g

    points: list[TrendPoint] = []
    for d in day_list:
        ds = d.isoformat()
        bucket = agg[ds]
        points.append(
            TrendPoint(
                date=ds,
                label=f"{d.month}/{d.day}",
                calories=round(bucket["cal"], 1),
                protein_g=round(bucket["pro"], 1),
                carbs_g=round(bucket["carb"], 1),
                fat_g=round(bucket["fat"], 1),
                target_calories=profile.target_calories,
            )
        )
    return points


@router.delete("/{log_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meal_log(
    log_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    log = (
        db.query(MealLog)
        .filter(MealLog.id == log_id, MealLog.user_id == current_user.id)
        .first()
    )
    if not log:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="饮食记录不存在")
    db.delete(log)
    db.commit()
