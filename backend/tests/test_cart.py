from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

CART = "/api/cart"
ITEMS = f"{CART}/items"
PROMO = f"{CART}/apply-promo"


@pytest.fixture
def cart_client(database_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(database_app) as client:
        yield client


def login(client: TestClient, credentials: dict[str, str]) -> dict[str, str]:
    response = client.post("/api/auth/login", json=credentials)
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def register_customer(client: TestClient, email: str) -> dict[str, str]:
    credentials = {"email": email, "password": "test-customer-password"}
    assert client.post("/api/auth/register", json=credentials).status_code == 201
    return login(client, credentials)


@pytest.fixture
def customer(cart_client: TestClient) -> dict[str, str]:
    return register_customer(cart_client, "cart-customer@example.com")


@pytest.fixture
def product(cart_client: TestClient, admin_credentials):
    admin = login(cart_client, admin_credentials)
    response = cart_client.post(
        "/api/products",
        headers=admin,
        json={
            "title": "Cart Test Ball",
            "description": "A toy for pets",
            "price": "19.95",
            "stock_quantity": 5,
            "images": [
                f"https://example.com/{view}.jpg"
                for view in ("front", "side", "detail")
            ],
        },
    )
    assert response.status_code == 201
    return response.json()["id"], admin


def test_cart_requires_customer_role(cart_client: TestClient, admin_credentials):
    admin = login(cart_client, admin_credentials)
    for method, url, body in (
        ("GET", CART, None),
        ("POST", ITEMS, {"product_id": 1}),
        ("PATCH", f"{ITEMS}/1", {"quantity": 2}),
        ("DELETE", f"{ITEMS}/1", None),
        ("POST", PROMO, {"code": "SAVE10"}),
    ):
        response = cart_client.request(method, url, json=body)
        assert response.status_code == 401
        response = cart_client.request(method, url, json=body, headers=admin)
        assert response.status_code == 403


def test_cart_creates_once_and_manages_quantities(cart_client, customer, product):
    empty = cart_client.get(CART, headers=customer).json()
    assert empty == {"id": empty["id"], "items": [], "subtotal": "0.00"}
    assert cart_client.get(CART, headers=customer).json() == empty

    product_id, _ = product
    body = {"product_id": product_id, "quantity": 2}
    added = cart_client.post(ITEMS, headers=customer, json=body)
    assert added.status_code == 200
    item_id = added.json()["items"][0]["id"]
    combined = cart_client.post(ITEMS, headers=customer, json=body).json()
    assert combined["id"] == empty["id"] and len(combined["items"]) == 1
    assert combined["items"][0]["id"] == item_id
    assert combined["items"][0]["quantity"] == 4
    assert combined["subtotal"] == "79.80"
    assert cart_client.post(ITEMS, headers=customer, json=body).status_code == 409
    assert cart_client.get(CART, headers=customer).json() == combined

    item_url = f"{ITEMS}/{item_id}"
    assert (
        cart_client.patch(item_url, headers=customer, json={"quantity": 6}).status_code
        == 409
    )
    assert (
        cart_client.patch(item_url, headers=customer, json={"quantity": 0}).status_code
        == 422
    )
    changed = cart_client.patch(item_url, headers=customer, json={"quantity": 1})
    assert changed.status_code == 200
    assert changed.json()["items"][0]["quantity"] == 1
    assert changed.json()["subtotal"] == "19.95"
    assert cart_client.delete(item_url, headers=customer).status_code == 204
    assert cart_client.delete(item_url, headers=customer).status_code == 404
    assert cart_client.get(CART, headers=customer).json() == empty


def test_cart_items_are_private(cart_client, customer, product):
    product_id, _ = product
    owner_cart = cart_client.post(
        ITEMS, headers=customer, json={"product_id": product_id}
    ).json()
    item_url = f"{ITEMS}/{owner_cart['items'][0]['id']}"
    other = register_customer(cart_client, "another-customer@example.com")
    their_cart = cart_client.get(CART, headers=other).json()
    assert their_cart["items"] == [] and their_cart["id"] != owner_cart["id"]
    assert (
        cart_client.patch(item_url, headers=other, json={"quantity": 3}).status_code
        == 404
    )
    assert cart_client.delete(item_url, headers=other).status_code == 404
    assert cart_client.get(CART, headers=customer).json() == owner_cart


def test_promo_checks_activity_and_rounds_currency(cart_client, customer, product):
    product_id, _ = product
    assert (
        cart_client.post(
            ITEMS, headers=customer, json={"product_id": product_id}
        ).status_code
        == 200
    )
    response = cart_client.post(PROMO, headers=customer, json={"code": " save10 "})
    assert response.status_code == 200
    assert response.json() == {
        "code": "SAVE10",
        "discount_percentage": 10,
        "subtotal": "19.95",
        "discount": "2.00",
        "total": "17.95",
    }
    for code in ("UNKNOWN", "INACTIVE"):
        assert (
            cart_client.post(PROMO, headers=customer, json={"code": code}).status_code
            == 404
        )


def test_unavailable_items_can_be_removed(cart_client, customer, product):
    product_id, admin = product
    body = {"product_id": product_id, "quantity": 2}
    product_url = f"/api/products/{product_id}"
    assert (
        cart_client.post(
            ITEMS, headers=customer, json={"product_id": 2_147_483_647}
        ).status_code
        == 404
    )
    assert (
        cart_client.patch(
            product_url, headers=admin, json={"stock_quantity": 0}
        ).status_code
        == 200
    )
    assert cart_client.post(ITEMS, headers=customer, json=body).status_code == 409
    assert (
        cart_client.patch(
            product_url, headers=admin, json={"stock_quantity": 2}
        ).status_code
        == 200
    )
    added = cart_client.post(ITEMS, headers=customer, json=body)
    assert added.status_code == 200
    item_url = f"{ITEMS}/{added.json()['items'][0]['id']}"

    assert (
        cart_client.patch(
            product_url, headers=admin, json={"stock_quantity": 1}
        ).status_code
        == 200
    )
    cart = cart_client.get(CART, headers=customer).json()
    assert cart["items"][0]["available"] is False
    assert cart["subtotal"] == "0.00"
    assert (
        cart_client.patch(item_url, headers=customer, json={"quantity": 1}).json()[
            "subtotal"
        ]
        == "19.95"
    )

    assert cart_client.delete(product_url, headers=admin).status_code == 204
    assert cart_client.post(ITEMS, headers=customer, json=body).status_code == 404
    cart = cart_client.get(CART, headers=customer).json()
    assert cart["items"][0]["available"] is False
    assert cart["subtotal"] == "0.00"
    assert cart_client.delete(item_url, headers=customer).status_code == 204
