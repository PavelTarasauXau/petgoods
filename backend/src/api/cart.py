from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Response, status
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert

from src.api.auth import CurrentCustomer
from src.api.database_route import DatabaseRoute
from src.core.database import Session
from src.models import Cart, CartItem, Product, PromoCode
from src.schemas.cart import (
    AddCartItem,
    ApplyPromo,
    CartItemResponse,
    CartProduct,
    CartResponse,
    PromoResponse,
    UpdateCartItem,
)

router = APIRouter(
    prefix="/api/cart",
    tags=["cart"],
    route_class=DatabaseRoute,
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Customer role required"},
        503: {"description": "Database unavailable"},
    },
)

CartItemId = Annotated[int, Path(ge=1, le=2_147_483_647)]
ZERO = Decimal("0.00")
CENT = Decimal("0.01")


def item_not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found"
    )


def cart_id_statement(user_id: int):
    return select(Cart.id).where(Cart.user_id == user_id)


async def get_or_create_cart_id(
    session: Session, user_id: int, *, lock: bool = False
) -> int:
    statement = cart_id_statement(user_id)
    if lock:
        statement = statement.with_for_update()
    cart_id = await session.scalar(statement)
    if cart_id is not None:
        return cart_id

    await session.execute(
        insert(Cart)
        .values(user_id=user_id)
        .on_conflict_do_nothing(index_elements=[Cart.user_id])
    )
    return (await session.execute(statement)).scalar_one()


async def lock_owned_cart(session: Session, user_id: int) -> int:
    cart_id = await session.scalar(cart_id_statement(user_id).with_for_update())
    if cart_id is None:
        raise item_not_found()
    return cart_id


async def check_product_stock(session: Session, product_id: int, quantity: int) -> None:
    product = await session.scalar(
        select(Product)
        .where(Product.id == product_id, Product.deleted_at.is_(None))
        .with_for_update(read=True)
    )
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Product not found"
        )
    if quantity > product.stock_quantity:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Insufficient stock"
        )


async def save_and_read_cart(session: Session, cart_id: int) -> CartResponse:
    await session.flush()
    rows = await session.execute(
        select(CartItem, Product)
        .join(Product, Product.id == CartItem.product_id)
        .where(CartItem.cart_id == cart_id)
        .order_by(CartItem.id)
    )
    items = []
    for item, product in rows:
        available = (
            product.deleted_at is None and 0 < item.quantity <= product.stock_quantity
        )
        items.append(
            CartItemResponse(
                id=item.id,
                product=CartProduct.model_validate(product),
                quantity=item.quantity,
                available=available,
                line_total=product.price * item.quantity if available else ZERO,
            )
        )
    cart = CartResponse(
        id=cart_id, items=items, subtotal=sum((item.line_total for item in items), ZERO)
    )
    await session.commit()
    return cart


@router.get("")
async def get_cart(user: CurrentCustomer, session: Session) -> CartResponse:
    cart_id = await get_or_create_cart_id(session, user.id)
    return await save_and_read_cart(session, cart_id)


@router.post("/items")
async def add_item(
    payload: AddCartItem, user: CurrentCustomer, session: Session
) -> CartResponse:
    cart_id = await get_or_create_cart_id(session, user.id, lock=True)
    item = await session.scalar(
        select(CartItem).where(
            CartItem.cart_id == cart_id, CartItem.product_id == payload.product_id
        )
    )
    quantity = payload.quantity + (item.quantity if item is not None else 0)
    await check_product_stock(session, payload.product_id, quantity)
    if item is None:
        session.add(
            CartItem(cart_id=cart_id, product_id=payload.product_id, quantity=quantity)
        )
    else:
        item.quantity = quantity
    return await save_and_read_cart(session, cart_id)


@router.patch("/items/{item_id}")
async def update_item(
    item_id: CartItemId,
    payload: UpdateCartItem,
    user: CurrentCustomer,
    session: Session,
) -> CartResponse:
    cart_id = await lock_owned_cart(session, user.id)
    item = await session.scalar(
        select(CartItem).where(CartItem.id == item_id, CartItem.cart_id == cart_id)
    )
    if item is None:
        raise item_not_found()
    await check_product_stock(session, item.product_id, payload.quantity)
    item.quantity = payload.quantity
    return await save_and_read_cart(session, cart_id)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(
    item_id: CartItemId, user: CurrentCustomer, session: Session
) -> Response:
    cart_id = await lock_owned_cart(session, user.id)
    deleted_id = await session.scalar(
        delete(CartItem)
        .where(CartItem.id == item_id, CartItem.cart_id == cart_id)
        .returning(CartItem.id)
    )
    if deleted_id is None:
        raise item_not_found()
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/apply-promo")
async def apply_promo(
    payload: ApplyPromo, user: CurrentCustomer, session: Session
) -> PromoResponse:
    promo = await session.scalar(
        select(PromoCode).where(
            PromoCode.code == payload.code, PromoCode.is_active.is_(True)
        )
    )
    if promo is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid or inactive promo code",
        )

    cart_id = await get_or_create_cart_id(session, user.id)
    cart = await save_and_read_cart(session, cart_id)
    discount = (cart.subtotal * promo.discount_percentage / 100).quantize(
        CENT, rounding=ROUND_HALF_UP
    )
    return PromoResponse(
        code=promo.code,
        discount_percentage=promo.discount_percentage,
        subtotal=cart.subtotal,
        discount=discount,
        total=cart.subtotal - discount,
    )
