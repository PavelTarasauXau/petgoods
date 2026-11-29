import os
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from redis import Redis
from redis.exceptions import ConnectionError as RedisConnectionError

from src.schemas.products import ProductQuery
from src.services.catalog_cache import PAGE_TTL_SECONDS, VERSION_KEY, CatalogCache

URL = "/api/products"
PRODUCT = {
    "title": "Cache Test Ball",
    "description": "A toy for pets",
    "price": "10.00",
    "images": [
        f"https://example.com/{view}.jpg" for view in ("front", "side", "detail")
    ],
}


@pytest.fixture
def redis_url() -> str:
    url = os.getenv("TEST_REDIS_URL")
    if not url:
        pytest.skip("Set TEST_REDIS_URL to a dedicated test Redis")
    return url


@pytest.fixture
def cached_client(database_app: FastAPI, redis_url: str) -> Iterator[TestClient]:
    database_lifespan = database_app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with database_lifespan(app):
            cache = CatalogCache(redis_url)
            app.state.catalog_cache = cache
            try:
                yield
            finally:
                await cache.aclose()

    database_app.router.lifespan_context = lifespan
    with TestClient(database_app) as client:
        yield client


@pytest.fixture
def admin_headers(cached_client: TestClient, admin_credentials) -> dict[str, str]:
    response = cached_client.post("/api/auth/login", json=admin_credentials)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_equivalent_queries_share_a_cached_page(cached_client, redis_url, monkeypatch):
    first = cached_client.get(URL, params={"limit": 2, "min_price": "0.00"})
    assert first.status_code == 200
    assert first.headers["X-Cache"] == "MISS"
    different = cached_client.get(URL, params={"limit": 3, "min_price": "0.00"})
    assert different.headers["X-Cache"] == "MISS"

    from src.api import products

    async def unexpected_database_query(*args, **kwargs):
        pytest.fail("A cache hit should not query PostgreSQL")

    monkeypatch.setattr(products, "query_products", unexpected_database_query)
    second = cached_client.get(URL, params={"min_price": "-0", "page": 1, "limit": 2})
    assert second.headers["X-Cache"] == "HIT"
    assert second.json() == first.json()

    assert cached_client.portal is not None
    cache = cached_client.app.state.catalog_cache
    key, _ = cached_client.portal.call(cache.lookup, ProductQuery(limit=2, min_price=0))
    assert key is not None
    with Redis.from_url(redis_url) as redis:
        assert 0 < redis.ttl(key) <= PAGE_TTL_SECONDS


def test_writes_invalidate_every_catalog_page(cached_client, admin_headers, redis_url):
    with Redis.from_url(redis_url) as redis:
        version = int(redis.get(VERSION_KEY) or 0)
        assert cached_client.get(URL).headers["X-Cache"] == "MISS"
        assert cached_client.get(URL).headers["X-Cache"] == "HIT"

        created = cached_client.post(URL, headers=admin_headers, json=PRODUCT)
        assert created.status_code == 201
        assert int(redis.get(VERSION_KEY)) == version + 1
        product_url = f"{URL}/{created.json()['id']}"
        product_list = cached_client.get(URL)
        assert product_list.headers["X-Cache"] == "MISS"
        assert product_list.json()["items"][0]["price"] == 10
        assert (
            cached_client.get(URL, params={"search": "Ball"}).headers["X-Cache"]
            == "MISS"
        )
        assert (
            cached_client.get(URL, params={"search": "Ball"}).headers["X-Cache"]
            == "HIT"
        )

        updated = cached_client.patch(
            product_url, headers=admin_headers, json={"price": "12.50"}
        )
        assert updated.status_code == 200
        assert int(redis.get(VERSION_KEY)) == version + 2
        for params in ({}, {"search": "Ball"}):
            product_list = cached_client.get(URL, params=params)
            assert product_list.headers["X-Cache"] == "MISS"
            assert product_list.json()["items"][0]["price"] == 12.5

        assert (
            cached_client.delete(product_url, headers=admin_headers).status_code == 204
        )
        assert int(redis.get(VERSION_KEY)) == version + 3
        product_list = cached_client.get(URL, params={"search": "Ball"})
        assert product_list.headers["X-Cache"] == "MISS"
        assert product_list.json()["items"] == []


def test_catalog_recovers_after_redis_fails_during_a_write(
    cached_client, admin_headers, monkeypatch
):
    created = cached_client.post(URL, headers=admin_headers, json=PRODUCT)
    assert created.status_code == 201
    product_url = f"{URL}/{created.json()['id']}"
    assert cached_client.get(URL).headers["X-Cache"] == "MISS"
    assert cached_client.get(URL).headers["X-Cache"] == "HIT"

    cache = cached_client.app.state.catalog_cache

    async def unavailable(*args, **kwargs):
        raise RedisConnectionError("Redis outage simulated by the test")

    with monkeypatch.context() as outage:
        outage.setattr(cache._redis, "incr", unavailable)
        outage.setattr(cache._redis, "get", unavailable)
        changed = cached_client.patch(
            product_url, headers=admin_headers, json={"price": "12.50"}
        )
        assert changed.status_code == 200
        product_list = cached_client.get(URL)
        assert product_list.headers["X-Cache"] == "MISS"
        assert product_list.json()["items"][0]["price"] == 12.5

    recovered = cached_client.get(URL)
    assert recovered.headers["X-Cache"] == "MISS"
    assert recovered.json()["items"][0]["price"] == 12.5
    assert cached_client.get(URL).headers["X-Cache"] == "HIT"
