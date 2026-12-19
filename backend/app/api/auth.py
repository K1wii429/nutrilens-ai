"""账号注册、登录与当前用户信息接口（JWT 鉴权）。"""
import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.models.orm import HealthProfile, User
from app.models.schemas import (
    AuthResponse,
    HealthProfileUpdate,
    LoginRequest,
    RegisterRequest,
    UserPublic,
)
from app.services.nutrition_calc import compute_profile_targets


router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    exists = db.query(User).filter(User.username == payload.username).first()
    if exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="该用户名已被注册，请换一个用户名",
        )

    user = User(
        username=payload.username,
        nickname=payload.nickname.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()

    default_profile = HealthProfileUpdate()
    targets = compute_profile_targets(default_profile)
    profile = HealthProfile(
        user_id=user.id,
        gender=default_profile.gender,
        age=default_profile.age,
        height_cm=default_profile.height_cm,
        weight_kg=default_profile.weight_kg,
        activity_level=default_profile.activity_level,
        goal=default_profile.goal,
        allergens_json=json.dumps([], ensure_ascii=False),
        dietary_restrictions_json=json.dumps([], ensure_ascii=False),
        **targets,
    )
    db.add(profile)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.username)
    return AuthResponse(
        access_token=token,
        user=UserPublic(
            id=user.id,
            username=user.username,
            nickname=user.nickname,
            created_at=user.created_at,
        ),
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username.strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="用户名或密码错误",
        )

    token = create_access_token(user.id, user.username)
    return AuthResponse(
        access_token=token,
        user=UserPublic(
            id=user.id,
            username=user.username,
            nickname=user.nickname,
            created_at=user.created_at,
        ),
    )


@router.get("/me", response_model=UserPublic)
def get_me(current_user: User = Depends(get_current_user)):
    return UserPublic(
        id=current_user.id,
        username=current_user.username,
        nickname=current_user.nickname,
        created_at=current_user.created_at,
    )
