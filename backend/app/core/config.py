from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Scale Contributor Optimization Platform"
    database_url: str = "postgresql+psycopg://app:app@localhost:5432/labeler_engine"
    redis_url: str = "redis://localhost:6379/0"
    contributor_count: int = 100_000
    task_count: int = 20_000
    enable_sentence_transformer: bool = False
    auth_secret: str = "dev-secret-change-me"
    storage_path: str = "data/app_state.json"
    seed: int = 42

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
