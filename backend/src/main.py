from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from asyncpg import InterfaceError, PostgresError
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from src.api.auth import router as auth_router
from src.api.cart import router as cart_router
from src.api.products import router as products_router
from src.core.config import settings
from src.core.database import Session, engine
from src.services.catalog_cache import CatalogCache


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    cache = CatalogCache(settings.REDIS_URL.get_secret_value())
    application.state.catalog_cache = cache
    try:
        yield
    finally:
        try:
            await cache.aclose()
        finally:
            await engine.dispose()


app = FastAPI(title="PawsStore API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(auth_router)
app.include_router(products_router)
app.include_router(cart_router)
app.mount(
    "/media",
    StaticFiles(directory=Path(__file__).resolve().parents[1] / "media"),
    name="media",
)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/api/health/db")
async def health_db(session: Session):
    try:
        await session.execute(text("SELECT 1"))
    except (SQLAlchemyError, PostgresError, InterfaceError, OSError) as exc:
        raise HTTPException(status_code=503, detail="database unavailable") from exc
    return {"status": "ok", "database": "up"}
