import { requestJson } from "./client";

export const PRODUCTS_PATH = "/api/products";

export function saveProduct(token, productId, body, signal) {
  return requestJson(productId ? `${PRODUCTS_PATH}/${productId}` : PRODUCTS_PATH, {
    method: productId ? "PATCH" : "POST",
    body,
    token,
    signal,
  });
}

export function deleteProduct(token, productId, signal) {
  return requestJson(`${PRODUCTS_PATH}/${productId}`, {
    method: "DELETE",
    token,
    signal,
  });
}

export function toProduct(product) {
  const { reviews, highlights, specifications } = product.specs ?? {};

  return {
    ...product,
    image: product.images[0],
    reviews: Number.isFinite(reviews) ? Math.round(reviews) : null,
    highlights: Array.isArray(highlights)
      ? highlights.filter((value) => typeof value === "string")
      : [],
    specs: Array.isArray(specifications)
      ? specifications.filter(
          (spec) =>
            typeof spec?.label === "string" &&
            ["string", "number"].includes(typeof spec.value),
        )
      : [],
  };
}
