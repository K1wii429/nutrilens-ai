"""API 请求/响应模型与大模型严格结构化输出 Schema。"""
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator


# ---------- 鉴权与用户 ----------

class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(..., min_length=6, max_length=64)
    nickname: str = Field(..., min_length=1, max_length=40)


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=50)
    password: str = Field(..., min_length=1, max_length=64)


class UserPublic(BaseModel):
    id: int
    username: str
    nickname: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


# ---------- 个人健康档案 ----------

GenderType = Literal["male", "female"]
ActivityType = Literal["sedentary", "light", "moderate", "active"]
GoalType = Literal["fat_loss", "muscle_gain", "sugar_control", "balanced"]


class HealthProfileUpdate(BaseModel):
    gender: GenderType = "female"
    age: int = Field(24, ge=12, le=100)
    height_cm: float = Field(165.0, ge=100.0, le=240.0)
    weight_kg: float = Field(58.0, ge=30.0, le=250.0)
    activity_level: ActivityType = "light"
    goal: GoalType = "fat_loss"
    allergens: list[str] = Field(default_factory=list)
    dietary_restrictions: list[str] = Field(default_factory=list)


class HealthProfileResponse(HealthProfileUpdate):
    bmr_kcal: int
    tdee_kcal: int
    target_calories: int
    target_protein_g: int
    target_carbs_g: int
    target_fat_g: int


# ---------- 通用结构：RAG 引用、过敏原预警、营养明细 ----------

class CitationItem(BaseModel):
    doc_id: str
    title: str
    category: str
    source: str
    snippet: str
    score: float = 0.0


class AllergenAlert(BaseModel):
    allergen: str
    matched_term: str
    source_item: str
    severity: Literal["high", "medium"] = "high"
    message: str


class MacroTotals(BaseModel):
    calories_kcal: float = 0.0
    protein_g: float = 0.0
    carbs_g: float = 0.0
    fat_g: float = 0.0
    fiber_g: float = 0.0
    sodium_mg: float = 0.0


# ---------- 模式 A：餐食拍照识别 ----------

class RawMealItemVision(BaseModel):
    """大模型视觉阶段输出的单道菜品（先输出视觉特征证据再判断菜名，提升中餐识别准确率）。"""
    visual_evidence: str = Field("", description="客观描述画面中该菜品的色泽、刀工、主料与配料形态")
    name: str = Field(..., description="菜品或食材中文名")
    estimated_grams: float = Field(150.0, ge=1.0, le=5000.0, description="画面中该菜品整盘/整份总克重")
    is_shared: bool = Field(True, description="多人用餐时是否为桌餐共享大菜（个人碗饭/个人饮品为 false）")
    kcal_per_100g: float = Field(120.0, ge=0.0, le=950.0)
    protein_per_100g: float = Field(5.0, ge=0.0, le=100.0)
    carbs_per_100g: float = Field(15.0, ge=0.0, le=100.0)
    fat_per_100g: float = Field(4.0, ge=0.0, le=100.0)
    fiber_per_100g: float = Field(1.5, ge=0.0, le=60.0)
    sodium_mg_per_100g: float = Field(200.0, ge=0.0, le=6000.0)
    cooking_method: str = Field("常规烹调")
    ingredients_guessed: list[str] = Field(default_factory=list)
    confidence: float = Field(0.85, ge=0.0, le=1.0)

    @field_validator(
        "estimated_grams",
        "kcal_per_100g",
        "protein_per_100g",
        "carbs_per_100g",
        "fat_per_100g",
        "fiber_per_100g",
        "sodium_mg_per_100g",
        "confidence",
        mode="before",
    )
    @classmethod
    def _coerce_none_numeric(cls, v, info):
        if v is None or v == "":
            defaults = {
                "estimated_grams": 150.0,
                "kcal_per_100g": 120.0,
                "protein_per_100g": 5.0,
                "carbs_per_100g": 15.0,
                "fat_per_100g": 4.0,
                "fiber_per_100g": 1.5,
                "sodium_mg_per_100g": 200.0,
                "confidence": 0.85,
            }
            return defaults.get(info.field_name, 0.0)
        return v

    @field_validator("visual_evidence", "cooking_method", mode="before")
    @classmethod
    def _coerce_none_str(cls, v, info):
        if v is None:
            return "常规烹调" if info.field_name == "cooking_method" else ""
        return str(v)

    @field_validator("ingredients_guessed", mode="before")
    @classmethod
    def _coerce_none_list(cls, v):
        if v is None:
            return []
        return v


class MealVisionOutput(BaseModel):
    meal_title: str = Field("识别餐食")
    meal_slot_guess: Literal["breakfast", "lunch", "dinner", "snack"] = "lunch"
    detected_diners: int = Field(1, ge=1, le=20, description="根据饭碗、筷子、菜量判断的用餐人数")
    diners_reasoning: str = Field("未见明显多人餐具，默认按 1 人份估算")
    items: list[RawMealItemVision] = Field(default_factory=list)
    visual_notes: str = ""
    dietary_advice: list[str] = Field(default_factory=list)


class AnalyzedMealItem(BaseModel):
    """经确定性引擎计算和 RAG 校验后的单道菜品（支持前端微调人数、共享模式与个人克重）。"""
    name: str
    visual_evidence: str = ""
    table_grams: float = Field(150.0, ge=0.0, le=6000.0)
    is_shared: bool = True
    grams: float = Field(..., ge=0.0, le=3000.0)
    kcal_per_100g: float
    protein_per_100g: float
    carbs_per_100g: float
    fat_per_100g: float
    fiber_per_100g: float = 0.0
    sodium_mg_per_100g: float = 0.0
    calories_kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float = 0.0
    sodium_mg: float = 0.0
    cooking_method: str = "常规烹调"
    ingredients_guessed: list[str] = Field(default_factory=list)
    rag_matched_food: Optional[str] = None
    confidence: float = 0.85


