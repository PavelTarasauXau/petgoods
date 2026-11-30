from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

PositiveInteger = Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]


class AddCartItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: PositiveInteger
    quantity: PositiveInteger = 1


class UpdateCartItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantity: PositiveInteger


class ApplyPromo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, to_upper=True, min_length=1, max_length=50
        ),
    ]


class CartProduct(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    price: Decimal
    images: list[str]
    category: str | None
    stock_quantity: int


class CartItemResponse(BaseModel):
    id: int
    product: CartProduct
    quantity: int
    available: bool
    line_total: Decimal


class CartResponse(BaseModel):
    id: int
    items: list[CartItemResponse]
    subtotal: Decimal


class PromoResponse(BaseModel):
    code: str
    discount_percentage: int
    subtotal: Decimal
    discount: Decimal
    total: Decimal
