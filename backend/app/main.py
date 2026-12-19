"""NutriLens AI (食光镜) FastAPI 应用入口。"""
from contextlib import asynccontextmanager
from datetime import date, timedelta
import json

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analyze, auth, chat, logs, profile
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models.orm import HealthProfile, MealLog, User
from app.models.schemas import HealthProfileUpdate
from app.services.nutrition_calc import compute_profile_targets
from app.services.rag_engine import rag_engine


def _seed_demo_accounts() -> None:
    """首次启动时预置两个带典型健康档案的演示账号，方便调试与答辩直接登录展示。"""
    db = SessionLocal()
    try:
        demo_specs = [
            {
                "username": "demo_fit",
                "password": "demo123456",
                "nickname": "林清禾（减脂演示号）",
                "profile": HealthProfileUpdate(
                    gender="female",
                    age=23,
                    height_cm=165.0,
                    weight_kg=56.0,
                    activity_level="light",
                    goal="fat_loss",
                    allergens=["乳制品/乳糖", "花生"],
                    dietary_restrictions=["辛辣"],
                ),
                "seed_logs": True,
            },
            {
                "username": "demo_sugar",
                "password": "demo123456",
                "nickname": "周明远（控糖演示号）",
                "profile": HealthProfileUpdate(
                    gender="male",
                    age=26,
                    height_cm=176.0,
                    weight_kg=74.0,
                    activity_level="moderate",
                    goal="sugar_control",
                    allergens=["海鲜/甲壳类"],
                    dietary_restrictions=["咖啡因"],
                ),
                "seed_logs": False,
            },
        ]

        today = date.today()
        for spec in demo_specs:
            existing = db.query(User).filter(User.username == spec["username"]).first()
            if existing:
                continue
            user = User(
                username=spec["username"],
                nickname=spec["nickname"],
                password_hash=hash_password(spec["password"]),
            )
            db.add(user)
            db.flush()

            p_in: HealthProfileUpdate = spec["profile"]
            targets = compute_profile_targets(p_in)
            db.add(
                HealthProfile(
                    user_id=user.id,
                    gender=p_in.gender,
                    age=p_in.age,
                    height_cm=p_in.height_cm,
                    weight_kg=p_in.weight_kg,
                    activity_level=p_in.activity_level,
                    goal=p_in.goal,
                    allergens_json=json.dumps(p_in.allergens, ensure_ascii=False),
                    dietary_restrictions_json=json.dumps(
                        p_in.dietary_restrictions, ensure_ascii=False
                    ),
                    **targets,
                )
            )

            if spec["seed_logs"]:
                # 为主演示号生成近 6 天与今日早午餐样本记录，让看板与趋势图开箱即有真实数据感
                sample_history = [
                    (5, "轻食鸡肉沙拉 + 杂粮饭", "lunch", 1380, 92, 148, 42, "green"),
                    (4, "番茄炒蛋配米饭与蒜蓉西兰花", "dinner", 1510, 84, 175, 49, "green"),
                    (3, "牛肉拉面 + 卤蛋 + 无糖乌龙茶", "lunch", 1620, 78, 198, 52, "yellow"),
                    (2, "香煎鸡胸肉配烤红薯与生菜", "lunch", 1410, 102, 154, 38, "green"),
                    (1, "清蒸鲈鱼 + 糙米饭 + 凉拌黄瓜", "dinner", 1465, 96, 162, 43, "green"),
                ]
                for delta_days, title, slot, cal, pro, carb, fat, risk in sample_history:
                    db.add(
                        MealLog(
                            user_id=user.id,
                            title=title,
                            source_type="meal",
                            meal_slot=slot,
                            log_date=(today - timedelta(days=delta_days)).isoformat(),
                            total_calories=cal,
                            protein_g=pro,
                            carbs_g=carb,
                            fat_g=fat,
                            fiber_g=16.0,
                            sodium_mg=1450.0,
                            risk_level=risk,
                            items_json="[]",
                            notes="演示预置历史记录",
                        )
                    )

                # 今日两顿已记餐食（留出晚餐预算供演示追问）
                today_str = today.isoformat()
                db.add_all(
                    [
                        MealLog(
                            user_id=user.id,
                            title="全麦吐司 + 水煮蛋 + 无糖豆浆",
                            source_type="meal",
                            meal_slot="breakfast",
                            log_date=today_str,
                            total_calories=342.0,
                            protein_g=21.5,
                            carbs_g=38.2,
                            fat_g=10.8,
                            fiber_g=5.2,
                            sodium_mg=390.0,
                            risk_level="green",
                            items_json=json.dumps(
                                [
                                    {"name": "全麦面包", "grams": 65, "calories_kcal": 159.9},
                                    {"name": "水煮鸡蛋", "grams": 60, "calories_kcal": 86.4},
                                    {"name": "无糖豆浆", "grams": 300, "calories_kcal": 95.7},
                                ],
                                ensure_ascii=False,
                            ),
                            notes="高蛋白低糖早餐，饱腹感良好",
                        ),
                        MealLog(
                            user_id=user.id,
                            title="香煎鸡胸肉 + 蒜蓉西兰花 + 糙米饭",
                            source_type="meal",
                            meal_slot="lunch",
                            log_date=today_str,
                            total_calories=518.0,
                            protein_g=46.2,
                            carbs_g=52.4,
                            fat_g=12.6,
                            fiber_g=7.8,
                            sodium_mg=680.0,
                            risk_level="green",
                            items_json=json.dumps(
                                [
                                    {"name": "香煎鸡胸肉", "grams": 150, "calories_kcal": 199.5},
                                    {"name": "糙米饭", "grams": 180, "calories_kcal": 199.8},
                                    {"name": "蒜蓉西兰花", "grams": 220, "calories_kcal": 118.7},
                                ],
                                ensure_ascii=False,
                            ),
                            notes="碳蛋脂比例均衡，适合减脂目标",
                        ),
                    ]
                )
        db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _seed_demo_accounts()
    rag_engine.initialize()
    yield


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(analyze.router)
app.include_router(logs.router)
app.include_router(chat.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.app_name,
        "model": settings.llm_model,
        "vision_model": settings.effective_vision_model,
        "llm_configured": bool(
            settings.llm_api_key.strip() and settings.llm_api_key.strip() != "your_api_key_here"
        ),
        "rag": rag_engine.get_stats(),
    }
