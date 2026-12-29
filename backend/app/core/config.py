from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    PROJECT_NAME: str = "VisionSuper"
    VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+asyncpg://visionsuper_admin:super_secret_pass@postgres:5432/visionsuper_db"
    REDIS_URL: str = "redis://redis:6379/0"

    CELERY_BROKER_URL: str = "redis://redis:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://redis:6379/0"

    SECRET_KEY: str = "visionsuper-super-secret-key-change-in-production-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    DEBUG: bool = True

    # "*" + allow_credentials=True es una combinacion que los navegadores ya rechazan y que
    # en un despliegue real expondria cookies/tokens a cualquier origen -- se restringe a los
    # hosts de desarrollo conocidos; en otros entornos se sobreescribe con la env var CORS_ORIGINS
    # (coma-separada).
    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
