import asyncio
from argparse import ArgumentParser
from pathlib import Path

from pydantic import EmailStr, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.database import async_session_maker, engine
from src.core.security import hash_password
from src.models import Product, PromoCode, User, UserRole
from src.schemas.products import ProductCreate

PRODUCTS_DIR = Path(__file__).resolve().parents[1] / "seed_data" / "products"
DEMO_STOCK_QUANTITY = 10


class SeedSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SEED_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    admin_email: EmailStr = "admin@example.com"
    admin_password: SecretStr = Field(min_length=12)
    customer_email: EmailStr = "customer@example.com"
    customer_password: SecretStr = Field(min_length=12)


async def ensure_user(
    session: AsyncSession, email: str, password_hash: str, role: UserRole
) -> None:
    statement = (
        insert(User)
        .values(email=email, password_hash=password_hash, role=role)
        .on_conflict_do_nothing(index_elements=[User.email])
        .returning(User.id)
    )
    inserted_id = await session.scalar(statement)
    if inserted_id is None:
        existing_role = await session.scalar(
            select(User.role).where(User.email == email)
        )
        if existing_role != role:
            raise ValueError(
                f"Seed email {email} is already associated with another role"
            )


def load_products() -> dict[str, ProductCreate]:
    products = {}
    for path in sorted(PRODUCTS_DIR.glob("*.json")):
        product = ProductCreate.model_validate_json(path.read_bytes())
        source_id = (product.specs or {}).get("source_id")
        if type(source_id) is not int or source_id <= 0 or str(source_id) in products:
            raise ValueError(f"Expected a unique positive source_id in {path.name}")
        products[str(source_id)] = product
    if not products:
        raise ValueError(f"No catalog seed files found in {PRODUCTS_DIR}")
    return products


async def ensure_products(
    session: AsyncSession, products: dict[str, ProductCreate]
) -> int:
    # Keep the lookup and inserts atomic across concurrent runs of the seed.
    await session.execute(text("LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE"))
    source_id = Product.specs["source_id"].astext
    rows = await session.execute(
        select(Product.title, source_id).where(
            or_(
                source_id.in_(products.keys()),
                Product.title.in_([product.title for product in products.values()]),
            )
        )
    )
    rows = rows.all()
    existing_ids = {existing_id for _, existing_id in rows}
    legacy_titles = {title for title, existing_id in rows if existing_id is None}

    inserted = []
    for identifier, product in products.items():
        if identifier in existing_ids or product.title in legacy_titles:
            continue
        values = product.model_dump(exclude={"images"})
        if "stock_quantity" not in product.model_fields_set:
            values["stock_quantity"] = DEMO_STOCK_QUANTITY
        inserted.append(Product(**values, images=[str(url) for url in product.images]))
    session.add_all(inserted)
    return len(inserted)


async def main(with_products: bool = False) -> None:
    try:
        products = load_products() if with_products else {}
        settings = SeedSettings()
        admin_email = settings.admin_email.lower()
        customer_email = settings.customer_email.lower()
        if admin_email == customer_email:
            raise ValueError(
                "The administrator and customer must have different emails"
            )

        admin_hash = hash_password(settings.admin_password.get_secret_value())
        customer_hash = hash_password(settings.customer_password.get_secret_value())

        async with async_session_maker.begin() as session:
            await ensure_user(session, admin_email, admin_hash, UserRole.ADMIN)
            await ensure_user(session, customer_email, customer_hash, UserRole.CUSTOMER)
            await session.execute(
                insert(PromoCode)
                .values(code="SAVE10", discount_percentage=10, is_active=True)
                .on_conflict_do_nothing(index_elements=[PromoCode.code])
            )
            if products:
                inserted = await ensure_products(session, products)
        if products:
            print(f"Catalog seed: added {inserted} of {len(products)} products.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = ArgumentParser(description="Create the demo accounts and promo code.")
    parser.add_argument(
        "--with-products", action="store_true", help="Seed the demo catalog."
    )
    asyncio.run(main(with_products=parser.parse_args().with_products))
