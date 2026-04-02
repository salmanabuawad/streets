from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_name: str = "Streetbase API"
    database_url: str = "postgresql+psycopg://streetbase:streetbase@db:5432/streetbase"
    secret_key: str = "change-me-in-production"
    access_token_expire_minutes: int = 60 * 8
    algorithm: str = "HS256"
    upload_dir: str = "/home/streets/app/uploads"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
