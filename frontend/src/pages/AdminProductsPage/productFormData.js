import { toProduct } from "../../api/catalog";

export function getInitialProductDetails(product) {
  if (!product) return { highlights: "", specifications: [] };
  const display = toProduct(product);
  return { highlights: display.highlights.join("\n"), specifications: display.specs };
}

function getText(fields, name) {
  return fields.get(name).trim();
}

function sameValue(first, second) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function getSpecifications(fields, rows) {
  const values = fields.getAll("specification-value");
  return fields.getAll("specification-label").flatMap((text, index) => {
    const label = text.trim();
    const value = values[index].trim();
    if (!label && !value) return [];
    if (!label || !value) throw new Error("Enter a name and a value for each specification.");

    const original = rows[index].specification;
    return [{ ...original, label, value: original && value === String(original.value) ? original.value : value }];
  });
}

export function buildProductPayload(fields, product, initialDetails, specificationRows) {
  const images = fields.getAll("image").map((url) => url.trim()).filter(Boolean);
  const payload = {
    title: getText(fields, "title"),
    description: getText(fields, "description"),
    category: getText(fields, "category") || null,
    price: Number(fields.get("price")),
    stock_quantity: Number(fields.get("stock_quantity")),
    rating: Number(fields.get("rating")),
    images,
  };

  if (!payload.title || !payload.description) {
    throw new Error("Enter a product name and description.");
  }
  if (!product || !sameValue(images, product.images)) {
    if (images.length < 3) throw new Error("Add at least three image URLs.");
    if (images.some((url) => !URL.canParse(url) || !/^https?:\/\//i.test(url))) {
      throw new Error("Each image URL must start with https:// or http://.");
    }
  }

  const specifications = getSpecifications(fields, specificationRows);
  const highlights = fields.get("highlights").replaceAll("\r\n", "\n");
  const metadata = {};
  if (highlights !== initialDetails.highlights) {
    metadata.highlights = highlights.split("\n").map((line) => line.trim()).filter(Boolean);
  }
  if (!sameValue(specifications, initialDetails.specifications)) {
    metadata.specifications = specifications;
  }
  if (Object.keys(metadata).length) {
    const existing = product?.specs;
    payload.specs = { ...(existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {}), ...metadata };
  }

  if (!product) return payload;
  return Object.fromEntries(
    Object.entries(payload).filter(([name, value]) => !sameValue(value, product[name])),
  );
}
