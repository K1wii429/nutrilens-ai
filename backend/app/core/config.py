"""应用配置管理：从 .env 读取大模型 API、RAG 与数据库参数。"""
from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "NutriLens AI · 食光镜"
    app_version: str = "1.0.0"

    # OpenAI 兼容多模态大模型接口配置
    llm_base_url: str = "https://api.deepseek.com/v1"
    llm_api_key: str = ""
    llm_model: str = "deepseek-v4.1-flash-1214"
    llm_timeout_seconds: int = 60
    llm_max_tokens: int = 4096

    # 可选独立视觉模型配置（留空则默认复用上方 LLM_*；可单独指向 Qwen-VL-Max / Gemini 等）
    vision_base_url: str = ""
    vision_api_key: str = ""
    vision_model: str = ""

    # 可选云端 Embedding 配置（留空自动走本地轻量向量 + BM25 混合检索）
    embedding_base_url: str = ""
    embedding_api_key: str = ""
    embedding_model: str = ""

    # JWT 安全配置
    jwt_secret_key: str = "nutrilens-dev-secret-change-in-production-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 168

    # 存储路径
    database_url: str = f"sqlite:///{(BACKEND_ROOT / 'data' / 'nutrilens.db').as_posix()}"
    chroma_persist_dir: str = str(BACKEND_ROOT / "data" / "chroma_db")

    # CORS
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def effective_embedding_base_url(self) -> str:
        return (self.embedding_base_url or self.llm_base_url).strip()

    @property
    def effective_embedding_api_key(self) -> str:
        return (self.embedding_api_key or self.llm_api_key).strip()

    @property
    def effective_vision_base_url(self) -> str:
        return (self.vision_base_url or self.llm_base_url).strip()

    @property
    def effective_vision_api_key(self) -> str:
        return (self.vision_api_key or self.llm_api_key).strip()

    @property
    def effective_vision_model(self) -> str:
        return (self.vision_model or self.llm_model).strip()


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    # 确保 data 目录存在
    data_dir = BACKEND_ROOT / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    return settings
