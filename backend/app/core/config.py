from pydantic_settings import BaseSettings
from typing import Optional


# Valores por defecto o de ejemplo que nunca deben usarse en producción.
SECRET_KEYS_INSEGURAS = {
    "dev_secret_key_change_in_production",
    "tu_clave_secreta_muy_segura_aqui_cambiar_en_produccion",
    "change_this_in_production",
    "changeme",
    "secret",
    "secret_key",
    "test-secret",
}

PASSWORD_MIN_LENGTH = 6
PASSWORD_MIN_LENGTH_MSG = "La contraseña debe tener mínimo 6 caracteres"


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./comfenalco.db"
    SECRET_KEY: str = "dev_secret_key_change_in_production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM: str = ""
    EMAIL_RECREACION: str = "recreacion@comfenalcotolima.com"

    APP_NAME: str = "Comfenalco Tolima - Servicios de Recreación"
    FRONTEND_URL: str = "http://localhost:5173"

    # Entorno de ejecución. APP_ENV tiene prioridad; ENVIRONMENT es alias.
    APP_ENV: str = "development"
    ENVIRONMENT: str = ""
    # "true" / "1" apaga /docs, /redoc y /openapi.json aunque no sea producción.
    DISABLE_DOCS: str = ""
    # En producción los seeds de usuarios demo no corren salvo RUN_STARTUP_SEEDS=true.
    RUN_STARTUP_SEEDS: bool = False

    # Integración Argus (portal self-service Comfenalco) para consultar viáticos.
    # ARGUS_PDATOS (empresa-empleado) es obligatorio. ARGUS_COOKIE es opcional:
    # se verificó que la consulta devuelve lo mismo con cookie válido, inválido o
    # ausente, así que su caducidad no rompe la integración.
    ARGUS_COOKIE: str = ""
    ARGUS_PDATOS: str = ""

    # Sembrado inicial de usuarios: si SEED_PASSWORD_DEFAULT está definida, todos
    # los usuarios sembrados usan esa contraseña. Si está vacía, no se crean
    # usuarios demo (nunca hay contraseñas de fallback en el código).
    SEED_PASSWORD_DEFAULT: str = ""

    # Orígenes adicionales permitidos por CORS, separados por coma
    # (por ejemplo el dominio de un túnel o una IP concreta de la red).
    CORS_EXTRA_ORIGINS: str = ""

    # Permitir orígenes de la red local (192.168.x.x, 10.x.x.x, 172.16-31.x.x y
    # localhost). Apagado por defecto en producción; en desarrollo local se
    # activa con CORS_PERMITIR_RED_LOCAL=true.
    CORS_PERMITIR_RED_LOCAL: bool = False

    # SQLite: PRAGMA foreign_keys. Apagado por defecto porque producción tiene
    # filas huérfanas en solicitud_recreadores. Activar con
    # SQLITE_FOREIGN_KEYS=true cuando esos huérfanos estén limpios.
    SQLITE_FOREIGN_KEYS: bool = False

    # Excluir por defecto de calendarios, listados y estadísticas las solicitudes
    # clasificadas como administrativas (ruido de la migración del cronograma).
    EXCLUIR_ADMINISTRATIVAS_POR_DEFECTO: bool = True

    # Servidor MCP Super Admin. Si el token está vacío, /mcp queda cerrado.
    MCP_SUPERADMIN_TOKEN: str = ""
    MCP_SUPERADMIN_EMAIL: str = ""

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()


def entorno_app() -> str:
    """APP_ENV, o ENVIRONMENT si APP_ENV viene vacío; default development."""
    primario = (settings.APP_ENV or "").strip()
    if primario:
        return primario.lower()
    alias = (settings.ENVIRONMENT or "").strip()
    if alias:
        return alias.lower()
    return "development"


def es_produccion() -> bool:
    return entorno_app() == "production"


def docs_deshabilitados() -> bool:
    if es_produccion():
        return True
    flag = str(settings.DISABLE_DOCS or "").strip().lower()
    return flag in {"1", "true", "yes", "on"}


def password_semilla() -> Optional[str]:
    """Contraseña de sembrado. None si no hay valor usable (nunca un fallback)."""
    valor = (settings.SEED_PASSWORD_DEFAULT or "").strip()
    return valor or None


def debe_ejecutar_seeds_arranque() -> bool:
    """En producción los seeds de demo solo corren con RUN_STARTUP_SEEDS=true."""
    if es_produccion() and not settings.RUN_STARTUP_SEEDS:
        return False
    return True


def validar_secret_key_produccion(
    secret: Optional[str] = None,
    entorno: Optional[str] = None,
) -> None:
    """En producción exige una SECRET_KEY larga y distinta de los defaults."""
    env = (entorno if entorno is not None else entorno_app()).strip().lower()
    if env != "production":
        return
    clave = settings.SECRET_KEY if secret is None else secret
    clave = "" if clave is None else str(clave)
    if (
        not clave.strip()
        or len(clave) < 32
        or clave in SECRET_KEYS_INSEGURAS
        or clave.strip() in SECRET_KEYS_INSEGURAS
    ):
        raise RuntimeError(
            "SECRET_KEY es obligatoria en producción: define una clave de al menos "
            "32 caracteres que no coincida con ningún valor por defecto inseguro."
        )


validar_secret_key_produccion()