class MealAnalysisResponse(BaseModel):
    scan_id: int
    meal_title: str
    meal_slot: Literal["breakfast", "lunch", "dinner", "snack"]
    image_count: int = 1
    detected_diners: int = 1
    diners_count: int = 1
    diners_reasoning: str = ""
    risk_level: Literal["green", "yellow", "red"]
    risk_summary: str
    items: list[AnalyzedMealItem]
    totals: MacroTotals
    daily_share_pct: float
    allergen_alerts: list[AllergenAlert]
    visual_notes: str
    dietary_advice: list[str]
    citations: list[CitationItem]
    image_thumbnail: str = ""


class RecalculateMealRequest(BaseModel):
    items: list[AnalyzedMealItem]
    diners_count: int = Field(1, ge=1, le=20)
    recompute_from_diners: bool = False
    recalibrate_names: bool = False


class RecalculateMealResponse(BaseModel):
    diners_count: int
    items: list[AnalyzedMealItem]
    totals: MacroTotals
    daily_share_pct: float
    risk_level: Literal["green", "yellow", "red"]
    risk_summary: str
    allergen_alerts: list[AllergenAlert]


# ---------- 模式 B：配料表与营养成分表扫描 ----------

class RawNutritionFact(BaseModel):
    basis_unit: Literal["per_100g", "per_100ml", "per_serving"] = "per_100g"
    serving_size_g: Optional[float] = None
    energy_kj: Optional[float] = None
    energy_kcal: Optional[float] = None
    protein_g: Optional[float] = None
    fat_g: Optional[float] = None
    trans_fat_g: Optional[float] = None
    carbs_g: Optional[float] = None
    sugar_g: Optional[float] = None
    sodium_mg: Optional[float] = None
    fiber_g: Optional[float] = None


class LabelVisionOutput(BaseModel):
    product_name: str = Field("包装食品")
    net_weight_g: Optional[float] = Field(None, ge=1.0, le=10000.0)
    ingredients_raw: list[str] = Field(default_factory=list)
    nutrition_fact: RawNutritionFact = Field(default_factory=RawNutritionFact)
    label_claims: list[str] = Field(default_factory=list)
    summary_advice: list[str] = Field(default_factory=list)


class AdditiveFinding(BaseModel):
    name: str
    category: str
    risk_level: Literal["green", "yellow", "red"]
    gb_code: str
    explanation: str
    source: str


class LabelAnalysisResponse(BaseModel):
    scan_id: int
    product_name: str
    image_count: int = 1
    net_weight_g: float
    portion_g: float
    risk_level: Literal["green", "yellow", "red"]
    risk_score: int  # 0-100 健康分
    risk_summary: str
    ingredients_raw: list[str]
    per_100g_macros: MacroTotals
    portion_macros: MacroTotals
    energy_conversion_note: str
    flags: list[str]
    additive_findings: list[AdditiveFinding]
    allergen_alerts: list[AllergenAlert]
    summary_advice: list[str]
    citations: list[CitationItem]
    image_thumbnail: str = ""


class RecalculateLabelRequest(BaseModel):
    portion_g: float = Field(..., ge=1.0, le=5000.0)
    per_100g_macros: MacroTotals
    ingredients_raw: list[str] = Field(default_factory=list)


class RecalculateLabelResponse(BaseModel):
    portion_g: float
    portion_macros: MacroTotals
    daily_share_pct: float


# ---------- 饮食日志与看板 ----------

class MealLogCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    source_type: Literal["meal", "label", "manual"] = "meal"
    meal_slot: Literal["breakfast", "lunch", "dinner", "snack"] = "lunch"
    log_date: Optional[str] = None
    total_calories: float = Field(..., ge=0.0)
    protein_g: float = Field(0.0, ge=0.0)
    carbs_g: float = Field(0.0, ge=0.0)
    fat_g: float = Field(0.0, ge=0.0)
    fiber_g: float = Field(0.0, ge=0.0)
    sodium_mg: float = Field(0.0, ge=0.0)
    risk_level: Literal["green", "yellow", "red"] = "green"
    items: list[dict] = Field(default_factory=list)
    notes: str = ""
    image_thumbnail: str = ""


class MealLogResponse(BaseModel):
    id: int
    title: str
    source_type: str
    meal_slot: str
    log_date: str
    total_calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    fiber_g: float
    sodium_mg: float
    risk_level: str
    items: list[dict]
    notes: str
    image_thumbnail: str
    created_at: datetime


class TodayDashboardResponse(BaseModel):
    date: str
    profile: HealthProfileResponse
    consumed: MacroTotals
    remaining_calories: float
    progress_pct: float
    slot_breakdown: dict[str, float]
    logs: list[MealLogResponse]


class TrendPoint(BaseModel):
    date: str
    label: str
    calories: float
    protein_g: float
    carbs_g: float
    fat_g: float
    target_calories: int


class ScanHistoryItem(BaseModel):
    id: int
    scan_type: str
    title: str
    risk_level: str
    image_thumbnail: str
    created_at: datetime
    result: dict


# ---------- 营养师多轮对话 ----------

class ChatStreamRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    latest_scan_id: Optional[int] = None


class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    created_at: datetime
