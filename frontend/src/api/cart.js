import { requestJson } from "./client";

const CART_PATH = "/api/cart";
const ITEMS_PATH = `${CART_PATH}/items`;

export function getCart(options) {
  return requestJson(CART_PATH, options);
}

export function addCartItem(options, productId, quantity) {
  return requestJson(ITEMS_PATH, {
    ...options,
    method: "POST",
    body: { product_id: productId, quantity },
  });
}

export function updateCartItem(options, itemId, quantity) {
  return requestJson(`${ITEMS_PATH}/${itemId}`, {
    ...options,
    method: "PATCH",
    body: { quantity },
  });
}

export async function deleteCartItem(options, itemId) {
  await requestJson(`${ITEMS_PATH}/${itemId}`, { ...options, method: "DELETE" });
}

export function applyCartPromo(options, code) {
  return requestJson(`${CART_PATH}/apply-promo`, {
    ...options,
    method: "POST",
    body: { code },
  });
}
