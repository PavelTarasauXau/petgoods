from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Path,
    Query,
    Request,
    Response,
    status,
)
from sqlalchemy import BigInteger, case, func, literal, or_, select, true, update
from sqlalchemy.orm import aliased

from src.api.auth import require_admin
from src.api.database_route import DatabaseRoute
from src.core.database import Session
from src.models import Product
from src.schemas.products import (
    Pagination,
    ProductCreate,
    ProductPage,
    ProductPatch,
    ProductQuery,
    ProductResponse,
)
from src.services.catalog_cache import CatalogCache

router = APIRouter(
    prefix="/api/products",
    tags=["products"],
    route_class=DatabaseRoute,
    responses={503: {"description": "Database unavailable"}},
)

ProductId = Annotated[int, Path(ge=1, le=2_147_483_647)]
RELATED_LIMIT = 4


def get_catalog_cache(request: Request) -> CatalogCache | None:
    return getattr(request.app.state, "catalog_cache", None)


Cache = Annotated[CatalogCache | None, Depends(get_catalog_cache)]


def product_not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Product not found"
    )


def database_values(values: dict) -> dict:
    if "images" in values:
        return {**values, "images": [str(url) for url in values["images"]]}
    return values


def product_order(product, query: ProductQuery):
    column = getattr(product, query.sort_by)
    return (column.desc() if query.order == "desc" else column.asc(), product.id.asc())


async def query_products(query: ProductQuery, session: Session) -> ProductPage:
    conditions = [Product.deleted_at.is_(None)]
    if query.search:
        escaped = query.search.replace("/", "//").replace("%", "/%").replace("_", "/_")
        pattern = f"%{escaped}%"
        conditions.append(
            or_(
                Product.title.ilike(pattern, escape="/"),
                Product.description.ilike(pattern, escape="/"),
            )
        )
    if query.min_price is not None:
        conditions.append(Product.price >= query.min_price)
    if query.max_price is not None:
        conditions.append(Product.price <= query.max_price)
    if query.min_rating is not None:
        conditions.append(Product.rating >= query.min_rating)
    if query.category is not None:
        conditions.append(Product.category == query.category)

    totals = (
        select(func.count(Product.id).label("total_items"))
        .where(*conditions)
        .subquery()
    )
    page = (
        select(Product)
        .where(*conditions)
        .order_by(*product_order(Product, query))
        .offset(literal((query.page - 1) * query.limit, type_=BigInteger))
        .limit(query.limit)
        .subquery()
    )
    product = aliased(Product, page)
    # One statement keeps the count and the page on the same database snapshot.
    statement = (
        select(product, totals.c.total_items)
        .select_from(totals.outerjoin(page, true()))
        .order_by(*product_order(product, query))
    )
    rows = (await session.execute(statement)).all()
    total_items = rows[0].total_items
    return ProductPage(
        items=[
            ProductResponse.model_validate(item) for item, _ in rows if item is not None
        ],
        meta=Pagination(
            total_items=total_items,
            total_pages=(total_items + query.limit - 1) // query.limit,
            current_page=query.page,
            limit=query.limit,
        ),
    )


@router.get(
    "",
    responses={
        200: {
            "headers": {
                "X-Cache": {
                    "description": "Whether the catalog page was read from Redis",
                    "schema": {"type": "string", "enum": ["HIT", "MISS"]},
                }
            }
        }
    },
)
async def list_products(
    query: Annotated[ProductQuery, Query()],
    session: Session,
    response: Response,
    cache: Cache,
) -> ProductPage:
    key, cached = await cache.lookup(query) if cache is not None else (None, None)
    if cached is not None:
        response.headers["X-Cache"] = "HIT"
        return cached

    page = await query_products(query, session)
    if cache is not None and key is not None:
        await cache.store(key, page)
    response.headers["X-Cache"] = "MISS"
    return page


@router.get("/{product_id}")
async def get_product(product_id: ProductId, session: Session) -> ProductResponse:
    product = await session.scalar(
        select(Product).where(Product.id == product_id, Product.deleted_at.is_(None))
    )
    if product is None:
        raise product_not_found()
    return ProductResponse.model_validate(product)


@router.get("/{product_id}/related")
async def list_related_products(
    product_id: ProductId, session: Session
) -> list[ProductResponse]:
    product = await get_product(product_id, session)
    statement = select(Product).where(
        Product.deleted_at.is_(None), Product.id != product_id
    )
    related_ids = (
        product.specs.get("related_source_ids")
        if isinstance(product.specs, dict)
        else None
    )
    source_order = (
        {
            str(source_id): index
            for index, source_id in enumerate(related_ids[:RELATED_LIMIT])
            if type(source_id) is int and source_id > 0
        }
        if isinstance(related_ids, list)
        else {}
    )
    if source_order:
        source_id = Product.specs["source_id"].astext
        statement = statement.where(source_id.in_(source_order)).order_by(
            case(source_order, value=source_id)
        )
    elif product.category is not None:
        statement = statement.where(Product.category == product.category)
    else:
        return []

    rows = await session.scalars(statement.order_by(Product.id).limit(RELATED_LIMIT))
    return [ProductResponse.model_validate(row) for row in rows]


@router.post(
    "", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_admin)]
)
async def create_product(
    payload: ProductCreate, session: Session, cache: Cache
) -> ProductResponse:
    product = Product(**database_values(payload.model_dump()))
    session.add(product)
    await session.flush()
    result = ProductResponse.model_validate(product)
    await session.commit()
    if cache is not None:
        await cache.invalidate()
    return result


@router.patch("/{product_id}", dependencies=[Depends(require_admin)])
async def update_product(
    product_id: ProductId, payload: ProductPatch, session: Session, cache: Cache
) -> ProductResponse:
    if not payload:
        raise HTTPException(
            status_code=422, detail="At least one product field is required"
        )
    product = await session.scalar(
        update(Product)
        .where(Product.id == product_id, Product.deleted_at.is_(None))
        .values(**database_values(payload))
        .returning(Product)
    )
    if product is None:
        raise product_not_found()
    result = ProductResponse.model_validate(product)
    await session.commit()
    if cache is not None:
        await cache.invalidate()
    return result


@router.delete(
    "/{product_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def delete_product(
    product_id: ProductId, session: Session, cache: Cache
) -> Response:
    deleted_id = await session.scalar(
        update(Product)
        .where(Product.id == product_id, Product.deleted_at.is_(None))
        .values(deleted_at=func.now())
        .returning(Product.id)
    )
    if deleted_id is None:
        raise product_not_found()
    await session.commit()
    if cache is not None:
        await cache.invalidate()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
