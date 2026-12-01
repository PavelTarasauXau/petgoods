export const PRODUCTS_PATH = "/api/products";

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
