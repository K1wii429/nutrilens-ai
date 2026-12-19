"""个人健康档案读取与更新接口（自动确定性重算 BMR/TDEE 与宏量营养素目标）。"""
import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.orm import HealthProfile, User
from app.models.schemas import HealthProfileResponse, HealthProfileUpdate
from app.services.nutrition_calc import compute_profile_targets


router = APIRouter(prefix="/api/profile", tags=["Profile"])


def ensure_user_profile(user: User, db: Session) -> HealthProfile:
    if user.profile:
        return user.profile
    default_p = HealthProfileUpdate()
    targets = compute_profile_targets(default_p)
    profile = HealthProfile(
        user_id=user.id,
        gender=default_p.gender,
        age=default_p.age,
        height_cm=default_p.height_cm,
        weight_kg=default_p.weight_kg,
        activity_level=default_p.activity_level,
        goal=default_p.goal,
        allergens_json="[]",
        dietary_restrictions_json="[]",
        **targets,
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def serialize_profile(profile: HealthProfile) -> HealthProfileResponse:
    return HealthProfileResponse(
        gender=profile.gender,  # type: ignore[arg-type]
        age=profile.age,
        height_cm=profile.height_cm,
        weight_kg=profile.weight_kg,
        activity_level=profile.activity_level,  # type: ignore[arg-type]
        goal=profile.goal,  # type: ignore[arg-type]
        allergens=json.loads(profile.allergens_json or "[]"),
        dietary_restrictions=json.loads(profile.dietary_restrictions_json or "[]"),
        bmr_kcal=profile.bmr_kcal,
        tdee_kcal=profile.tdee_kcal,
        target_calories=profile.target_calories,
        target_protein_g=profile.target_protein_g,
        target_carbs_g=profile.target_carbs_g,
        target_fat_g=profile.target_fat_g,
    )


@router.get("", response_model=HealthProfileResponse)
def get_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = ensure_user_profile(current_user, db)
    return serialize_profile(profile)


@router.put("", response_model=HealthProfileResponse)
def update_profile(
    payload: HealthProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = ensure_user_profile(current_user, db)
    targets = compute_profile_targets(payload)

    profile.gender = payload.gender
    profile.age = payload.age
    profile.height_cm = payload.height_cm
    profile.weight_kg = payload.weight_kg
    profile.activity_level = payload.activity_level
    profile.goal = payload.goal
    profile.allergens_json = json.dumps(payload.allergens, ensure_ascii=False)
    profile.dietary_restrictions_json = json.dumps(payload.dietary_restrictions, ensure_ascii=False)

    profile.bmr_kcal = targets["bmr_kcal"]
    profile.tdee_kcal = targets["tdee_kcal"]
    profile.target_calories = targets["target_calories"]
    profile.target_protein_g = targets["target_protein_g"]
    profile.target_carbs_g = targets["target_carbs_g"]
    profile.target_fat_g = targets["target_fat_g"]

    db.commit()
    db.refresh(profile)
    return serialize_profile(profile)
