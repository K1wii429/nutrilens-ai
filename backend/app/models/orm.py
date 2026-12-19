"""SQLite ORM 数据模型：用户、健康档案、饮食日志、扫描历史与对话记录。"""
from datetime import datetime, timezone

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    nickname: Mapped[str] = mapped_column(String(80), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    profile: Mapped["HealthProfile"] = relationship(
        "HealthProfile", back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    meal_logs: Mapped[list["MealLog"]] = relationship(
        "MealLog", back_populates="user", cascade="all, delete-orphan"
    )
    scan_records: Mapped[list["ScanRecord"]] = relationship(
        "ScanRecord", back_populates="user", cascade="all, delete-orphan"
    )
    chat_messages: Mapped[list["ChatMessage"]] = relationship(
        "ChatMessage", back_populates="user", cascade="all, delete-orphan"
    )


class HealthProfile(Base):
    __tablename__ = "health_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), unique=True, nullable=False)

    gender: Mapped[str] = mapped_column(String(16), default="female")  # male | female
    age: Mapped[int] = mapped_column(Integer, default=24)
    height_cm: Mapped[float] = mapped_column(Float, default=165.0)
    weight_kg: Mapped[float] = mapped_column(Float, default=58.0)
    activity_level: Mapped[str] = mapped_column(String(24), default="light")  # sedentary | light | moderate | active
    goal: Mapped[str] = mapped_column(String(24), default="fat_loss")  # fat_loss | muscle_gain | sugar_control | balanced

    # JSON 字符串数组：过敏原与忌口
    allergens_json: Mapped[str] = mapped_column(Text, default="[]")
    dietary_restrictions_json: Mapped[str] = mapped_column(Text, default="[]")

    # 确定性计算出的每日目标（由 nutrition_calc 自动更新）
    bmr_kcal: Mapped[int] = mapped_column(Integer, default=1350)
    tdee_kcal: Mapped[int] = mapped_column(Integer, default=1850)
    target_calories: Mapped[int] = mapped_column(Integer, default=1500)
    target_protein_g: Mapped[int] = mapped_column(Integer, default=95)
    target_carbs_g: Mapped[int] = mapped_column(Integer, default=165)
    target_fat_g: Mapped[int] = mapped_column(Integer, default=50)

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

    user: Mapped["User"] = relationship("User", back_populates="profile")


class MealLog(Base):
    __tablename__ = "meal_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), index=True, nullable=False)

    title: Mapped[str] = mapped_column(String(120), nullable=False)
    source_type: Mapped[str] = mapped_column(String(24), default="meal")  # meal | label | manual
    meal_slot: Mapped[str] = mapped_column(String(24), default="lunch")  # breakfast | lunch | dinner | snack
    log_date: Mapped[str] = mapped_column(String(10), index=True, nullable=False)  # YYYY-MM-DD

    total_calories: Mapped[float] = mapped_column(Float, default=0.0)
    protein_g: Mapped[float] = mapped_column(Float, default=0.0)
    carbs_g: Mapped[float] = mapped_column(Float, default=0.0)
    fat_g: Mapped[float] = mapped_column(Float, default=0.0)
    fiber_g: Mapped[float] = mapped_column(Float, default=0.0)
    sodium_mg: Mapped[float] = mapped_column(Float, default=0.0)

    risk_level: Mapped[str] = mapped_column(String(16), default="green")  # green | yellow | red
    items_json: Mapped[str] = mapped_column(Text, default="[]")
    notes: Mapped[str] = mapped_column(Text, default="")
    image_thumbnail: Mapped[str] = mapped_column(Text, default="")  # 轻量压缩 base64 缩略图
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    user: Mapped["User"] = relationship("User", back_populates="meal_logs")


class ScanRecord(Base):
    __tablename__ = "scan_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), index=True, nullable=False)

    scan_type: Mapped[str] = mapped_column(String(24), nullable=False)  # meal | label
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), default="green")
    result_json: Mapped[str] = mapped_column(Text, nullable=False)
    image_thumbnail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    user: Mapped["User"] = relationship("User", back_populates="scan_records")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    user: Mapped["User"] = relationship("User", back_populates="chat_messages")
