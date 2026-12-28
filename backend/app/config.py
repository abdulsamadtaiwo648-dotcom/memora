from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Settings are read from environment variables prefixed MEMORA_ (or a local .env file)."""

    model_config = SettingsConfigDict(env_prefix="MEMORA_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./memora.db"
    max_list_limit: int = 200
    hf_token: str | None = None
    hf_model: str = "meta-llama/Llama-3.1-8B-Instruct"


@lru_cache
def get_settings() -> Settings:
    return Settings()
