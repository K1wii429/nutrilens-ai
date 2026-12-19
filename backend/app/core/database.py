"""SQLite + SQLAlchemy 数据库会话管理。"""
from pathlib import Path
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import BACKEND_ROOT, get_settings


def _resolve_db_url(raw_url: str) -> str:
    """将相对 sqlite:///./data/... 路径统一解析到 backend/ 目录下。"""
    if raw_url.startswith("sqlite:///./"):
        rel = raw_url.removeprefix("sqlite:///./")
        abs_path = (BACKEND_ROOT / rel).resolve()
        abs_path.parent.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{abs_path.as_posix()}"
    return raw_url


settings = get_settings()
db_url = _resolve_db_url(settings.database_url)

engine = create_engine(
    db_url,
    connect_args={"check_same_thread": False} if db_url.startswith("sqlite") else {},
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
