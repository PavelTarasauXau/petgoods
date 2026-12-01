from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    DATABASE_URL: str
    DB_ECHO: bool = False
    REDIS_URL: SecretStr = SecretStr("redis://127.0.0.1:6379/0")
    CORS_ALLOWED_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    JWT_SECRET: SecretStr | None = Field(default=None, min_length=32)
    JWT_ACCESS_TOKEN_MINUTES: int = Field(default=30, gt=0)


settings = Settings()
