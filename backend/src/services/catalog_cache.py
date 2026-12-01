import json
import logging
from hashlib import sha256
from uuid import uuid4

from pydantic import ValidationError
from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff
from redis.exceptions import RedisError

from src.schemas.products import ProductPage, ProductQuery

logger = logging.getLogger(__name__)
VERSION_KEY = "pawsstore:catalog:version"
PAGE_TTL_SECONDS = 60


def query_digest(query: ProductQuery) -> str:
    params = query.model_dump(mode="json")
    params["search"] = query.search or None
    for field in ("min_price", "max_price"):
        value = getattr(query, field)
        if value is not None:
            params[field] = format(value.normalize(), "f") if value else "0"
    if query.min_rating == 0:
        params["min_rating"] = 0.0
    normalized = json.dumps(params, sort_keys=True, separators=(",", ":"))
    return sha256(normalized.encode("utf-8")).hexdigest()


class CatalogCache:
    def __init__(self, url: str):
        self._redis = Redis.from_url(
            url,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
            retry=Retry(NoBackoff(), retries=0),
        )
        self._namespace = uuid4().hex

    async def aclose(self) -> None:
        await self._redis.aclose()

    async def lookup(
        self, query: ProductQuery
    ) -> tuple[str | None, ProductPage | None]:
        # A concurrent write can invalidate this namespace while the query runs.
        namespace = self._namespace
        try:
            version = int(await self._redis.get(VERSION_KEY) or 0)
            key = f"pawsstore:catalog:pages:{namespace}:{version}:{query_digest(query)}"
            cached = await self._redis.get(key)
        except (RedisError, ValueError) as exc:
            logger.debug("Catalog cache read failed: %s", type(exc).__name__)
            return None, None

        if cached is not None:
            try:
                return key, ProductPage.model_validate_json(cached)
            except ValidationError:
                logger.warning("Ignoring an invalid cached catalog page")
        return key, None

    async def store(self, key: str, page: ProductPage) -> None:
        try:
            await self._redis.set(key, page.model_dump_json(), ex=PAGE_TTL_SECONDS)
        except RedisError as exc:
            logger.debug("Catalog cache write failed: %s", type(exc).__name__)

    async def invalidate(self) -> None:
        # Replace local keys even if Redis cannot receive the version increment.
        self._namespace = uuid4().hex
        try:
            await self._redis.incr(VERSION_KEY)
        except RedisError as exc:
            logger.warning(
                "Could not increment the catalog cache version: %s", type(exc).__name__
            )
